/** A pretend library for looking at the page without a server or Immich. It forgets everything on reload. */
import type { LibraryPhoto, LibraryStatus, PhotoGroup } from '../../../shared/types.ts';
import { demoLibrary, demoPhotos } from '../demo.ts';
import { LibraryProblem, type LibraryApi } from './api.ts';

const GROUPS: [PhotoGroup, number, string[]][] = [
  ['needs-person', 37, ['a person is close to the edge', 'nobody in it', 'a little dark']],
  ['ready', 214, ['clear place, two people']],
  ['approved', 26, ['kept in the lobby']],
  ['held', 61, ['blurry', 'looks like a document', 'too dark']],
  ['tossed', 4, ['tossed in the lobby']],
];

const address = 'http://192.168.1.20:2283';

/** `demo` is the name in the address, such as library-offline or setup-new. Address "wrong" and key "wrong" fail on purpose. */
export function sampleApi(demo: string): LibraryApi {
  const photos: LibraryPhoto[] = GROUPS.flatMap(([group, count, reasons]) =>
    Array.from({ length: demo === 'library-empty' ? 0 : count }, (_, i) => ({
      ...demoPhotos[i % 3]!,
      id: `${demoPhotos[i % 3]!.id}-${group}-${i}`,
      group,
      reason: reasons[i % reasons.length]!,
      clueScore: 5 - (i % 5),
    })),
  );
  let signedIn = !['library-sign-in', 'setup-new', 'setup-sign-in'].includes(demo);
  let chosen = demo !== 'setup-new';
  let s: LibraryStatus = { ...demoLibrary, connection: 'connected', source: 'immich', address, version: '3.2.0' };
  const total = s.sorting.total;
  if (['library-connect', 'library-empty', 'setup-new', 'setup-sign-in'].includes(demo))
    s = {
      ...s,
      connection: 'not-connected',
      source: 'sample',
      address: null,
      version: null,
      found: null,
      sorting: { state: 'idle', checked: 0, total: 0 },
    };
  if (demo === 'library-bad-key')
    s = {
      ...s,
      connection: 'bad-key',
      message: 'Immich no longer accepts the key.',
      sorting: { ...s.sorting, state: 'paused' },
    };
  if (demo === 'library-offline')
    s = {
      ...s,
      connection: 'offline',
      message: 'Immich isn’t answering. Is it running?',
      sorting: { ...s.sorting, state: 'paused' },
    };
  if (demo === 'library-done' || demo === 'setup-done') s = { ...s, sorting: { state: 'done', checked: total, total } };

  return {
    async setup() {
      return { password: chosen, connected: s.source === 'immich' };
    },
    async choosePassword(password) {
      if (password.length < 8) throw new LibraryProblem('password', 'Use at least 8 characters.');
      chosen = signedIn = true;
    },
    async status() {
      if (!signedIn) throw new LibraryProblem('sign-in', 'Sign in first.');
      if (s.sorting.state === 'running') {
        const checked = Math.min(total, s.sorting.checked + 4);
        s = { ...s, sorting: { state: checked === total ? 'done' : 'running', checked, total } };
      }
      const counts: LibraryStatus['counts'] = { ready: 0, 'needs-person': 0, held: 0, approved: 0, tossed: 0 };
      for (const p of photos) counts[p.group]++;
      return { ...s, counts };
    },
    async signIn(password) {
      if (password === 'wrong') throw new LibraryProblem('sign-in', 'That password isn’t right.');
      signedIn = true;
    },
    async connect(url, key) {
      if (url.includes('wrong'))
        throw new LibraryProblem('url', 'Nothing answered at that address.', [
          'Is Immich running?',
          'Immich usually uses port 2283.',
        ]);
      if (key === 'wrong')
        throw new LibraryProblem('key', 'Immich is there, but it didn’t accept the key.', [
          'Make a new key in Immich under Account Settings, API Keys.',
        ]);
      s = {
        ...s,
        connection: 'connected',
        source: 'immich',
        address: url,
        version: '3.2.0',
        message: null,
        found: demoLibrary.found,
        sorting: { state: 'running', checked: 0, total },
      };
      return this.status();
    },
    async sorting(action) {
      s = { ...s, sorting: { ...s.sorting, state: action === 'start' ? 'running' : 'paused' } };
    },
    async photos(group, offset, limit) {
      const all = photos.filter((p) => p.group === group);
      return { total: all.length, photos: all.slice(offset, offset + limit).map((p) => ({ ...p })) };
    },
    async decide(id, decision) {
      photos.find((p) => p.id === id)!.group = decision;
    },
    picture: (id) => `/sample/${id.startsWith('tall') ? 'portrait' : id.split('-')[0]}.jpg`,
  };
}
