import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { RULES } from '../shared/rules.ts';
import type { PhotoFilter, ToServer } from '../shared/types.ts';
import type { Judge, Library } from '../server/contracts.ts';
import { readMessage } from '../server/live/messages.ts';
import { Room } from '../server/live/room.ts';

/** What players receive, as text. Random ids are taken out, because one of them can hold the digits of a year. */
const sent = (...views: unknown[]) => JSON.stringify(views).replace(/[\da-f]{8}(-[\da-f]{4,12}){4}/g, 'an id');

const judge: Judge = { model: null, judge: async () => ({ kind: 'judged', place: 'exact', city: 'exact', by: 'plain' }), close: async () => {} };
/** A pool of made-up photos that remembers what was decided. */
function pool(size: number, broken: string[] = [], who: (i: number) => string[] = () => []) {
  const photos = Array.from({ length: size }, (_, i) => ({ id: `p${i}`, width: 4, height: 3, people: who(i) }));
  const fit = ({ people, others }: PhotoFilter) => photos.filter((p) => !people.length || others || p.people.some((id) => people.includes(id)));
  const said = new Map<string, string>(), played: string[] = [];
  const library = {
    person: (id: string) => (id.startsWith('face-') ? { id, name: id.slice(5) } : null),
    status: () => ({ source: 'sample', sorting: { state: 'done' } }),
    match: (f: PhotoFilter) => { const all = fit(f), approved = all.filter((p) => said.get(p.id) === 'approved').length; return { matching: approved + all.filter((p) => !said.has(p.id)).length, approved, fresh: all.filter((p) => said.get(p.id) === 'approved' && !played.includes(p.id)).length, needed: RULES.maxPhotos, enough: true }; },
    deal: (f: PhotoFilter, count: number, except: ReadonlySet<string>) => fit(f).filter((p) => !said.has(p.id) && !except.has(p.id)).slice(0, count),
    decide: (id: string, d: string) => void said.set(id, d),
    pick: (f: PhotoFilter, count: number) => fit(f).filter((p) => said.get(p.id) === 'approved').sort((a, b) => +played.includes(a.id) - +played.includes(b.id)).slice(0, count).map((p) => ({ ...p, answer: { country: 'Italy', countryCode: 'IT', state: null, city: 'Rome', lat: null, lon: null, year: 2019, month: 6 } })),
    markPlayed: (id: string) => void played.push(id),
    original: async (id: string) => (id === 'p0' ? { data: Buffer.from(`full ${id}`), type: 'image/heic', ending: 'heic' } : null),
    picture: async (id: string) => { if (broken.includes(id)) throw new Error('gone'); return Buffer.from(id); },
  };
  return { library: library as unknown as Library, said, played };
}
let room: Room;
const open = (p: ReturnType<typeof pool>) => (room = new Room({ library: p.library, judge, target: 1000, code: 'SNOW', onChange: () => {} }));
const join = (name: string, hat: 'yellow' | 'blue' | 'green', host?: string) => { const j = room.join('snow', name, hat, host); if (!j.ok) throw new Error(j.message); return j; };
const look = () => room.view('http://mini', true);
/** Looks at the photos in front of this player and answers each. */
async function check(id: string, keep: (n: number) => boolean = () => true, most = 99) {
  for (let n = 0; n < most && room.you(id)!.checkPhoto; n++) {
    const photoId = room.you(id)!.checkPhoto!.id;
    if (await room.picture(photoId)) await room.act(id, { type: 'check', photoId, keep: keep(n) });
  }
}
const start = (id: string) => room.act(id, { type: 'host', action: 'start' });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { room?.close(); vi.useRealTimers(); });

test('everyone checks their own photos, and the host starts when there are enough', async () => {
  const p = pool(40);
  open(p);
  const ana = join('Ana', 'yellow', room.hostToken), ben = join('Ben', 'blue');
  const first = room.you(ana.playerId)!.checkPhoto!;
  expect(first.id).not.toBe(room.you(ben.playerId)!.checkPhoto!.id);
  expect(sent(look(), first)).not.toMatch(/p\d+"|Rome|Italy|\b2019\b/);
  // Nobody can say yes to a photo that never reached their phone.
  expect(await room.act(ana.playerId, { type: 'check', photoId: first.id, keep: true })).toMatchObject({ problem: 'not-allowed' });
  await check(ana.playerId);
  expect(look().lobby).toMatchObject({ approved: 10, canStart: false, everyoneReady: false });
  await check(ben.playerId);
  expect(look().lobby).toMatchObject({ approved: 20, canStart: true, everyoneReady: true, note: null });
  expect(await start(ben.playerId)).toMatchObject({ problem: 'not-allowed' });
  expect(await start(ana.playerId)).toBeNull();
  expect(look()).toMatchObject({ phase: 'reveal', lobby: null, maxPhotos: 15 });
  expect(p.played).toEqual(['p0']);
});

test('tossed photos are made up for with more to check', async () => {
  open(pool(40));
  const ana = join('Ana', 'yellow', room.hostToken), ben = join('Ben', 'blue');
  await check(ana.playerId, () => false);
  await check(ben.playerId, () => true, 10);
  expect(look().players.map((p) => p.check)).toEqual([{ done: 10, total: 13, finished: false }, { done: 10, total: 12, finished: false }]);
});

test('with few photos the game is shorter, and photos that won’t load are left out', async () => {
  open(pool(6, ['p1']));
  const ana = join('Ana', 'yellow', room.hostToken), ben = join('Ben', 'blue');
  await check(ana.playerId); await check(ben.playerId);
  expect(look().lobby).toMatchObject({ approved: 5, canStart: true });
  expect(look().lobby!.note).toMatch(/shorter game/);
  expect(await start(ana.playerId)).toBeNull();
  expect(look().maxPhotos).toBe(5);
});

test('a dropped player gets the seat back by name, and the old phone loses it', async () => {
  open(pool(40));
  const ana = join('Ana', 'yellow', room.hostToken), cam = join('Cam', 'green');
  room.dropped(cam.playerId);
  expect(room.join('LAKE', 'Cam', 'green')).toMatchObject({ ok: false, problem: 'wrong-code' });
  const back = join('cam', 'blue');
  expect(back.playerId).toBe(cam.playerId);
  expect(room.welcomeBack(cam.token)).toBeNull();
  expect(room.welcomeBack(back.token)).toBe(cam.playerId);
  expect(room.welcomeBack(ana.token)).toBe(ana.playerId);
});

test('a new game may take over only when nobody needs this one', () => {
  open(pool(40));
  expect(room.replaceable()).toBe(true);
  const ana = join('Ana', 'yellow', room.hostToken);
  expect(room.replaceable()).toBe(false);
  room.dropped(ana.playerId);
  expect(room.replaceable()).toBe(false);
  vi.advanceTimersByTime(RULES.emptyGameMs + 1);
  expect(room.replaceable()).toBe(true);
});

test('a photo the host removes is tossed for good and leaves every screen', async () => {
  const p = pool(40);
  open(p);
  const ana = join('Ana', 'yellow', room.hostToken), ben = join('Ben', 'blue');
  await check(ana.playerId); await check(ben.playerId);
  await start(ana.playerId);
  const { id } = look().photo!;
  expect(await room.picture(id)).toEqual(Buffer.from('p0'));
  // Not while the question is on, and there is no skipping it either.
  for (const action of ['next', 'never-again'] as const) expect(await room.act(ana.playerId, { type: 'host', action })).toMatchObject({ problem: 'not-allowed' });
  expect(look()).toMatchObject({ phase: 'reveal', photo: { id } });
  for (let s = 0; s < 200 && look().phase !== 'answer'; s++) await vi.advanceTimersByTimeAsync(1000);
  expect(look()).toMatchObject({ phase: 'answer', photo: { id } });
  await room.act(ana.playerId, { type: 'host', action: 'never-again' });
  expect(p.said.get('p0')).toBe('tossed');
  expect(await room.picture(id)).toBeNull();
});

test('a photo tossed on the library page, or just after its answer, leaves the game that is going on', async () => {
  const p = pool(40);
  open(p);
  const ana = join('Ana', 'yellow', room.hostToken), ben = join('Ben', 'blue');
  await check(ana.playerId); await check(ben.playerId);
  const starting = start(ana.playerId);
  const toss = (id: string) => { p.said.set(id, 'tossed'); room.decided(id, 'tossed'); };
  // One while the pictures load, one that is still to come, one that is up, and one on the last answer.
  toss('p1');
  await starting;
  toss('p3');
  room.decided('p4', 'approved');
  const seen: string[] = [];
  const answer = async () => { for (let s = 0; s < 2000 && look().phase !== 'answer'; s++) await vi.advanceTimersByTimeAsync(100); };
  while (look().phase !== 'winner') {
    const { id } = look().photo!;
    seen.push(String(await room.picture(id)));
    if (seen.length === 2) { toss('p2'); expect(await room.picture(id)).not.toBeNull(); }
    await answer();
    await room.act(ana.playerId, { type: 'host', action: 'next' });
    if (seen.length === 3) {
      // The tap was meant for the photo that has just gone.
      await room.act(ana.playerId, { type: 'host', action: 'never-again', on: { photoId: id } });
      expect(await room.picture(id)).toBeNull();
    }
  }
  expect(seen.slice(0, 5)).toEqual(['p0', 'p2', 'p4', 'p5', 'p6']);
  const kept = await Promise.all(look().winner!.memories.map(async (m) => String(await room.picture(m.photo.id))));
  expect(kept).toEqual(seen.filter((id) => id !== 'p2' && id !== 'p4'));
});

test('only messages a phone page would send get through', () => {
  const good: ToServer = { type: 'guess', guess: { place: 'Italy', city: '', year: 2019, month: null } };
  expect(readMessage(JSON.stringify(good))).toEqual(good);
  for (const bad of ['', '[]', 'null', '{"type":"join","code":"SNOW"}', '{"type":"guess"}', '{"type":"host","action":"win"}', '{"type":"host","action":"skip"}', '{"type":"hello","token":{}}', '{"type":"host","action":"end-game"}']) expect(readMessage(bad)).toBeNull();
  expect(readMessage('{"type":"guess","guess":{"place":["x"],"year":"2019"}}')).toEqual({ type: 'guess', guess: { place: '', city: '', year: null, month: null } });
});

test('the host can restart a running game, and so can a player who took over', async () => {
  open(pool(60));
  const ana = join('Ana', 'yellow', room.hostToken), ben = join('Ben', 'blue');
  await check(ana.playerId); await check(ben.playerId);
  await start(ana.playerId);
  expect(await room.act(ben.playerId, { type: 'host', action: 'restart' })).toMatchObject({ problem: 'not-allowed' });
  expect(room.isHost(ben.token)).toBe(false);
  room.dropped(ana.playerId);
  vi.advanceTimersByTime(RULES.hostGraceMs);
  expect(room.isHost(ben.token)).toBe(true);
  expect(await room.act(ben.playerId, { type: 'host', action: 'restart' })).toBeNull();
  expect(look()).toMatchObject({ phase: 'lobby', code: 'SNOW', players: [{ name: 'Ana', connected: false }, { name: 'Ben', isHost: true }] });
  expect(room.you(ben.playerId)!.checkPhoto).not.toBeNull();
});

test('after everyone left, the same code opens an empty lobby and the first one in is host', async () => {
  open(pool(60));
  const ana = join('Ana', 'yellow', room.hostToken), ben = join('Ben', 'blue');
  await check(ana.playerId); await check(ben.playerId);
  await start(ana.playerId);
  room.dropped(ana.playerId); room.dropped(ben.playerId);
  room.reopen();
  expect(look()).toMatchObject({ phase: 'lobby', code: 'SNOW', players: [] });
  expect(room.welcomeBack(ana.token)).toBeNull();
  const cam = join('Cam', 'yellow');
  expect(look().players).toMatchObject([{ name: 'Cam', isHost: true }]);
  expect(room.isHost(cam.token)).toBe(true);
});

test('a player picks who they are by Immich id, and an unknown one is refused', async () => {
  open(pool(40));
  expect(room.join('snow', 'Ana', 'yellow', undefined, 'gone')).toMatchObject({ ok: false, problem: 'unknown-person' });
  const ana = room.join('snow', 'Ana', 'yellow', undefined, 'face-Ana');
  if (!ana.ok) throw new Error(ana.message);
  expect(room.you(ana.playerId)!.person).toEqual({ id: 'face-Ana', name: 'Ana' });
  expect(room.join('snow', 'Ben', 'blue', undefined, 'face-Ana')).toMatchObject({ problem: 'person-taken' });
  expect(await room.act(ana.playerId, { type: 'person', personId: 'gone' })).toMatchObject({ problem: 'unknown-person' });
  expect(await room.act(ana.playerId, { type: 'person', personId: null })).toBeNull();
  expect(room.you(ana.playerId)!.person).toBeNull();
  expect(JSON.stringify(look())).not.toContain('face-');
  expect(readMessage('{"type":"person","personId":null}')).toEqual({ type: 'person', personId: null, samePerson: false });
  expect(readMessage('{"type":"person","personId":7}')).toBeNull();
});

/** Joins as someone in the photos. */
const joinAs = (name: string, hat: 'yellow' | 'blue' | 'green', face: string | null, host?: string) => { const j = room.join('snow', name, hat, host, face); if (!j.ok) throw new Error(j.message); return j.playerId; };
/** The library ids of the photos waiting for these players. The first one of each has been on their phone. */
const toCheck = async (...ids: string[]) => { const seen: string[] = []; for (const id of ids) { const photo = room.you(id)!.checkPhoto; if (photo) seen.push(String(await room.picture(photo.id))); } return seen; };

test('the photos to check follow the players, and nothing decided or on a screen is lost', async () => {
  // Ana is in the first 20, Ben in the next 20, and nobody is in the last 20.
  const p = pool(60, [], (i) => (i < 20 ? ['face-Ana'] : i < 40 ? ['face-Ben'] : []));
  open(p);
  const number = (id: string) => Number(id.slice(1));
  const cam = joinAs('Cam', 'green', null, room.hostToken);
  await check(cam, () => true, 2);
  const [looking] = await toCheck(cam);
  const ben = joinAs('Ben', 'blue', 'face-Ben');
  // Ben's face decides now, but Cam's photo stays in front of Cam.
  expect(await toCheck(cam)).toEqual([looking]);
  expect(look().players.map((x) => x.check)).toMatchObject([{ done: 2, total: 10 }, { done: 0, total: 10 }]);
  await check(cam, () => true, 1);
  await check(cam);
  expect([...p.said.keys()].slice(3).every((id) => number(id) >= 20 && number(id) < 40)).toBe(true);
  // Those of Ben count. The three before Ben came stay approved for another time.
  expect(look().lobby).toMatchObject({ approved: 7 });
  expect([...p.said.values()].filter((d) => d === 'approved')).toHaveLength(10);
  // Ben is Ana after all.
  expect(await room.act(ben, { type: 'person', personId: 'face-Ana' })).toBeNull();
  expect(look().lobby).toMatchObject({ approved: 3 });
  room.leave(ben);
  expect(look().lobby).toMatchObject({ approved: 10 });
});

test('with too few photos of the players, the host can let others in or play a shorter game', async () => {
  const p = pool(40, [], (i) => (i < 4 ? ['face-Ana'] : []));
  open(p);
  const ana = joinAs('Ana', 'yellow', 'face-Ana', room.hostToken), ben = joinAs('Ben', 'blue', null);
  expect(await room.act(ana, { type: 'host', action: 'other-photos' })).toBeNull();
  expect(look().lobby).toMatchObject({ canAddOthers: false });
  await check(ana); await check(ben);
  expect(look().lobby).toMatchObject({ approved: 4, canStart: true, canAddOthers: true, note: expect.stringMatching(/^Only 4 good photos with the players/) as string });
  expect(await room.act(ben, { type: 'host', action: 'other-photos' })).toMatchObject({ problem: 'not-allowed' });
  expect(await room.act(ana, { type: 'host', action: 'other-photos' })).toBeNull();
  expect(look().lobby).toMatchObject({ canAddOthers: false, everyoneReady: false });
  await check(ana); await check(ben);
  expect(look().lobby).toMatchObject({ canStart: true, note: null });
  expect(await start(ana)).toBeNull();
  expect(look().maxPhotos).toBe(15);
});

test('with no photo of the players at all, the only way on is letting others in', async () => {
  open(pool(40));
  const ana = joinAs('Ana', 'yellow', 'face-Ana', room.hostToken);
  joinAs('Ben', 'blue', null);
  expect(look().lobby).toMatchObject({ approved: 0, canStart: false, canAddOthers: true });
  await room.act(ana, { type: 'host', action: 'other-photos' });
  expect(room.you(ana)!.checkPhoto).not.toBeNull();
});

test('on one screen: one pile of photos for everyone, turns by name, and nobody is skipped when the screen comes back', async () => {
  const p = pool(40);
  room = new Room({ library: p.library, judge, target: 1000, code: 'SNOW', oneScreen: true, onChange: () => {} });
  expect(room.claim('wrong')).toBe(false);
  expect(room.claim(room.hostToken)).toBe(true);
  expect(room.join('SNOW', 'Zed', 'white')).toMatchObject({ ok: false, problem: 'not-allowed' });
  const add = (name: string, hat: 'yellow' | 'blue' | 'green', personId: string | null = null) => room.fromScreen({ type: 'join', code: '', name, hat, personId });
  expect(await add('Ana', 'yellow', 'face-Ana')).toBeNull();
  expect(await add('Ana', 'blue')).toMatchObject({ problem: 'name-taken' });
  expect(await add('Ben', 'blue', 'face-Ana')).toMatchObject({ problem: 'person-taken' });
  await room.fromScreen({ type: 'leave', as: look().players[0]!.id });
  await add('Ana', 'yellow'); await add('Ben', 'blue');
  expect(look().players.map((x) => [x.name, x.isHost])).toEqual([['Ana', true], ['Ben', false]]);

  expect(await room.fromScreen({ type: 'host', action: 'start' })).toMatchObject({ problem: 'too-few-photos' });
  let checked = 0;
  for (let photo; (photo = room.screen().checkPhoto); checked++) { await room.picture(photo.id); await room.fromScreen({ type: 'check', photoId: photo.id, keep: true }); }
  // Ten, and then only what is still missing.
  expect(checked).toBe(RULES.maxPhotos);
  expect(await room.fromScreen({ type: 'host', action: 'start' })).toBeNull();
  await vi.advanceTimersByTimeAsync(RULES.revealSeconds * 1000 + RULES.shrinkMs + 10);

  const first = look().turn!.playerId, second = look().order.find((id) => id !== first)!;
  const guess = { place: 'Italy', city: '', year: null, month: null };
  expect(await room.fromScreen({ type: 'guess', guess, as: second })).toMatchObject({ problem: 'not-your-turn' });
  room.screenGone();
  await vi.advanceTimersByTimeAsync(RULES.dropGraceMs + 60_000);
  expect(look().turn).toBeNull();
  room.claim(room.hostToken);
  // The screen took the turn away with it, so the same player is up again, with a whole turn.
  expect(look()).toMatchObject({ turn: { playerId: first, status: 'typing' }, lap: 1 });
  await vi.advanceTimersByTimeAsync(RULES.turnSeconds * 1000 - 1);
  expect(look().turn).toMatchObject({ playerId: first, status: 'typing' });
  await vi.advanceTimersByTimeAsync(1 + RULES.turnGraceMs + RULES.resultMs);
  expect(look()).toMatchObject({ turn: { playerId: second }, lap: 1 });
  expect(look().players.map((x) => [x.connected, x.isHost])).toEqual([[true, true], [true, false]]);
  expect(await room.fromScreen({ type: 'guess', guess, as: second })).toBeNull();
  expect(look().players.find((x) => x.id === second)!.score).toBeGreaterThan(0);
  expect(sent(look(), room.screen())).not.toMatch(/p\d+"|Rome|\b2019\b/);
});

test('Memory Lane opens when the game is over, without removed photos, and gives full-size photos only then', async () => {
  const p = pool(40);
  open(p);
  const ana = join('Ana', 'yellow', room.hostToken), ben = join('Ben', 'blue');
  await check(ana.playerId); await check(ben.playerId);
  await start(ana.playerId);
  const ids: string[] = [];
  while (look().phase !== 'winner') {
    const { phase, photo, turn } = look();
    if (photo && !ids.includes(photo.id)) ids.push(photo.id);
    // Not even once its answer is up: the file would do for that photo, but the game isn't over.
    expect(await room.fullPhoto(ids.at(-1)!)).toBeNull();
    if (phase === 'answer') await room.act(ana.playerId, { type: 'host', action: ids.length === 2 ? 'never-again' : 'next', on: { photoId: photo!.id } });
    else if (turn?.status === 'typing' && ids.length > 2) await room.act(turn.playerId, { type: 'guess', guess: { place: 'Italy', city: 'Rome', year: 2019, month: 6 } });
    else await vi.advanceTimersByTimeAsync(1000);
  }
  const { memories } = look().winner!;
  expect(memories.map((m) => m.photo.id)).toEqual(ids.filter((_, i) => i !== 1));
  expect(memories[0]!.title).toBe('Rome, Italy · June 2019');
  expect(await room.fullPhoto(ids[0]!)).toMatchObject({ data: Buffer.from('full p0'), ending: 'heic', title: 'Rome, Italy · June 2019' });
  expect(await room.fullPhoto(ids[2]!)).toMatchObject({ data: Buffer.from('p2'), type: 'image/jpeg' });
  expect(await room.fullPhoto(ids[1]!)).toBeNull();
  await room.act(ana.playerId, { type: 'host', action: 'play-again' });
  expect(await room.fullPhoto(ids[0]!)).toBeNull();
});

// ---------- A game for one ----------

const alone = (p: ReturnType<typeof pool>, solo = 5) => (room = new Room({ library: p.library, judge, target: 0, code: 'SNOW', solo, onChange: () => {} }));

test('someone alone starts at once with kept photos, and nobody else can join', async () => {
  const p = pool(20);
  for (let i = 0; i < 6; i++) p.library.decide(`p${i}`, 'approved');
  alone(p);
  expect(room.join('SNOW', 'Zed', 'white')).toMatchObject({ ok: false, problem: 'not-allowed' });
  const { playerId } = join('You', 'yellow', room.hostToken);
  await vi.advanceTimersByTimeAsync(0);
  expect(look()).toMatchObject({ phase: 'reveal', solo: true, maxPhotos: 5, target: 5000 });
  const perfect = { place: 'Italy', city: 'Rome', year: 2019, month: 6 };
  for (let n = 1; n <= 5; n++) {
    await vi.advanceTimersByTimeAsync(RULES.revealSeconds * 1000 + RULES.shrinkMs);
    expect(look()).toMatchObject({ photoNumber: n, phase: 'guessing', lap: 1 });
    if (n === 1) {
      // The second try is right after the first, with hints.
      await room.act(playerId, { type: 'guess', guess: { place: '', city: '', year: 2018, month: null } });
      await vi.advanceTimersByTimeAsync(RULES.resultMs);
      expect(look()).toMatchObject({ lap: 2, turn: { playerId } });
      expect(look().parts.find((x) => x.key === 'month')!.hint).toBeTruthy();
      await room.act(playerId, { type: 'guess', guess: { place: '', city: '', year: 2018, month: null } });
      expect(look().result).toMatchObject({ text: 'Still close, but not exact', gained: 0 });
    } else await room.act(playerId, { type: 'guess', guess: perfect });
    await vi.advanceTimersByTimeAsync(RULES.resultMs);
    expect(look().phase).toBe('answer');
    // A photo that goes takes its points along, and a spare one comes up instead.
    if (n === 2) {
      await room.act(playerId, { type: 'host', action: 'never-again' });
      expect(look()).toMatchObject({ phase: 'reveal', photoNumber: 2, players: [{ score: 50 }] });
      await vi.advanceTimersByTimeAsync(RULES.revealSeconds * 1000 + RULES.shrinkMs);
      await room.act(playerId, { type: 'guess', guess: perfect });
      await vi.advanceTimersByTimeAsync(RULES.resultMs);
    }
    await room.act(playerId, { type: 'host', action: 'next' });
  }
  expect(look()).toMatchObject({ phase: 'winner', players: [{ score: 4050 }] });
  expect(look().winner!.memories).toHaveLength(5);
});

test('alone, only the missing photos are checked, and played ones come back last', async () => {
  const p = pool(8);
  for (let i = 0; i < 3; i++) p.library.decide(`p${i}`, 'approved');
  alone(p);
  const { playerId } = join('You', 'yellow', room.hostToken);
  expect(look()).toMatchObject({ phase: 'lobby', players: [{ check: { done: 0, total: 2 } }], lobby: { canStart: false } });
  await check(playerId);
  expect(await start(playerId)).toBeNull();
  expect(look()).toMatchObject({ phase: 'reveal', maxPhotos: 5 });
  // All five were played. Three new ones are left to check, and then two old ones fill up the game.
  for (let i = 1; i < 5; i++) p.played.push(`p${i}`);
  await room.act(playerId, { type: 'host', action: 'restart' });
  expect(look()).toMatchObject({ phase: 'lobby', players: [{ check: { done: 0, total: 3 } }] });
  await check(playerId);
  expect(look().lobby).toMatchObject({ canStart: true, note: expect.stringContaining('earlier games') });
  await start(playerId);
  expect(look()).toMatchObject({ phase: 'reveal', maxPhotos: 5 });
});
