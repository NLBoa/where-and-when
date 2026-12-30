/**
 * The only file in Where and When that talks to Immich, and it can only look.
 *
 * Every request goes through `send`, which refuses anything that is not on ALLOWED. None of these
 * requests can change anything in Immich. Please do not add one that can: tests/photos-immich.test.ts
 * will fail if you do.
 */
import { DOWNLOAD_PERMISSION, NEEDED_PERMISSIONS } from '../../shared/immich.ts';
import { isLoopbackHost } from '../net/home.ts';

export const ALLOWED = [
  { method: 'GET', path: /^\/api\/server\/version$/ },
  { method: 'GET', path: /^\/api\/api-keys\/me$/ },
  { method: 'GET', path: /^\/api\/people\?page=\d+&size=\d+&withHidden=false$/ },
  { method: 'GET', path: /^\/api\/people\/[0-9a-f-]{36}\/thumbnail$/ },
  { method: 'GET', path: /^\/api\/faces\?id=[0-9a-f-]{36}$/ },
  { method: 'GET', path: /^\/api\/assets\/[0-9a-f-]{36}\/thumbnail\?size=preview&edited=true$/ },
  { method: 'GET', path: /^\/api\/assets\/[0-9a-f-]{36}\/original\?edited=true$/ },
  // A search. Immich uses POST for it, but it only reads.
  { method: 'POST', path: /^\/api\/search\/metadata$/ },
] as const;

/** Looking only, so harmless, and the game works without them. */
export const EXTRA_PERMISSIONS = [DOWNLOAD_PERMISSION, 'album.read', 'asset.statistics', 'person.statistics'];
/** The only permissions the game's key may hold. */
export const VIEW_ONLY_PERMISSIONS = [...NEEDED_PERMISSIONS, ...EXTRA_PERMISSIONS];

export type ImmichProblem =
  | 'unreachable'
  | 'not-immich'
  | 'moved'
  | 'bad-key'
  | 'too-powerful'
  | 'missing-permission'
  | 'too-old'
  | 'refused'
  | 'odd-answer'
  /** The game let go of this connection itself, so there is nothing to tell anyone. */
  | 'stopped';

/** Which box on the photo library page the problem belongs to. */
export function fieldOf(problem: ImmichProblem): 'url' | 'key' {
  return problem === 'bad-key' || problem === 'too-powerful' || problem === 'missing-permission' ? 'key' : 'url';
}

/** An Immich problem explained in words the host can act on. */
export class ImmichError extends Error {
  readonly problem: ImmichProblem;
  readonly hints: string[];
  readonly status: number;
  constructor(problem: ImmichProblem, message: string, hints: string[] = [], status = 0) {
    super(message);
    this.problem = problem;
    this.hints = hints;
    this.status = status;
  }
}

export interface ImmichPerson {
  id: string;
  name: string | null;
  isHidden: boolean;
}

export interface ImmichAsset {
  id: string;
  type: string;
  visibility?: string;
  isTrashed: boolean;
  isFavorite: boolean;
  /**
   * Of the file. Editing a photo in Immich leaves it as it is. For a file in an external library it is of the path
   * only.
   */
  checksum: string;
  /** Set for a photo in an external library: a folder that Immich looks at but didn't fill itself. */
  libraryId?: string | null;
  fileModifiedAt?: string;
  isEdited?: boolean;
  /** A tiny blurred copy, made from the edited picture if there is one. */
  thumbhash?: string | null;
  duplicateId?: string | null;
  localDateTime: string;
  updatedAt: string;
  width?: number | null;
  height?: number | null;
  exifInfo?: {
    city?: string | null;
    state?: string | null;
    country?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    model?: string | null;
    dateTimeOriginal?: string | null;
  };
  people?: ImmichPerson[];
}

export interface ImmichFace {
  boundingBoxX1: number;
  boundingBoxX2: number;
  boundingBoxY1: number;
  boundingBoxY2: number;
  imageWidth: number;
  imageHeight: number;
  person: ImmichPerson | null;
}

export class ImmichClient {
  private readonly base: string;
  readonly #key: string;
  private readonly stopping = new AbortController();

  constructor(url: string, key: string) {
    this.base = url
      .trim()
      .replace(/\/+$/, '')
      .replace(/\/api$/, '');
    this.#key = key;
  }

  /** The same key at another address. The key itself never leaves this class. */
  at(url: string): ImmichClient {
    return new ImmichClient(url, this.#key);
  }

  /** Ends what is under way and refuses anything new. */
  stop(): void {
    this.stopping.abort();
  }

  /** Takes the key out of a text before anyone sees it, in case something repeated it back. */
  hide(text: string): string {
    // Anything shorter isn't a real key, and could be part of an ordinary word.
    return this.#key.length >= 8
      ? text.replaceAll(this.#key, '(key)').replaceAll(encodeURIComponent(this.#key), '(key)')
      : text;
  }

  /** Checks the version and the key before anything else is asked for. */
  async check(): Promise<{ version: string }> {
    const version = await this.version();
    const permissions = (await this.json<{ permissions: string[] } | null>('GET', '/api/api-keys/me'))?.permissions;
    if (!Array.isArray(permissions))
      throw new ImmichError(
        'odd-answer',
        'Immich did not say what the key is allowed to do, so Where and When will not use it.',
      );
    const extra = permissions.map(String).filter((p) => !VIEW_ONLY_PERMISSIONS.includes(p));
    if (extra.length) {
      throw new ImmichError(
        'too-powerful',
        'This Immich key can do more than look at photos, so Where and When will not use it.',
        [
          extra.includes('all')
            ? 'It has “all”, which lets it change and delete things.'
            : this.hide(
                `It has ${extra.length === 1 ? 'this extra permission' : 'these extra permissions'}: ${extra.slice(0, 6).join(', ')}${extra.length > 6 ? ` and ${extra.length - 6} more` : ''}.`,
              ),
          `In Immich, make a new key with only these ticked: ${NEEDED_PERMISSIONS.join(', ')}.`,
        ],
      );
    }
    const missing = NEEDED_PERMISSIONS.filter((p) => !permissions.includes(p));
    if (missing.length) {
      throw new ImmichError(
        'missing-permission',
        `This Immich key is missing ${missing.length === 1 ? 'a permission' : `${missing.length} permissions`} the game needs.`,
        [
          `Add ${missing.length > 2 ? `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}` : missing.join(' and ')} to the key in Immich, under Account Settings > API Keys. Then try again.`,
        ],
      );
    }
    return { version };
  }

  /** Asked without the key, so an address typed wrongly never gets to see it. */
  private async version(): Promise<string> {
    let v: { major: number; minor: number; patch: number };
    try {
      v = await this.json('GET', '/api/server/version');
    } catch (error) {
      const known = error instanceof ImmichError ? error : null;
      if (
        known &&
        (['odd-answer', 'bad-key', 'missing-permission'].includes(known.problem) ||
          (known.problem === 'refused' && known.status < 500))
      )
        throw notImmich(this.base);
      throw error;
    }
    if (![v?.major, v?.minor, v?.patch].every(Number.isInteger)) throw notImmich(this.base);
    const version = `${v.major}.${v.minor}.${v.patch}`;
    if (v.major < 3 || (v.major === 3 && v.minor < 2)) {
      throw new ImmichError(
        'too-old',
        `Your Immich is version ${version}. Where and When needs version 3.2 or newer.`,
        ['Update Immich, then try again. Immich’s own upgrade guide is at docs.immich.app.'],
      );
    }
    return version;
  }

  async *people(): AsyncGenerator<ImmichPerson[]> {
    for (let page = 1; ; page++) {
      const r = await this.json<{ people: ImmichPerson[]; hasNextPage?: boolean }>(
        'GET',
        `/api/people?page=${page}&size=500&withHidden=false`,
      );
      yield r.people;
      if (!r.hasNextPage) return;
    }
  }

  /**
   * Every ordinary photo, with or without a place, date or people. One that was archived, locked or deleted isn't among
   * them.
   */
  async *photos(): AsyncGenerator<ImmichAsset[]> {
    let cursor: string | null = null;
    do {
      const r: { assets: { items: ImmichAsset[]; nextCursor: string | null } } = await this.json(
        'POST',
        '/api/search/metadata',
        {
          filter: { type: { eq: 'IMAGE' }, visibility: { eq: 'timeline' } },
          withExif: true,
          withPeople: true,
          size: 1000,
          ...(cursor ? { cursor } : {}),
        },
      );
      // Immich finds photos in the trash too.
      yield r.assets.items.filter(
        (p) => p.type === 'IMAGE' && !p.isTrashed && (p.visibility ?? 'timeline') === 'timeline',
      );
      cursor = r.assets.nextCursor;
    } while (cursor);
  }

  async faces(photoId: string): Promise<ImmichFace[]> {
    return this.json('GET', `/api/faces?id=${photoId}`);
  }

  /**
   * The picture as Immich shows it, so with any crop or turn somebody gave it there. Without `edited` Immich sends the
   * one from before.
   */
  async preview(photoId: string): Promise<Buffer> {
    return this.bytes(`/api/assets/${photoId}/thumbnail?size=preview&edited=true`);
  }

  /** The whole file, edited like the preview. Needs DOWNLOAD_PERMISSION. */
  async original(photoId: string): Promise<Buffer> {
    return this.bytes(`/api/assets/${photoId}/original?edited=true`);
  }

  async portrait(personId: string): Promise<Buffer> {
    return this.bytes(`/api/people/${personId}/thumbnail`);
  }

  private async json<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const text = (await this.body(await this.send(method, path, body))).toString('utf8');
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new ImmichError('odd-answer', 'Immich sent an answer Where and When could not read.', [
        'Check that the address is the one you open Immich with.',
      ]);
    }
  }

  private async bytes(path: string): Promise<Buffer> {
    return this.body(await this.send('GET', path));
  }

  /** The connection can also drop, or be let go, while an answer is still arriving. */
  private async body(res: Response): Promise<Buffer> {
    try {
      return Buffer.from(await res.arrayBuffer());
    } catch (cause) {
      throw this.failed(cause);
    }
  }

  private async send(method: string, path: string, body?: unknown): Promise<Response> {
    if (!ALLOWED.some((a) => a.method === method && a.path.test(path))) {
      throw new Error('Where and When may only look at Immich. That request is not on the allowed list.');
    }
    const open = path === '/api/server/version';
    let res: Response;
    try {
      res = await fetch(this.base + path, {
        method,
        headers: {
          ...(open ? {} : { 'x-api-key': this.#key }),
          accept: '*/*',
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        // Never followed: a redirect could carry the key to another address.
        redirect: 'manual',
        signal: AbortSignal.any([this.stopping.signal, AbortSignal.timeout(open ? 15_000 : 30_000)]),
      });
    } catch (cause) {
      throw this.failed(cause);
    }
    if (res.ok) return res;
    await res.body?.cancel().catch(() => {});
    if (res.status >= 300 && res.status < 400) throw moved(this.base, res.headers.get('location'));
    if (res.status === 401) {
      throw new ImmichError('bad-key', 'Immich did not accept the key.', [
        'Copy the key from Immich again and paste it here. Immich shows a key only once, so you may need to make a new one.',
      ]);
    }
    if (res.status === 403) {
      throw new ImmichError('missing-permission', 'Immich says the key is not allowed to do this.', [
        `The key needs these permissions: ${NEEDED_PERMISSIONS.join(', ')}.`,
      ]);
    }
    throw new ImmichError(
      'refused',
      `Immich answered with an error (${res.status}).`,
      ['Open Immich in a browser to see whether it is working, then try again.'],
      res.status,
    );
  }

  /** Node's own errors can hold the whole request, key included, so only their short code is used. */
  private failed(cause: unknown): ImmichError {
    return this.stopping.signal.aborted
      ? new ImmichError('stopped', 'Where and When let go of this Immich connection.')
      : unreachable(this.base, cause);
  }
}

function notImmich(base: string): ImmichError {
  return new ImmichError('not-immich', `Something answered at ${base}, but it isn’t Immich.`, [
    'Open Immich in your browser and copy the address from there, including the number after the colon. It often looks like http://192.168.1.20:2283.',
  ]);
}

function moved(base: string, to: string | null): ImmichError {
  let target: URL | null = null;
  try {
    target = new URL(to ?? '', base);
  } catch {
    /* no usable address */
  }
  if (target && target.hostname !== new URL(base).hostname) {
    // Often a sign-in page that a proxy puts in front of Immich, which the game can't get past.
    return new ImmichError('moved', `${base} sends visitors on to ${target.hostname}.`, [
      `If that is a sign-in page, use Immich’s own address on your network, such as http://192.168.1.20:2283. Otherwise try ${target.origin}.`,
    ]);
  }
  const origin = target?.origin ?? '';
  return new ImmichError('moved', `${base} sends visitors on to another address.`, [
    origin.startsWith('http') && origin !== base
      ? `Try ${origin} instead.`
      : 'Open Immich in your browser and copy the address you end up at.',
  ]);
}

function unreachable(base: string, cause: unknown): ImmichError {
  const code = findCode(cause);
  const hints = [
    'Is Immich running, and can the computer the game runs on reach it?',
    `Can you open ${base} in a browser?`,
  ];
  if (process.platform === 'darwin' && (code === 'EHOSTUNREACH' || code === 'EPERM' || code === 'EACCES')) {
    hints.unshift(
      'macOS may be blocking it. On the screen of the Mac the game runs on, click Allow if it asks about your local network, or open System Settings, Privacy & Security, Local Network, and turn on node. Then try again.',
    );
  }
  if (isLoopbackHost(new URL(base).host))
    hints.unshift(
      'This address means the computer the game runs on, and in Docker only the game’s own container. Use the number address of the computer Immich runs on, such as http://192.168.1.20:2283.',
    );
  // Inside a container an unknown name often gives EAI_AGAIN.
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN')
    hints.unshift('That name was not found. Try its number address, such as http://192.168.1.20:2283.');
  if ((cause as Error | undefined)?.name === 'TimeoutError')
    hints.unshift('It took too long to answer. If Immich has just started or is very busy, wait a moment and try again.');
  if (code === 'ECONNREFUSED')
    hints.unshift(
      'That computer is there, but nothing answered on that port.' +
        (/:\d+$/.test(base) ? ' Immich usually uses port 2283.' : ` Try ${base}:2283.`),
    );
  if (code && /CERT|SELF_SIGNED/.test(code))
    hints.unshift(
      'The game doesn’t trust the certificate at that address. Use Immich’s http:// address on your network, such as http://192.168.1.20:2283.',
    );
  if (code === 'EPROTO' || code?.startsWith('ERR_SSL'))
    hints.unshift(`Nothing there speaks https. Try ${base.replace(/^https/, 'http')}.`);
  return new ImmichError('unreachable', `Where and When could not reach Immich at ${base}.`, hints);
}

/** Such as ECONNREFUSED. When time runs out the code is a number instead, which says nothing. */
function findCode(error: unknown): string | undefined {
  for (let e = error as { code?: unknown; cause?: unknown } | undefined; e; e = e.cause as typeof e)
    if (typeof e.code === 'string' && e.code) return e.code;
  return undefined;
}
