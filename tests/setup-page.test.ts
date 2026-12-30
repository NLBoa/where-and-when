import { expect, test } from 'vitest';
import type { LibraryStatus } from '../shared/types.ts';
import { keysPage, progressOf } from '../client/src/setup/words.ts';

const NONE = { ready: 0, 'needs-person': 0, held: 0, approved: 0, tossed: 0 };
const status = (changes: Partial<LibraryStatus>): LibraryStatus => ({
  connection: 'connected', source: 'immich', address: 'http://nas:2283', version: '3.2.0', message: null,
  sorting: { state: 'running', checked: 0, total: 100 }, counts: NONE, found: { all: 200, withPlaceAndDate: 100 },
  tools: { vision: false, clip: true, judge: null }, ...changes,
});
const done: LibraryStatus['sorting'] = { state: 'done', checked: 100, total: 100 };

test('the link to Immich’s keys follows what is typed', () => {
  expect(keysPage('192.168.1.20:2283/photos')).toBe('http://192.168.1.20:2283/user-settings');
  expect(keysPage(' https://photos.example.com ')).toBe('https://photos.example.com/user-settings');
  for (const typed of ['', 'http://', 'not an address']) expect(keysPage(typed)).toBeNull();
});

test('a game can start as soon as one photo is ready', () => {
  expect(progressOf(status({ found: null }))).toMatchObject({ next: 'wait', line: 'Counting your photos…' });
  expect(progressOf(status({}))).toMatchObject({ next: 'wait' });
  expect(progressOf(status({ counts: { ...NONE, ready: 1 } }))).toMatchObject({ next: 'play', line: '1 photo ready. More come in while you play.' });
  expect(progressOf(status({ counts: { ...NONE, ready: 1200, approved: 34 }, sorting: done }))).toMatchObject({ next: 'play', line: '1,234 photos ready.' });
});

test('with nothing to play, it says why and leads to the library', () => {
  const stuck = (changes: Partial<LibraryStatus>) => progressOf(status({ sorting: done, ...changes }));
  expect(stuck({ counts: { ...NONE, 'needs-person': 3 } })).toMatchObject({ next: 'library', line: expect.stringContaining('3 photos') });
  expect(stuck({ found: { all: 50, withPlaceAndDate: 0 } })).toMatchObject({ next: 'library', line: expect.stringContaining('place and a date') });
  expect(stuck({ counts: { ...NONE, held: 9 } })).toMatchObject({ next: 'library' });
  expect(stuck({ sorting: { ...done, state: 'paused' } })).toMatchObject({ next: 'library', title: 'Sorting is paused' });
  expect(stuck({ connection: 'offline', message: 'Is Immich running?' })).toMatchObject({ next: 'library', line: 'Is Immich running?' });
});
