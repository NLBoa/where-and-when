import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { atMost, closeNote, filled } from '../client/src/phone/useGuess.ts';
import { asker, demoNames, move, shown, stillFit, suggestUrl, type Question } from '../client/src/ui/SuggestBox.tsx';
import type { PartView } from '../shared/types.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const city = (text: string): Question => ({ kind: 'city', text });

test('only a city is asked for within a place', () => {
  expect(suggestUrl({ kind: 'city', text: ' São ', within: 'Brazil' })).toBe('/api/suggest?kind=city&q=S%C3%A3o&within=Brazil');
  expect(suggestUrl({ kind: 'city', text: 'Rome', within: ' ' })).toBe('/api/suggest?kind=city&q=Rome');
  expect(suggestUrl({ kind: 'state', text: 'New', within: 'Italy' })).toBe('/api/suggest?kind=state&q=New');
});

test('shows at most 4, and nothing that is already typed', () => {
  expect(shown(['a', 'b', 'b', 'c', 'd', 'e'], 'x')).toEqual(['a', 'b', 'c', 'd']);
  expect(shown(['Málaga'], 'malaga ')).toEqual([]);
  expect(shown(['Rome', 'Romeoville'], 'Rome')).toHaveLength(2);
  expect(shown(['Rome'], ' ')).toEqual([]);
  expect(stillFit(['Rome', 'San Remo', 'Milan'], 're')).toEqual(['San Remo']);
});

test('the highlight goes round through "none"', () => {
  expect([move(-1, 1, 2), move(0, 1, 2), move(1, 1, 2), move(-1, -1, 2), move(0, -1, 2), move(-1, 1, 0)]).toEqual([0, 1, -1, 1, -1, -1]);
});

test('asks once after a pause, and not for empty text', async () => {
  const show = vi.fn(), get = vi.fn(async (q: Question) => [q.text]);
  const { ask } = asker(show, get);
  ask(city('r')); await vi.advanceTimersByTimeAsync(100);
  ask(city('ro')); await vi.advanceTimersByTimeAsync(120);
  expect(get).toHaveBeenCalledTimes(1);
  expect(show.mock.calls).toEqual([[['ro']]]);
  ask(city(' ')); await vi.advanceTimersByTimeAsync(500);
  expect(get).toHaveBeenCalledTimes(1);
  expect(show).toHaveBeenLastCalledWith([]);
});

test('a slow old answer never replaces a newer one, and a failure shows nothing', async () => {
  const show = vi.fn(), signals: AbortSignal[] = [];
  const { ask, stop } = asker(show, (q, signal) => { signals.push(signal); return new Promise((yes, no) => setTimeout(() => (q.text === 'bad' ? no(new Error('down')) : yes([q.text])), q.text === 'slow' ? 1000 : 50)); });
  ask(city('slow')); await vi.advanceTimersByTimeAsync(200);
  ask(city('fast')); await vi.advanceTimersByTimeAsync(2000);
  expect(signals[0]!.aborted).toBe(true);
  expect(show.mock.calls).toEqual([[['fast']]]);
  ask(city('bad')); await vi.advanceTimersByTimeAsync(500);
  expect(show).toHaveBeenLastCalledWith([]);
  ask(city('late')); await vi.advanceTimersByTimeAsync(130); stop(); await vi.advanceTimersByTimeAsync(500);
  expect(show).toHaveBeenCalledTimes(2);
});

test('demo names stay inside the typed place', () => {
  expect(demoNames({ kind: 'city', text: 'ro', within: 'italy' })).toEqual(['Rome', 'Rovigo', 'Rovereto']);
  expect(demoNames({ kind: 'state', text: 'new' })).toHaveLength(4);
});

test('typing is sent at most 5 times a second, ending with the last', async () => {
  const sent: [number, number][] = [], start = Date.now();
  const { push, stop } = atMost((n: number) => sent.push([n, Date.now() - start]));
  for (let n = 0; n < 20; n++) { push(n); await vi.advanceTimersByTimeAsync(50); }
  await vi.advanceTimersByTimeAsync(1000);
  expect(sent.at(-1)![0]).toBe(19);
  expect(sent.slice(1).every(([, at], i) => at - sent[i]![1] >= 200)).toBe(true);
  const count = sent.length;
  push(20); push(21); stop(); await vi.advanceTimersByTimeAsync(1000);
  expect(sent).toHaveLength(count);
  push(22); await vi.advanceTimersByTimeAsync(0);
  expect(sent.at(-1)![0]).toBe(22);
});

test('close notes stay short', () => {
  expect(['Tivoli', 'Lake Placid', 'Llanfairpwllgwyngyll', 'New York City'].map(closeNote)).toEqual(['Tivoli is close', 'Lake Placid close', 'Llanfairpw… close', 'New York C… close']);
});

test('solved parts and spaces do not count as filled in', () => {
  const parts = (['place', 'city', 'year', 'month'] as const).map((key) => ({ key, state: key === 'place' ? 'solved' : 'open' }) as PartView);
  expect(filled(parts, { place: 'Italy', city: ' ', year: null, month: 6 })).toEqual(['month']);
});
