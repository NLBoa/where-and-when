import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ManagedLibrary } from '../contracts.ts';
import { fieldOf, ImmichClient, ImmichError } from '../immich/client.ts';
import { readConnection, saveConnection, tidyAddress, tidyKey } from '../immich/setup.ts';
import { PhotoSorter, SampleSorter, type Sorter } from '../photos/sorter.ts';
import { PhotoLibrary } from './photo-library.ts';
import { startStandIn } from './sample/stand-in.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Which of the two boxes is wrong, in words for the library page. */
export class ConnectError extends Error {
  readonly field: 'url' | 'key';
  readonly hints: string[];
  constructor(field: 'url' | 'key', message: string, hints: string[] = []) {
    super(message);
    this.field = field;
    this.hints = hints;
  }
}

export interface Options {
  dataDir?: string;
  modelsDir?: string;
  /** Where the Immich address and key are kept. */
  envFile?: string;
  /** Tests bring their own, because GitHub's computers have no Apple Vision. */
  sorter?: () => Sorter;
}

/** The family's photos once Immich is connected, and the sample ones until then. Sorting starts, or goes on, by itself. */
export async function openLibrary({ dataDir = join(ROOT, 'data'), modelsDir = join(ROOT, 'models'), envFile = join(ROOT, '.env'), sorter = () => new PhotoSorter(modelsDir) }: Options = {}): Promise<ManagedLibrary> {
  const real = (url: string, key: string): PhotoLibrary => new PhotoLibrary({ dir: join(dataDir, 'immich'), client: new ImmichClient(url, key), sorter: sorter(), source: 'immich', address: url });

  const sample = async (): Promise<PhotoLibrary> => {
    const immich = await startStandIn({ cacheDir: join(dataDir, 'sample', 'painted') });
    const library = new PhotoLibrary({ dir: join(dataDir, 'sample'), client: new ImmichClient(immich.url, immich.key), sorter: new SampleSorter(), source: 'sample', address: null });
    const close = library.close.bind(library);
    library.close = async () => { await close(); await immich.close(); };
    return library;
  };

  const saved = readConnection(envFile);
  let now = saved ? real(saved.url, saved.key) : await sample();
  now.resume();
  let connecting = false;

  return {
    status: () => now.status(),
    people: () => now.people(),
    person: (id) => now.person(id),
    face: (id) => now.face(id),
    match: (filter) => now.match(filter),
    deal: (filter, count, except) => now.deal(filter, count, except),
    decide: (id, decision) => now.decide(id, decision),
    pick: (filter, count, since) => now.pick(filter, count, since),
    markPlayed: (id) => now.markPlayed(id),
    picture: (id) => now.picture(id),
    original: (id) => now.original(id),
    photos: (group, offset, limit) => now.photos(group, offset, limit),
    sorting: (action) => now.sorting(action),
    close: () => now.close(),

    /** Nothing changes unless Immich accepts both. */
    async connect(typedUrl, typedKey) {
      const address = tidyAddress(typedUrl);
      if ('problem' in address) throw new ConnectError('url', address.problem);
      const key = tidyKey(typedKey);
      if ('problem' in key) throw new ConnectError('key', key.problem);
      if (connecting) throw new ConnectError('url', 'Already trying to connect. Wait a moment.');
      connecting = true;
      try {
        await new ImmichClient(address.url, key.key).check();
        // Both can fail on a full disk, and then the photos from before have to go on working.
        const next = real(address.url, key.key);
        try {
          saveConnection(envFile, { url: address.url, key: key.key });
        } catch (error) {
          await next.close();
          throw error;
        }
        const before = now;
        now = next;
        await before.close();
        now.sorting('start');
        return now.status();
      } catch (error) {
        if (error instanceof ImmichError) throw new ConnectError(fieldOf(error.problem), error.message, error.hints);
        throw error;
      } finally {
        connecting = false;
      }
    },
  };
}
