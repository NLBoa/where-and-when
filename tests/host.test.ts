import { afterEach, expect, test, vi } from 'vitest';
import { ask, UNREACHABLE } from '../client/src/host/ask.ts';

const answer = (body: string, status: number) => vi.stubGlobal('fetch', async () => new Response(body, { status }));
afterEach(() => vi.unstubAllGlobals());

test('passes on the server’s own message, and copes without one', async () => {
  answer('{"message":"A game is going on."}', 409);
  await expect(ask('/x')).rejects.toThrow('A game is going on.');
  answer('<h1>Bad gateway</h1>', 502);
  await expect(ask('/x')).rejects.toThrow('That didn’t work. Try again.');
  vi.stubGlobal('fetch', async () => { throw new TypeError('Load failed'); });
  await expect(ask('/x')).rejects.toThrow(UNREACHABLE);
});
