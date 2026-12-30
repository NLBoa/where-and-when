import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { NEEDED_PERMISSIONS } from '../shared/immich.ts';
import { ImmichClient } from '../server/immich/client.ts';
import { ConnectError, openLibrary } from '../server/library/index.ts';
import { PhotoLibrary } from '../server/library/photo-library.ts';
import { mirrored, startStandIn, type StandIn } from '../server/library/sample/stand-in.ts';
import { Store } from '../server/library/store.ts';
import { SampleSorter } from '../server/photos/sorter.ts';

const ANYONE = { people: [] };
const NOBODY = new Set<string>();
const root = mkdtempSync(join(tmpdir(), 'where-and-when-'));
let immich: StandIn;
let down = false;
const open: PhotoLibrary[] = [];
let folders = 0;

/** GitHub's computers take a while to paint and sort everything, so it happens once and most tests start from a copy. */
const template = join(root, 'template');
const SLOW = 60_000;

beforeAll(async () => {
  immich = await startStandIn({ cacheDir: join(root, 'painted'), broken: () => down });
  const { l } = library(template);
  l.sorting('start');
  await l.settled();
  await close(l);
}, SLOW * 2);
afterAll(async () => {
  await Promise.all(open.map((l) => l.close()));
  await immich.close();
  rmSync(root, { recursive: true, force: true });
});

function library(dir = join(root, `library-${folders++}`)) {
  const l = new PhotoLibrary({ dir, client: new ImmichClient(immich.url, immich.key), sorter: new SampleSorter(), source: 'immich', address: immich.url });
  l.patience = 100;
  open.push(l);
  return { l, dir };
}
async function sorted(dir = join(root, `library-${folders++}`)) {
  cpSync(template, dir, { recursive: true, force: false });
  const made = library(dir);
  made.l.sorting('start');
  await made.l.settled();
  return made;
}
const close = async (l: PhotoLibrary) => { open.splice(open.indexOf(l), 1); await l.close(); };
const until = async (done: () => boolean) => { while (!done()) await new Promise((r) => setTimeout(r, 20)); };

test('sorts what has a place and a date, and gives each player other photos', async () => {
  const { l } = await sorted();
  const s = l.status();
  expect(s).toMatchObject({ connection: 'connected', sorting: { state: 'done' } });
  expect(s.found!.withPlaceAndDate).toBeLessThan(s.found!.all);
  expect(s.sorting).toMatchObject({ checked: s.found!.withPlaceAndDate, total: s.found!.withPlaceAndDate });
  expect(s.counts.held).toBeGreaterThan(0);
  expect(s.counts.ready).toBeGreaterThanOrEqual(40);

  const given = new Set<string>();
  for (let player = 0; player < 4; player++) {
    const dealt = l.deal(ANYONE, 10, given);
    expect(dealt).toHaveLength(10);
    // Place and date must not go along to a phone.
    expect(Object.keys(dealt[0]!).sort()).toEqual(['height', 'id', 'width']);
    for (const p of dealt) { expect(given.has(p.id)).toBe(false); given.add(p.id); }
  }
});

test('only approved photos are picked, and a decision outlasts a restart', async () => {
  const { l, dir } = await sorted();
  expect(l.pick(ANYONE, 15, 0)).toEqual([]);
  const [yes, no] = l.deal(ANYONE, 2, NOBODY);
  l.decide(yes!.id, 'approved');
  l.decide(no!.id, 'tossed');
  await close(l);

  const { l: later } = await sorted(dir);
  expect(later.pick(ANYONE, 15, Date.now()).map((p) => p.id)).toEqual([yes!.id]);
  expect(later.deal(ANYONE, 500, NOBODY).map((p) => p.id)).not.toContain(no!.id);
  expect(later.photos('tossed', 0, 10).photos.map((p) => p.id)).toEqual([no!.id]);
  later.decide(yes!.id, 'held');
  expect(later.pick(ANYONE, 15, 0)).toEqual([]);
});

test('earlier approved photos come first, and played ones only when the rest is used up', async () => {
  const { l } = await sorted();
  const ids = l.deal(ANYONE, 6, NOBODY).map((p) => p.id);
  for (const id of ids.slice(0, 3)) l.decide(id, 'approved');
  await new Promise((r) => setTimeout(r, 5));
  const lobby = Date.now();
  for (const id of ids.slice(3)) l.decide(id, 'approved');
  const names = new Map((await l.people()).map((p) => [p.id, p.name]));
  const said = new Map(l.photos('approved', 0, 500).photos.map((p) => [p.id, p.people]));
  for (const p of l.pick(ANYONE, 6, lobby)) expect(p.people.flatMap((id) => names.get(id) ?? [])).toEqual(said.get(p.id));
  const order = () => l.pick(ANYONE, 6, lobby).map((p) => p.id);
  expect(new Set(order().slice(0, 3))).toEqual(new Set(ids.slice(0, 3)));
  l.markPlayed(ids[0]!);
  expect(order().at(-1)).toBe(ids[0]);
  expect(l.pick(ANYONE, 5, lobby).map((p) => p.id)).not.toContain(ids[0]);
});

test('photos of the players, and the others after them', async () => {
  const { l } = await sorted();
  const people = await l.people();
  expect(people.every((p) => p.name)).toBe(true);
  expect(people.map((p) => l.person(p.id)?.name)).toEqual(people.map((p) => p.name));
  expect(l.person('nobody')).toBeNull();
  expect(people.map((p) => p.name)).toEqual(expect.arrayContaining(['Ana', 'Ben', 'Cam', 'Dee']));
  const ana = people.find((p) => p.name === 'Ana')!;
  const ben = people.find((p) => p.name === 'Ben')!;
  const both = { people: [ana.id, ben.id] };
  const who = new Map(l.photos('ready', 0, 500).photos.map((p) => [p.id, p.people]));
  const dealt = (count: number, others = false) => l.deal({ ...both, others }, count, NOBODY).map((p) => who.get(p.id)!);
  const has = (n: string[]) => n.includes('Ana') || n.includes('Ben');
  const all = dealt(500);
  expect(all.length).toBe(l.match(both).matching);
  expect(all.every(has)).toBe(true);
  expect(l.match(ANYONE).matching).toBeGreaterThan(all.length);
  // Both get about as many, whoever has more photos.
  const few = dealt(8), times = (name: string) => few.filter((n) => n.includes(name)).length;
  expect(Math.abs(times('Ana') - times('Ben'))).toBeLessThanOrEqual(1);
  // With the others let in, theirs still come first.
  const more = dealt(500, true);
  expect(more).toHaveLength(l.match(ANYONE).matching);
  expect(more.findIndex((n) => !has(n))).toBe(all.length);
  expect((await l.face(ana.id))!.length).toBeGreaterThan(1000);
  expect(await l.face('00000000-0000-4000-8000-999999999999')).toBeNull();
});

test('near-duplicates give one photo', async () => {
  const { l } = await sorted();
  const s = l.status();
  const shown = Object.values(s.counts).reduce((a, b) => a + b, 0);
  expect(shown).toBeLessThan(s.sorting.total);
  const [first] = l.deal(ANYONE, 1, NOBODY);
  expect(l.deal(ANYONE, 500, new Set([first!.id]))).toHaveLength(s.counts.ready - 1);
});

test('pictures are clean, the promised size, and still there without Immich', async () => {
  const { l } = await sorted();
  const [p] = l.deal(ANYONE, 1, NOBODY);
  const meta = await sharp(await l.picture(p!.id)).metadata();
  expect(meta).toMatchObject({ format: 'jpeg', width: p!.width, height: p!.height });
  expect(meta.exif).toBeUndefined();
  down = true;
  try {
    expect((await l.picture(p!.id)).length).toBeGreaterThan(1000);
  } finally { down = false; }
  await expect(l.picture('not-an-id')).rejects.toThrow();
});

test('looks only at new and changed photos, and a changed one needs a new yes', async () => {
  const { l, dir } = await sorted();
  const [kept, changed] = l.deal(ANYONE, 2, NOBODY).map((p) => p.id);
  l.decide(kept!, 'approved');
  l.decide(changed!, 'approved');
  await close(l);
  immich.options.changes!.set(changed!, { checksum: 'another' });
  immich.requests.length = 0;
  try {
    const { l: again } = await sorted(dir);
    const fetched = immich.requests.filter((r) => r.path.includes('/thumbnail')).map((r) => r.path);
    // The one that can't be opened gets another chance each time.
    expect(fetched).toHaveLength(2);
    expect(fetched.some((path) => path.includes(changed!))).toBe(true);
    expect(fetched.some((path) => path.includes(kept!))).toBe(false);
    expect(again.pick(ANYONE, 15, 0).map((p) => p.id)).toEqual([kept]);
  } finally { immich.options.changes!.delete(changed!); }
});

test('says when Immich is away and goes on when it is back', async () => {
  down = true;
  const { l } = library();
  l.sorting('start');
  await until(() => l.status().connection === 'offline');
  expect(l.status().message).toBeTruthy();
  down = false;
  await l.settled();
  expect(l.status()).toMatchObject({ connection: 'connected', message: null, sorting: { state: 'done' } });
}, SLOW);

test('pausing stops it, also after a restart, and starting goes on', async () => {
  const { l, dir } = library();
  l.sorting('start');
  await until(() => l.status().sorting.checked > 3);
  l.sorting('pause');
  await l.settled();
  const { checked, total, state } = l.status().sorting;
  expect(state).toBe('paused');
  expect(checked).toBeLessThan(total);
  await close(l);
  const { l: later } = library(dir);
  later.resume();
  expect(later.status().sorting).toEqual({ state: 'paused', checked, total });
  later.sorting('start');
  await later.settled();
  expect(later.status().sorting.state).toBe('done');
}, SLOW);

test('starts with the sample photos and changes to Immich once the address and key are right', async () => {
  const envFile = join(root, 'env');
  cpSync(join(root, 'painted'), join(root, 'game', 'sample', 'painted'), { recursive: true });
  const options = { dataDir: join(root, 'game'), envFile, sorter: () => new SampleSorter() };
  const l = await openLibrary(options);
  expect(l.status()).toMatchObject({ connection: 'not-connected', source: 'sample' });

  const wrong = await l.connect(immich.url, 'not-the-right-key').catch((e: unknown) => e);
  expect(wrong).toBeInstanceOf(ConnectError);
  expect(wrong).toMatchObject({ field: 'key' });
  await expect(l.connect('http://127.0.0.1:1', immich.key)).rejects.toMatchObject({ field: 'url' });
  expect(l.status().source).toBe('sample');

  expect(await l.connect(`${immich.url}/photos/`, immich.key)).toMatchObject({ source: 'immich', address: immich.url });
  await until(() => l.status().sorting.state === 'done');
  expect(JSON.stringify(l.status())).not.toContain(immich.key);
  await l.close();
  expect(readFileSync(envFile, 'utf8')).toContain(immich.key);

  const later = await openLibrary(options);
  expect(later.status().source).toBe('immich');
  await later.close();
}, SLOW);

test('gives the full-size file only with the download permission, and only of the picture that was checked', async () => {
  const { l } = await sorted();
  const { id } = l.deal(ANYONE, 1, NOBODY)[0]!;
  const big = (await l.original(id))!, small = await l.picture(id);
  expect(big).toMatchObject({ type: 'image/jpeg', ending: 'jpg' });
  expect((await sharp(big.data).metadata()).width).toBeGreaterThan((await sharp(small).metadata()).width!);
  immich.options.permissions = NEEDED_PERMISSIONS;
  expect(await l.original(id)).toBeNull();
  expect(l.status().connection).toBe('connected');
  delete immich.options.permissions;
  immich.options.changes!.set(id, { edited: mirrored });
  expect(await l.original(id)).toBeNull();
  immich.options.changes!.delete(id);
}, SLOW);

test('with a full disk the photos can still be seen and played, and it says what is wrong', async () => {
  const { l } = await sorted();
  const full = Object.assign(new Error('database or disk is full'), { code: 'ERR_SQLITE_ERROR', errcode: 13 });
  const store = (l as unknown as { store: Store }).store;
  const { run } = store;
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  const [first] = l.deal(ANYONE, 1, new Set());
  l.decide(first!.id, 'approved');
  store.run = () => { throw full; };
  // The game does this from a timer, where an error would end it for everybody.
  expect(() => l.markPlayed(first!.id)).not.toThrow();
  expect(l.match(ANYONE)).toMatchObject({ approved: 1, fresh: 0 });
  expect(() => l.decide(first!.id, 'tossed')).toThrow('full');
  store.run = run;

  // Every photo has to be looked at again, but nothing can be saved about it.
  store.run('DELETE FROM checks');
  store.run = (sql, ...values) => { if (sql.includes('INTO checks')) throw full; run.call(store, sql, ...values); };
  l.sorting('start');
  await l.settled();
  expect(l.status()).toMatchObject({ sorting: { state: 'idle', checked: 0 }, message: expect.stringMatching(/can’t save.*full/) });
  store.run = run;
  l.sorting('start');
  await l.settled();
  expect(l.status()).toMatchObject({ sorting: { state: 'done' }, message: null });
  quiet.mockRestore();
}, SLOW);

test('a change that is undone by a full disk still says why', () => {
  const store = new Store(join(root, `store-${folders++}`));
  expect(() => store.transaction(() => { store.db.exec('ROLLBACK'); throw new Error('database or disk is full'); })).toThrow('disk is full');
  store.db.close();
});
