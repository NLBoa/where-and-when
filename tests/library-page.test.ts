import { afterEach, expect, test, vi } from 'vitest';
import { asProblem, httpApi } from '../client/src/library/api.ts';

const answer = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
const failure = async (p: Promise<unknown>) => asProblem(await p.then(() => null, (e: unknown) => e));
afterEach(() => vi.unstubAllGlobals());

test('a failed connection says which box was wrong', async () => {
  answer(400, { field: 'key', message: 'Immich did not accept the key.', hints: ['Make a new one.'] });
  expect(await failure(httpApi.connect('http://nas:2283', 'k'))).toMatchObject({ kind: 'key', message: 'Immich did not accept the key.', hints: ['Make a new one.'] });
  answer(400, { field: 'url', message: 'Nothing answered.' });
  expect(await failure(httpApi.connect('http://nas:2283', 'k'))).toMatchObject({ kind: 'url', hints: [] });
});

test('a 401 asks for the password', async () => {
  answer(401, null);
  expect((await failure(httpApi.status())).kind).toBe('sign-in');
});

test('a stopped game is told apart from a refusal', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
  expect((await failure(httpApi.status())).kind).toBe('unreachable');
});

test('a decision goes to the right photo', async () => {
  answer(200, {});
  await httpApi.decide('a/b', 'tossed');
  expect(fetch).toHaveBeenCalledWith('/api/library/photos/a%2Fb', expect.objectContaining({ method: 'POST', body: '{"decision":"tossed"}' }));
});
