import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALLOWED, fieldOf, ImmichClient, ImmichError, VIEW_ONLY_PERMISSIONS, type ImmichAsset } from '../server/immich/client.ts';
import { readConnection, saveConnection } from '../server/immich/setup.ts';
import { sampleAlbum } from '../server/library/sample/album.ts';
import { startStandIn, type Change, type StandIn, type StandInOptions } from '../server/library/sample/stand-in.ts';

const KEY = 'secret-key-0123456789';
let dir: string;
const closing: (() => Promise<unknown>)[] = [];
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'where-and-when-')); });
afterEach(async () => {
  for (const close of closing.splice(0)) await close();
  rmSync(dir, { recursive: true, force: true });
});

async function standIn(options: Partial<StandInOptions> = {}): Promise<StandIn> {
  const s = await startStandIn({ cacheDir: dir, key: KEY, ...options });
  closing.push(s.close);
  return s;
}
async function everyPhoto(client: ImmichClient): Promise<ImmichAsset[]> {
  const all: ImmichAsset[] = [];
  for await (const page of client.photos()) all.push(...page);
  return all;
}
/** What went wrong, after making sure the key isn't in it. */
async function problem(work: Promise<unknown>, key = KEY) {
  const error = await work.then(() => null, (e: unknown) => e);
  if (!(error instanceof ImmichError)) throw new Error(`Expected an Immich problem, got ${String(error)}`);
  expect([error.message, error.stack, String(error.cause), ...error.hints].join('\n')).not.toContain(key);
  return { problem: error.problem, field: fieldOf(error.problem) };
}

describe('Immich is view only', () => {
  it('refuses anything not on the list before it leaves the Mac', async () => {
    const s = await standIn();
    const client = new ImmichClient(s.url, KEY) as unknown as { send(method: string, path: string, body?: unknown): Promise<unknown> };
    const id = sampleAlbum()[0]!.id;
    for (const [method, path] of [
      ['DELETE', '/api/assets'], ['PUT', `/api/assets/${id}`], ['POST', '/api/assets'], ['PATCH', `/api/people/${id}`], ['POST', '/api/albums'],
      ['POST', '/api/search/metadata/../../assets'], ['DELETE', '/api/search/metadata'], ['POST', '/api/faces'],
      ['GET', `/api/assets/${id}/original`], ['GET', `/api/assets/${id}/thumbnail?size=preview&edited=true&x=1`],
    ] as const) await expect(client.send(method, path, {})).rejects.toThrow(/only look/);
    expect(s.requests).toEqual([]);
  });

  it('only looks, whatever it is asked for', async () => {
    const s = await standIn();
    const client = new ImmichClient(s.url, KEY);
    await client.check();
    const people = (await client.people().next()).value!;
    const photo = (await everyPhoto(client)).find((p) => p.people!.length > 0)!;
    expect((await client.portrait(people[0]!.id)).length).toBeGreaterThan(1000);
    expect((await client.preview(photo.id)).length).toBeGreaterThan(1000);
    expect((await client.original(photo.id)).length).toBeGreaterThan(1000);
    expect(await client.faces(photo.id)).toHaveLength(photo.people!.length);
    expect(new Set(s.requests.map((r) => r.path.split('?')[0]!.replace(/[0-9a-f-]{36}/, 'id'))).size).toBe(ALLOWED.length);
    for (const r of s.requests) expect(ALLOWED.some((a) => a.method === r.method && a.path.test(r.path)), `${r.method} ${r.path}`).toBe(true);
    // The address is checked before the key is sent there.
    expect(s.requests.filter((r) => !r.withKey).map((r) => r.path)).toEqual(['/api/server/version']);
  });
});

describe('trouble connecting', () => {
  it('blames the key when the key is wrong', async () => {
    const s = await standIn();
    expect(await problem(new ImmichClient(s.url, 'another-key-987').check(), 'another-key-987')).toEqual({ problem: 'bad-key', field: 'key' });
    // Not even a key that can't be sent, which Node repeats in its own error.
    expect((await problem(new ImmichClient(s.url, 'bad\nkey-987').check(), 'key-987')).problem).toBe('unreachable');
  });
  it('refuses a key that can change things, and reads nothing with it', async () => {
    for (const extra of ['asset.delete', 'all']) {
      const s = await standIn({ permissions: [...VIEW_ONLY_PERMISSIONS, extra] });
      expect(await problem(new ImmichClient(s.url, KEY).check())).toEqual({ problem: 'too-powerful', field: 'key' });
      expect(s.requests.map((r) => r.path)).toEqual(['/api/server/version', '/api/api-keys/me']);
    }
  });
  it('blames the key when a permission is missing', async () => {
    const s = await standIn({ permissions: ['asset.read', 'person.read', 'face.read'] });
    expect(await problem(new ImmichClient(s.url, KEY).check())).toEqual({ problem: 'missing-permission', field: 'key' });
  });
  it('blames the address for an old version, another website, a redirect and an offline NAS', async () => {
    const old = await standIn({ version: [3, 1, 9] });
    expect(await problem(new ImmichClient(old.url, KEY).check())).toEqual({ problem: 'too-old', field: 'url' });

    const seen: unknown[] = [];
    const other = createServer((req, res) => {
      seen.push(req.headers['x-api-key']);
      if (req.url!.startsWith('/moved')) res.writeHead(302, { location: 'http://127.0.0.1:9/' }).end();
      else res.end('<h1>A printer</h1>');
    });
    await new Promise<void>((done) => other.listen(0, '127.0.0.1', done));
    closing.push(() => new Promise((done) => { other.closeAllConnections(); other.close(done); }));
    const url = `http://127.0.0.1:${(other.address() as AddressInfo).port}`;
    expect(await problem(new ImmichClient(url, KEY).check())).toEqual({ problem: 'not-immich', field: 'url' });
    expect(await problem(new ImmichClient(`${url}/moved`, KEY).check())).toEqual({ problem: 'moved', field: 'url' });
    expect(seen).toEqual([undefined, undefined]);

    let offline = false;
    const nas = await standIn({ broken: () => offline });
    const client = new ImmichClient(nas.url, KEY);
    await client.check();
    offline = true;
    expect(await problem(client.check())).toEqual({ problem: 'unreachable', field: 'url' });
    offline = false;
    await client.check();
  });
});

describe('hints for a homelab', () => {
  const hints = (address: string) => new ImmichClient(address, KEY).check().then(() => '', (e: ImmichError) => e.hints.join(' '));

  it('says so when Immich takes too long, or answers with nothing', async () => {
    const answers = (listener: Parameters<typeof createServer>[1]) => new Promise<{ url: string; close(): void }>((done) => {
      const server = createServer(listener).listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => { server.closeAllConnections(); server.close(); } }));
    });
    const failure = (url: string) => new ImmichClient(url, 'key-0123456789').check().then(() => null, (e: unknown) => e as ImmichError);
    const { timeout } = AbortSignal;
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => timeout.call(AbortSignal, 50));
    const silent = await answers(() => {});
    const slow = await failure(silent.url);
    silent.close();
    vi.restoreAllMocks();
    // "unreachable" is also what makes sorting try again by itself.
    expect(slow).toMatchObject({ problem: 'unreachable' });
    expect(slow!.hints[0] + slow!.hints[1]).toContain('took too long');
    const empty = await answers((req, res) => void res.end(req.url!.includes('version') ? '{"major":3,"minor":2,"patch":0}' : 'null'));
    expect(await failure(empty.url)).toMatchObject({ problem: 'odd-answer' });
    empty.close();
  });
  it('explains localhost, https on a plain port and a sign-in page in front of Immich', async () => {
    // Nothing listens on port 9.
    expect(await hints('http://localhost:9')).toContain('only the game’s own container');

    const proxy = createServer((_req, res) => res.writeHead(302, { location: 'https://auth.example.com/login' }).end());
    await new Promise<void>((done) => proxy.listen(0, '127.0.0.1', done));
    closing.push(() => new Promise((done) => { proxy.closeAllConnections(); proxy.close(done); }));
    const { port } = proxy.address() as AddressInfo;
    expect(await hints(`http://127.0.0.1:${port}`)).toContain('If that is a sign-in page');
    expect(await hints(`https://127.0.0.1:${port}`)).toContain(`Try http://127.0.0.1:${port}.`);
  });
});

describe('reading the library', () => {
  it('pages through every ordinary photo, and leaves out the rest', async () => {
    // More than the stand-in puts on one page.
    const album = [0, 1, 2].flatMap((n) => sampleAlbum().map((p) => ({ ...p, id: p.id.replace('11111111', `1111111${n}`) })));
    const images = album.filter((p) => p.type !== 'VIDEO');
    const [trashed, archived, gone] = images as [typeof album[0], typeof album[0], typeof album[0]];
    const changes = new Map<string, Change>([[trashed.id, { isTrashed: true }], [archived.id, { visibility: 'archive' }], [gone.id, { gone: true }]]);
    const s = await standIn({ album, changes });
    const found = await everyPhoto(new ImmichClient(s.url, KEY));
    expect(found.map((p) => p.id)).toEqual(images.slice(3).map((p) => p.id));
    expect(s.requests.length).toBeGreaterThan(2);
    // The caller counts these, so they have to arrive.
    expect(found.some((p) => !p.exifInfo!.city)).toBe(true);
    expect(found.some((p) => !p.exifInfo!.dateTimeOriginal)).toBe(true);
    expect(found.some((p) => !p.people!.length)).toBe(true);
    expect(found.find((p) => p.exifInfo!.city === 'Queenstown')!.exifInfo).toMatchObject({ latitude: -45.03, longitude: 168.66, country: 'New Zealand' });
  });
});

describe('the .env file', () => {
  it('keeps every other line when the connection is saved', () => {
    const file = join(dir, '.env');
    writeFileSync(file, '# My settings\nPORT=4790\nexport IMMICH_URL="http://old:2283" # the NAS\n#IMMICH_API_KEY=not-this-one\nOTHER=\'a b\'\nIMMICH_API_KEY=\'old-key-123\'\nIMMICH_URL=http://older:2283', { mode: 0o644 });
    expect(readConnection(file)).toEqual({ url: 'http://older:2283', key: 'old-key-123' });
    const next = { url: 'http://192.168.1.20:2283', key: `new#key'$&12` };
    saveConnection(file, next);
    expect(readConnection(file)).toEqual(next);
    expect(readFileSync(file, 'utf8')).toBe(`# My settings\nPORT=4790\nIMMICH_URL=http://192.168.1.20:2283\n#IMMICH_API_KEY=not-this-one\nOTHER='a b'\nIMMICH_API_KEY=\`${next.key}\`\n`);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readdirSync(dir)).toEqual(['.env']);
  });
  it('starts a new file, and has no connection until both parts are there', () => {
    const file = join(dir, '.env');
    expect(readConnection(file)).toBeNull();
    writeFileSync(file, 'IMMICH_URL=http://nas:2283\nIMMICH_API_KEY=\n');
    expect(readConnection(file)).toBeNull();
    rmSync(file);
    saveConnection(file, { url: 'http://nas:2283', key: KEY });
    expect(readConnection(file)).toEqual({ url: 'http://nas:2283', key: KEY });
  });
});
