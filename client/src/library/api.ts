/** Everything the library page asks the server for. The sample version is in ./sample.ts. */
import type { LibraryPhoto, LibraryStatus, PhotoGroup, SetupState } from '../../../shared/types.ts';

export type Decision = Exclude<PhotoGroup, 'ready'>;

export interface PhotoPage {
  total: number;
  photos: LibraryPhoto[];
}

export interface LibraryApi {
  /** Answers without a password. */
  setup(): Promise<SetupState>;
  /** The first password for a new game. Signs in too. */
  choosePassword(password: string): Promise<void>;
  status(): Promise<LibraryStatus>;
  signIn(password: string): Promise<void>;
  /** The key goes to the server once and never comes back. */
  connect(url: string, key: string): Promise<LibraryStatus>;
  sorting(action: 'start' | 'pause'): Promise<void>;
  photos(group: PhotoGroup, offset: number, limit: number): Promise<PhotoPage>;
  decide(id: string, decision: Decision): Promise<void>;
  picture(id: string): string;
}

export class LibraryProblem extends Error {
  /** `sign-in`: the password is needed, or wrong. `password`, `url` and `key`: which box was wrong. */
  readonly kind: 'sign-in' | 'password' | 'url' | 'key' | 'unreachable' | 'other';
  readonly hints: string[];
  constructor(kind: LibraryProblem['kind'], message: string, hints: string[] = []) {
    super(message);
    this.kind = kind;
    this.hints = hints;
  }
}

export const asProblem = (e: unknown) =>
  e instanceof LibraryProblem ? e : new LibraryProblem('other', 'Something went wrong. Try again.');

/** The boxes on these pages that the server can say are wrong. */
const isBox = (field: unknown): field is 'password' | 'url' | 'key' =>
  field === 'password' || field === 'url' || field === 'key';

async function call(path: string, body?: object, seconds = 30): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`/api/library/${path}`, {
      signal: AbortSignal.timeout(seconds * 1000),
      ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new LibraryProblem('unreachable', 'The game isn’t answering. Is it still running?');
  }
  const data = (await res.json().catch(() => null)) as { field?: unknown; message?: unknown; hints?: unknown } | null;
  if (res.ok) return data;
  const message = typeof data?.message === 'string' ? data.message : null;
  if (res.status === 401) throw new LibraryProblem('sign-in', message ?? 'That password isn’t right.');
  const hints = Array.isArray(data?.hints) ? data.hints.filter((h) => typeof h === 'string') : [];
  throw new LibraryProblem(
    isBox(data?.field) ? data.field : 'other',
    message ?? 'Something went wrong. Try again.',
    hints,
  );
}

export const httpApi: LibraryApi = {
  setup: async () => (await call('setup')) as SetupState,
  choosePassword: async (password) => {
    await call('password', { password });
  },
  status: async () => (await call('status')) as LibraryStatus,
  signIn: async (password) => {
    await call('sign-in', { password });
  },
  // An address where nothing answers takes the server a while to give up on.
  connect: async (url, key) => (await call('connect', { url, key }, 60)) as LibraryStatus,
  sorting: async (action) => {
    await call('sorting', { action });
  },
  photos: async (group, offset, limit) =>
    (await call(`photos?group=${group}&offset=${offset}&limit=${limit}`)) as PhotoPage,
  decide: async (id, decision) => {
    await call(`photos/${encodeURIComponent(id)}`, { decision });
  },
  picture: (id) => `/api/library/photos/${encodeURIComponent(id)}/picture`,
};
