/** Everything the photo library and setup pages ask the server, and the password in front of it. */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import express, { type ErrorRequestHandler, type Express, type Request, type Response } from 'express';
import type { LibraryStatus, PhotoGroup, SetupState } from '../../shared/types.ts';
import type { ManagedLibrary } from '../contracts.ts';
import { ConnectError } from '../library/index.ts';
import { savingProblem } from '../library/store.ts';
import { isLoopbackHost, isOwnPage } from '../net/home.ts';

type Decision = Exclude<PhotoGroup, 'ready'>;
export interface LibraryDeps {
  library: ManagedLibrary;
  /** The current library password, or null while nobody has chosen one. */
  password(): string | null;
  /** Saves a first password. Returns what is wrong with it, or null when it is saved. */
  choosePassword(typed: string): string | null;
  judgeModel(): string | null;
  /** Why Immich can't be connected right now, such as a game going on, or null. */
  busy(): string | null;
  /** After a successful connect, before the page hears about it. Photo ids from before are gone. */
  onConnected(): void;
  onDecision(id: string, decision: Decision): void;
}

const DECISIONS: readonly unknown[] = ['approved', 'held', 'tossed', 'needs-person'] satisfies Decision[];
const GROUPS: readonly unknown[] = ['ready', ...DECISIONS];
const COOKIE = 'library';
const SIGNED_IN_MS = 30 * 24 * 60 * 60_000;
/** After this many wrong passwords from other computers, everyone there waits a minute. */
const WRONG_TRIES = 10;
const WRONG_TRIES_MS = 60_000;

/**
 * Whether a request comes from the computer the game runs on. Something that passes on requests from elsewhere, such as
 * a proxy, says so in a header, or by the name that was asked for.
 */
export function isLoopback(req: Request): boolean {
  return (
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') &&
    !req.headers['x-forwarded-for'] &&
    !req.headers.forwarded &&
    (!req.headers.host || isLoopbackHost(req.headers.host))
  );
}

/**
 * The library page's part of the server, as listed in shared/types.ts. `isLocal` is for tests, which can't come from
 * another computer.
 */
export function libraryRoutes(app: Express, deps: LibraryDeps, isLocal: (req: Request) => boolean = isLoopback): void {
  const { library } = deps;
  /** Each browser that signed in, until when, and with which password. */
  const signedIn = new Map<string, { until: number; password: string | null }>();
  let wrongTries: number[] = [];
  const status = (s: LibraryStatus = library.status()): LibraryStatus => ({
    ...s,
    tools: { ...s.tools, judge: deps.judgeModel() },
  });

  /** Remembers this browser, so its next requests get past the password. */
  const signIn = (res: Response) => {
    const now = Date.now();
    for (const [token, { until }] of signedIn) if (until <= now) signedIn.delete(token);
    const token = randomBytes(32).toString('base64url');
    signedIn.set(token, { until: now + SIGNED_IN_MS, password: deps.password() });
    res
      .cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', path: '/api/library', maxAge: SIGNED_IN_MS })
      .json({ ok: true });
  };

  /** A new password signs everyone out, or whoever the owner wants to keep out would stay in for weeks. */
  const isSignedIn = (req: Request) => {
    const token = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(req.headers.cookie ?? '')?.[1];
    const entry = signedIn.get(token ?? '');
    return !!entry && entry.until > Date.now() && entry.password === deps.password();
  };

  const routes = express.Router();
  const json = express.json({ limit: '4kb' });

  routes.use((req, res, next) => {
    res.set({ 'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin' });
    if (req.method !== 'GET' && req.method !== 'HEAD' && !isOwnPage(req.headers))
      return void say(res, 403, 'That has to come from the library page itself.');
    next();
  });

  // Open to everyone, so the setup page knows what to ask for before anybody has signed in.
  routes.get(
    '/setup',
    (_req, res) =>
      void res.json({
        password: deps.password() !== null,
        connected: library.status().source === 'immich',
      } satisfies SetupState),
  );

  // Whoever sets up the game first chooses the password. After that it only changes in the .env file.
  routes.post('/password', json, (req, res) => {
    const password: unknown = req.body?.password;
    if (typeof password !== 'string') return void say(res, 400, 'Choose a password.');
    if (deps.password() !== null)
      return void say(res, 409, 'Someone has already chosen a password. Reload this page and type that one.');
    const problem = deps.choosePassword(password);
    if (problem) return void res.status(400).json({ field: 'password', message: problem });
    signIn(res);
  });

  routes.post('/sign-in', json, (req, res) => {
    const password: unknown = req.body?.password;
    if (typeof password !== 'string') return void say(res, 400, 'Type the library password.');
    const right = deps.password();
    if (right === null) return void say(res, 409, 'There is no password yet. Choose one on the setup page first.');
    const now = Date.now();
    const local = isLocal(req);
    wrongTries = wrongTries.filter((at) => now - at < WRONG_TRIES_MS);
    if (!local && wrongTries.length >= WRONG_TRIES)
      return void say(res.set('retry-after', '60'), 429, 'Too many wrong tries. Wait a minute, then try again.');
    if (!same(password.trim(), right)) {
      if (!local) wrongTries.push(now);
      return void say(res, 401, 'That password isn’t right.');
    }
    signIn(res);
  });

  routes.use((req, res, next) => {
    if (!isLocal(req) && !isSignedIn(req)) return void say(res, 401, 'Sign in first.');
    next();
  }, json);

  routes.get('/status', (_req, res) => void res.json(status()));

  routes.post('/connect', async (req, res) => {
    const { url, key } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof url !== 'string' || typeof key !== 'string')
      return void say(res, 400, 'Both the address and the key are needed.');
    const busy = deps.busy();
    if (busy) return void say(res, 409, busy);
    try {
      const now = await library.connect(url, key);
      deps.onConnected();
      res.json(status(now));
    } catch (error) {
      if (!(error instanceof ConnectError)) throw error;
      res.status(400).json({ field: error.field, message: error.message, hints: error.hints });
    }
  });

  routes.post('/sorting', (req, res) => {
    const action: unknown = req.body?.action;
    if (action !== 'start' && action !== 'pause') return void say(res, 400, 'Sorting can only start or pause.');
    library.sorting(action);
    res.json({ ok: true });
  });

  routes.get('/photos', (req, res) => {
    const { group, offset = '0', limit = '50' } = req.query;
    const [from, count] = [whole(offset), whole(limit)];
    if (!GROUPS.includes(group)) return void say(res, 400, 'There is no such group of photos.');
    if (from === null || count === null || count < 1 || count > 100)
      return void say(res, 400, 'Ask for 1 to 100 photos at a time.');
    res.json(library.photos(group as PhotoGroup, from, count));
  });

  routes.param('id', (_req, res, next, id: string) =>
    /^[\w-]{1,100}$/.test(id) ? next() : void say(res, 400, 'That isn’t a photo.'),
  );

  routes.post('/photos/:id', (req, res) => {
    const decision: unknown = req.body?.decision;
    if (!DECISIONS.includes(decision)) return void say(res, 400, 'There is no such choice for a photo.');
    library.decide(req.params.id, decision as Decision);
    deps.onDecision(req.params.id, decision as Decision);
    res.json({ ok: true });
  });

  routes.get('/photos/:id/picture', async (req, res) => {
    const picture = await library.picture(req.params.id).catch(() => null);
    if (!picture) return void say(res, 404, 'That picture isn’t there.');
    res.set('cache-control', 'private, max-age=600').type('image/jpeg').send(picture);
  });

  routes.use(((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error?.status === 413) return void say(res, 413, 'That is too long.');
    if (error?.status >= 400 && error.status < 500) return void say(res, 400, 'That request didn’t make sense.');
    // Only the kind of error, because its words could hold what was typed.
    console.error('Library page:', error?.name, error?.code ?? '');
    say(res, 500, savingProblem(error) ?? 'Something went wrong. Try again.');
  }) satisfies ErrorRequestHandler);

  app.use('/api/library', routes);
}

const say = (res: Response, code: number, message: string) => res.status(code).json({ message });
const whole = (value: unknown) => (typeof value === 'string' && /^\d{1,9}$/.test(value) ? Number(value) : null);

/** Hashed first, so the time it takes tells nothing about the length either. */
function same(a: string, b: string): boolean {
  const [x, y] = [a, b].map((text) => createHash('sha256').update(text).digest());
  return timingSafeEqual(x!, y!);
}
