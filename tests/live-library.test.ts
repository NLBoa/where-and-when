import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryStatus } from '../shared/types.ts';
import { createApp } from '../server/app.ts';
import type { ManagedLibrary } from '../server/contracts.ts';
import { ConnectError } from '../server/library/index.ts';
import { isLoopback, libraryRoutes, type LibraryDeps } from '../server/live/library-routes.ts';
import { choosePassword, libraryPassword } from '../server/net/password.ts';

const PASSWORD = 'open sesame';
const KEY = 'secret-key-0123456789';
const STATUS: LibraryStatus = {
  connection: 'not-connected', source: 'sample', address: null, version: null, message: null,
  sorting: { state: 'idle', checked: 0, total: 0 }, counts: { ready: 1, 'needs-person': 0, held: 0, approved: 0, tossed: 0 },
  found: null, tools: { vision: true, clip: true, judge: null },
};
const library = {
  status: () => STATUS,
  connect: vi.fn(async (url: string, _key: string) => ({ ...STATUS, connection: 'connected' as const, address: url })),
  sorting: vi.fn(), decide: vi.fn(),
  photos: vi.fn(() => ({ total: 0, photos: [] })),
  picture: async (id: string) => { if (id !== 'p1') throw new Error('No such photo.'); return Buffer.from('jpeg'); },
};
const events = { onConnected: vi.fn(), onDecision: vi.fn() };
let busy: string | null;
/** What the server has as its password. Null is a new game. */
let password: string | null;
let dir: string;
const closing: (() => void)[] = [];
beforeEach(() => { busy = null; password = PASSWORD; dir = mkdtempSync(join(tmpdir(), 'where-and-when-')); vi.clearAllMocks(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); closing.splice(0).forEach((close) => close()); rmSync(dir, { recursive: true, force: true }); });

/** `where.local` says if requests come from the Mac itself. Without `where`, the real check decides. */
async function serve(where?: { local: boolean }) {
  const deps: LibraryDeps = { library: library as unknown as ManagedLibrary, password: () => password, choosePassword: (typed) => { if (typed.length < 8) return 'Too short.'; password = typed; return null; }, judgeModel: () => 'a-model', busy: () => busy, ...events };
  const server = createApp((app) => libraryRoutes(app, deps, where && (() => where.local)));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  closing.push(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const get = (path: string, headers = {}) => fetch(`${base}/api/library/${path}`, { headers });
  const post = (path: string, body: unknown, headers = {}) => fetch(`${base}/api/library/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { base, get, post };
}

describe('Who gets in', () => {
  it('asks other devices to sign in, and remembers them by a cookie', async () => {
    const { get, post } = await serve({ local: false });
    for (const res of [await get('status'), await get('photos/p1/picture'), await post('connect', { url: 'x', key: 'y' }), await get('status', { cookie: 'library=made-up' })]) {
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ message: 'Sign in first.' });
    }
    expect(library.connect).not.toHaveBeenCalled();
    expect((await post('sign-in', { password: 'open' })).status).toBe(401);
    const cookie = (await post('sign-in', { password: PASSWORD })).headers.get('set-cookie')!;
    for (const part of ['HttpOnly', 'SameSite=Strict', 'Path=/api/library', 'Max-Age=2592000']) expect(cookie).toContain(part);
    expect((await get('status', { cookie: `other=1; ${cookie.split(';')[0]}` })).status).toBe(200);
  });

  it('signs everyone out when the password changes', async () => {
    const { get, post } = await serve({ local: false });
    const cookie = (await post('sign-in', { password: PASSWORD })).headers.get('set-cookie')!.split(';')[0]!;
    expect((await get('status', { cookie })).status).toBe(200);
    password = 'another password';
    expect((await get('status', { cookie })).status).toBe(401);
    const next = (await post('sign-in', { password })).headers.get('set-cookie')!.split(';')[0]!;
    expect((await get('status', { cookie: next })).status).toBe(200);
  });

  it('stops a run of guesses for a minute, but not on the Mac itself', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const where = { local: false };
    const { post } = await serve(where);
    for (let i = 0; i < 10; i++) expect((await post('sign-in', { password: `guess ${i}` })).status).toBe(401);
    expect((await post('sign-in', { password: PASSWORD })).status).toBe(429);
    where.local = true;
    expect((await post('sign-in', { password: PASSWORD })).status).toBe(200);
    where.local = false;
    vi.setSystemTime(Date.now() + 61_000);
    expect((await post('sign-in', { password: PASSWORD })).status).toBe(200);
  });

  it('needs no password on the Mac itself, but does through a proxy there', async () => {
    const { get } = await serve();
    expect((await get('status')).status).toBe(200);
    expect((await get('status', { 'x-forwarded-for': '192.168.1.9' })).status).toBe(401);
    const from = (remoteAddress: string) => isLoopback({ socket: { remoteAddress }, headers: {} } as never);
    expect(['127.0.0.1', '::1', '::ffff:127.0.0.1', '192.168.1.9', '::ffff:192.168.1.9'].map(from)).toEqual([true, true, true, false, false]);
  });

  it('refuses a POST from another page', async () => {
    const { base, post } = await serve();
    const { port } = new URL(base);
    const from = (origin: string) => new Promise<number>((done, fail) => {
      const req = request(`${base}/api/library/sorting`, { method: 'POST', headers: { 'content-type': 'application/json', origin } }, (res) => { res.resume(); done(res.statusCode!); });
      req.on('error', fail).end('{"action":"start"}');
    });
    for (const origin of ['https://example.com', 'null', `http://localhost:${port}`, 'http://127.0.0.1:1']) expect(await from(origin)).toBe(403);
    expect(library.sorting).not.toHaveBeenCalled();
    expect(await from(base)).toBe(200);
    expect((await post('sorting', { action: 'pause' })).status).toBe(200);
  });
});

describe('Setting up a new game', () => {
  it('lets the first visitor choose the password, once, and signs them in', async () => {
    password = null;
    const { get, post } = await serve({ local: false });
    expect(await (await get('setup')).json()).toEqual({ password: false, connected: false });
    expect((await get('status')).status).toBe(401);
    expect((await post('sign-in', { password: 'null' })).status).toBe(409);
    expect((await post('password', {})).status).toBe(400);
    const short = await post('password', { password: 'short' });
    expect([short.status, await short.json()]).toEqual([400, { field: 'password', message: 'Too short.' }]);

    const cookie = (await post('password', { password: PASSWORD })).headers.get('set-cookie')!.split(';')[0]!;
    expect((await get('status', { cookie })).status).toBe(200);
    expect(await (await get('setup')).json()).toEqual({ password: true, connected: false });
    expect((await post('password', { password: 'somebody else' })).status).toBe(409);
    expect(password).toBe(PASSWORD);
  });
});

describe('What the page can do', () => {
  it('connects, says which box is wrong, and waits for a game to end', async () => {
    const { get, post } = await serve();
    expect(await (await get('status')).json()).toMatchObject({ connection: 'not-connected', tools: { judge: 'a-model' } });
    const good = await post('connect', { url: 'http://nas:2283', key: KEY });
    const text = await good.text();
    expect(JSON.parse(text)).toMatchObject({ connection: 'connected', tools: { judge: 'a-model' } });
    expect(text).not.toContain(KEY);
    expect(events.onConnected).toHaveBeenCalledOnce();

    library.connect.mockRejectedValueOnce(new ConnectError('key', 'Wrong key.', ['Copy it again.']));
    const bad = await post('connect', { url: 'http://nas:2283', key: KEY });
    expect([bad.status, await bad.json()]).toEqual([400, { field: 'key', message: 'Wrong key.', hints: ['Copy it again.'] }]);

    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    library.connect.mockRejectedValueOnce(new Error(`Broke on ${KEY}`));
    const broken = await post('connect', { url: 'http://nas:2283', key: KEY });
    expect([broken.status, await broken.json()]).toEqual([500, { message: 'Something went wrong. Try again.' }]);
    expect(JSON.stringify(log.mock.calls)).not.toContain(KEY);

    busy = 'A game is going on.';
    const later = await post('connect', { url: 'http://nas:2283', key: KEY });
    expect([later.status, await later.json()]).toEqual([409, { message: busy }]);
    expect(library.connect).toHaveBeenCalledTimes(3);
    expect(events.onConnected).toHaveBeenCalledOnce();
  });

  it('lists photos, shows them and saves decisions', async () => {
    const { get, post } = await serve();
    const list = await get('photos?group=ready&offset=20&limit=100');
    expect([list.headers.get('cache-control'), await list.json()]).toEqual(['no-store', { total: 0, photos: [] }]);
    expect(library.photos).toHaveBeenCalledWith('ready', 20, 100);
    const picture = await get('photos/p1/picture');
    expect([picture.headers.get('content-type'), picture.headers.get('cache-control'), await picture.text()]).toEqual(['image/jpeg', 'private, max-age=600', 'jpeg']);
    expect((await post('photos/p1', { decision: 'held' })).status).toBe(200);
    expect(library.decide).toHaveBeenCalledWith('p1', 'held');
    expect(events.onDecision).toHaveBeenCalledWith('p1', 'held');
  });

  it('answers nonsense with a message', async () => {
    const { get, post } = await serve();
    const answers: [Promise<Response>, number][] = [
      [get('photos?group=all'), 400], [get('photos?group=ready&offset=-1'), 400], [get('photos?group=ready&limit=101'), 400], [get('photos?group=ready&limit=0'), 400],
      [get('photos/..%2Fx/picture'), 400], [get('photos/%E0/picture'), 400], [get('photos/gone/picture'), 404],
      [post('photos/p1', { decision: 'ready' }), 400], [post('sorting', { action: 'stop' }), 400], [post('sorting', '{"action'), 400], [post('sorting', 'null'), 400],
      [post('connect', { url: 1 }), 400], [post('sign-in', {}), 400], [post('sign-in', { password: 'x'.repeat(5000) }), 413],
    ];
    for (const [answer, status] of answers) {
      const res = await answer;
      expect([res.status, res.headers.get('cache-control')]).toEqual([status, 'no-store']);
      expect(await res.json()).toEqual({ message: expect.any(String) });
    }
    expect(library.decide).not.toHaveBeenCalled();
  });
});

describe('The password', () => {
  it('is the one the owner chose, exactly as typed', () => {
    const env = join(dir, '.env');
    expect(libraryPassword(env)).toBeNull();
    expect(choosePassword(env, ' short ')).toMatch('at least 8');
    expect(choosePassword(env, 'x'.repeat(101))).toMatch('at most 100');
    expect(choosePassword(env, `'"\`'"\`'"\``)).toMatch('quote marks');
    expect(libraryPassword(env)).toBeNull();
    for (const typed of ['correct horse battery', 'päss#wörd = $1 $&', `it's "fine"`, 'back\\nslash']) {
      expect(choosePassword(env, ` ${typed} `)).toBeNull();
      expect(libraryPassword(env)).toBe(typed);
    }
    expect(statSync(env).mode & 0o777).toBe(0o600);
  });

  it('is made up when Immich was connected without one, and can be changed by hand', () => {
    const env = join(dir, '.env');
    writeFileSync(env, '# mine\nIMMICH_URL=http://nas:2283\nIMMICH_API_KEY=abc\nLIBRARY_PASSWORD=\n');
    const made = libraryPassword(env);
    expect(made).toMatch(/^[a-z]{12}$/);
    expect(libraryPassword(env)).toBe(made);
    expect(readFileSync(env, 'utf8')).toBe(`# mine\nIMMICH_URL=http://nas:2283\nIMMICH_API_KEY=abc\nLIBRARY_PASSWORD=${made}\n`);
    expect(statSync(env).mode & 0o777).toBe(0o600);
    writeFileSync(env, 'LIBRARY_PASSWORD="my own words"\n');
    expect(libraryPassword(env)).toBe('my own words');
  });
});
