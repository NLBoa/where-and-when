/** Whole games over real sockets, with code for players. The clock runs about 100 times faster. */
import { afterEach, beforeEach, expect, test } from 'vitest';
import { RULES } from '../../shared/rules.ts';
import type { GuessInput, PartKey } from '../../shared/types.ts';
import { Album, hurry, NAMES, Night, Phone, pause, playOut, random, rightGuess } from './night.ts';

const REAL = { ...RULES };
let night: Night;
beforeEach(() => hurry());
afterEach(async () => { await night?.close(); Object.assign(RULES, REAL); });

/** A lobby with everyone in and every photo checked. */
async function lobby(players: number, album: Album, target = 3000, faces = false) {
  night = new Night(album.library);
  night.faces = faces;
  await night.open();
  await night.setUp(target);
  for (const name of NAMES.slice(0, players)) await night.add(name);
  await night.checkPhotos();
  await night.until('a lobby that can start', (g) => g.lobby!.canStart);
}
const start = () => night.host.send({ type: 'host', action: 'start' });
const again = async () => { night.host.send({ type: 'host', action: 'play-again' }); await night.until('the lobby again', (g) => g.phase === 'lobby'); };
const tossed = (album: Album) => [...album.said.values()].filter((d) => d === 'tossed').length;
/** The answer to the photo that is on now, seen on the host's phone. */
const answerOnHost = () => { const { id } = night.game.photo!; return night.host.until('the answer', () => night.host.game?.phase === 'answer' && night.host.game.photo!.id === id); };
const WRONG = { place: 'Kenya' };

test('8 players who never get it right play exactly 15 photos, two turns each, and a ninth is refused', async () => {
  await lobby(8, new Album(90));
  const ninth = new Phone(night, 'Max', 'yellow');
  await ninth.connect();
  await ninth.join();
  expect(ninth.refusals).toEqual(['game-full']);

  start();
  const photos = await playOut(night, (up) => up.guess(WRONG));
  expect(photos).toHaveLength(RULES.maxPhotos);
  expect(new Set(photos.map((p) => p.libraryId)).size).toBe(RULES.maxPhotos);
  photos.forEach((p, i) => {
    const order = [...NAMES.slice(i % 8), ...NAMES.slice(0, i % 8)];
    expect(p.turns).toEqual([...order, ...order]);
  });
  expect(night.game.winner).toMatchObject({ highlights: [] });
  expect(night.game.winner!.winnerIds).toHaveLength(8);
  expect(night.wrong).toEqual([]);
}, 60_000);

test.each([2, 5, 8])('%i players fill in one box each, in any order: it locks, and the photo ends when all four are solved', async (players) => {
  await lobby(players, new Album(90));
  start();
  const orders: PartKey[][] = [['month', 'year', 'city', 'place'], ['year', 'place', 'month', 'city'], ['city', 'month', 'place', 'year']];
  const paid = new Map<PartKey, number>();
  let photo = '', left: PartKey[] = [], n = 0;
  const photos = await playOut(night, (up) => {
    const g = up.game!, right = rightGuess(night);
    if (g.photo!.id !== photo) { photo = g.photo!.id; left = [...orders[n++ % 3]!]; }
    // What this phone shows as open is all that is left to guess. The city brings the country along.
    left = left.filter((k) => g.parts.find((p) => p.key === k)!.state !== 'solved');
    up.guess({ [left[0]!]: right[left[0]!] });
    paid.set(left[0]!, (paid.get(left[0]!) ?? 0) + 1);
  });
  expect(photos.length).toBeGreaterThanOrEqual(3);
  photos.forEach((p, i) => expect(p.turns).toHaveLength(i % 3 === 1 ? 4 : 3));
  expect(paid.size).toBe(4);
  // Every photo is worth 900 without the bonus, however it was solved.
  expect(night.game.players.reduce((sum, p) => sum + p.score, 0)).toBe(photos.length * 900);
  expect(night.wrong).toEqual([]);
}, 60_000);

test('when nobody types, every turn times out and each photo still ends after two laps', async () => {
  hurry({ turnSeconds: 0.03, turnGraceMs: 10 });
  await lobby(3, new Album(60));
  start();
  const kinds = new Set<string>();
  night.players.get('Ben')!.onState = (g) => { if (g.result) kinds.add(g.result.kind); };
  const photos = await playOut(night, () => {});
  expect(photos).toHaveLength(RULES.maxPhotos);
  expect(photos.every((p) => p.turns.length === 6)).toBe(true);
  expect([...kinds]).toEqual(['timeout']);
  expect(night.game.players.map((p) => p.score)).toEqual([0, 0, 0]);
  expect(night.wrong).toEqual([]);
}, 60_000);

test('a guess that was typed but never sent is judged when time runs out', async () => {
  hurry({ turnSeconds: 0.06, turnGraceMs: 20 });
  await lobby(2, new Album(60), 1000);
  start();
  let turn = 0;
  const photos = await playOut(night, (up) => {
    const right = rightGuess(night);
    // The year is still blank, and the last letters come just before the end.
    up.send({ type: 'typing', guess: { ...right, city: 'x', year: null } });
    if (turn++ === 0) setTimeout(() => up.send({ type: 'typing', guess: { ...right, year: null } }), 60);
  });
  expect(turn).toBeGreaterThan(1);
  expect(photos[0]!.turns.length).toBe(4);
  expect(night.game.players[0]!.score).toBeGreaterThanOrEqual(700);
  expect(night.wrong).toEqual([]);
}, 60_000);

test('two players who never get it right have two turns each, and the host can’t skip a question', async () => {
  await lobby(2, new Album(60));
  start();
  let tries = 0;
  const photos = await playOut(night, (up) => {
    if (night.host.game!.phase === 'guessing' && tries++ < 8) { night.host.tap('next'); night.host.tap('never-again'); }
    up.guess(WRONG);
  });
  expect(photos).toHaveLength(RULES.maxPhotos);
  photos.forEach((p, i) => expect(p.turns).toEqual(i % 2 ? ['Ben', 'Ana', 'Ben', 'Ana'] : ['Ana', 'Ben', 'Ana', 'Ben']));
  expect(night.host.refusals).toEqual(Array(16).fill('not-allowed'));
  expect(night.wrong).toEqual([]);
}, 60_000);

test('a photo the host never wants again is gone for good, and others take its place', async () => {
  const album = new Album(80);
  await lobby(4, album);
  start();
  const removed: string[] = [];
  const remove = () => { removed.push(night.libraryId(night.game.photo!.id)!); night.host.tap('never-again'); };
  const photos = await playOut(night, (up) => up.guess(WRONG), (n) => {
    if (n <= 5) void answerOnHost().then(remove);
  });
  expect(removed).toHaveLength(5);
  expect(photos).toHaveLength(RULES.maxPhotos + 5);
  for (const id of removed) expect(album.said.get(id)).toBe('tossed');
  for (let n = 0; n < 2; n++) {
    await again();
    await night.checkPhotos();
    await night.until('a lobby that can start', (g) => g.lobby!.canStart);
    start();
    const more = await playOut(night, (up) => up.guess(WRONG));
    expect(more).toHaveLength(RULES.maxPhotos);
    expect(more.filter((p) => removed.includes(p.libraryId))).toEqual([]);
  }
  expect(night.wrong).toEqual([]);
}, 60_000);

test('removing every photo ends the game with a winner screen', async () => {
  hurry({ answerSeconds: 1 });
  const album = new Album(8);
  await lobby(2, album);
  start();
  const photos = await playOut(night, (up) => up.guess(WRONG), () => {
    void answerOnHost().then(() => night.host.tap('never-again'));
  });
  expect(photos).toHaveLength(8);
  expect([...album.said.values()]).toEqual(Array(8).fill('tossed'));
  await again();
  expect(night.game.lobby).toMatchObject({ approved: 0, canStart: false });
  expect(night.game.lobby!.note).toMatch(/no good photos/);
  expect(night.wrong).toEqual([]);
}, 60_000);

test('a tap on NEXT or NEVER SHOW AGAIN only works on the answer, and a second one never hits the next photo', async () => {
  hurry({ revealSeconds: 0.5, answerSeconds: 5 });
  const album = new Album(60);
  await lobby(2, album);
  const { host } = night;
  const solve = async () => {
    await night.until('a turn', (g) => g.turn?.status === 'typing');
    night.byId(night.game.turn!.playerId)!.guess(rightGuess(night));
    await host.until('the answer', () => host.game?.phase === 'answer');
  };
  start();
  await host.until('photo 1', () => host.game?.phase === 'reveal');
  host.tap('next'); host.tap('never-again');
  await pause(50);
  expect(night.game).toMatchObject({ phase: 'reveal', photoNumber: 1 });
  expect(host.refusals).toEqual(['not-allowed', 'not-allowed']);
  expect(tossed(album)).toBe(0);

  await solve();
  host.tap('next'); host.tap('next');
  await host.until('photo 2', () => host.game?.photoNumber === 2);
  await pause(50);
  expect(night.game).toMatchObject({ phase: 'reveal', photoNumber: 2 });

  const second = night.libraryId(night.game.photo!.id)!, old = night.game.photo!.id;
  await solve();
  host.tap('never-again'); host.tap('never-again');
  await host.until('another photo', () => host.game?.photo?.id !== old);
  await pause(50);
  expect(tossed(album)).toBe(1);
  expect(album.said.get(second)).toBe('tossed');

  // Tapped on a photo that made way just before: that one is tossed, and the new one plays on.
  const third = night.libraryId(night.game.photo!.id)!, seen = { photoId: night.game.photo!.id };
  await solve();
  host.tap('next');
  await host.until('the photo after', () => host.game?.photo?.id !== seen.photoId);
  const now = night.game.photo!.id;
  host.send({ type: 'host', action: 'never-again', on: seen });
  await pause(50);
  expect(album.said.get(third)).toBe('tossed');
  expect(night.game).toMatchObject({ phase: 'reveal', photo: { id: now } });
  expect(night.wrong).toEqual([]);
}, 60_000);

test('long games in a row show every approved photo before any comes back', async () => {
  const album = new Album(80);
  await lobby(5, album);
  const shown: string[] = [];
  for (let n = 0; n < 3; n++) {
    if (n) { await again(); await night.checkPhotos(); await night.until('a lobby that can start', (g) => g.lobby!.canStart); }
    start();
    shown.push(...(await playOut(night, (up) => up.guess(WRONG))).map((p) => p.libraryId));
  }
  expect(shown).toHaveLength(45);
  expect(new Set(shown).size).toBe(45);
  expect(night.wrong).toEqual([]);
}, 90_000);

/** EVENINGS=200 plays more of them. */
const EVENINGS = Number(process.env.EVENINGS) || 8;
test.each(Array.from({ length: EVENINGS }, (_, i) => i + 1))('evening %i: random guesses, unsent ones, drops and host taps', async (seed) => {
  hurry({ turnSeconds: 0.06 });
  const luck = random(seed), chance = (p: number) => luck() < p, players = 2 + (seed % 7);
  await lobby(players, new Album(200), RULES.targets[seed % 3]!);
  start();
  let busy = 0;
  const away = async (p: Phone) => {
    busy++;
    p.drop();
    await pause(luck() * 120);
    if (night.game.phase !== 'winner' || !p.on) { if (chance(0.5)) await p.comeBack(); else { await p.connect(); await p.join(); } }
    busy--;
  };
  const play = (up: Phone) => {
    const right = rightGuess(night), r = luck();
    const someone = [...night.players.values()][Math.floor(luck() * players)]!;
    if (chance(0.08) && someone.on) void away(someone);
    if (night.host.on && night.host.game?.photo && chance(0.04)) night.host.tap(chance(0.5) ? 'next' : 'never-again');
    if (!up.on || r < 0.06) return; // Lets the time run out.
    const guess: Partial<GuessInput> = r < 0.2 ? WRONG : chance(0.5) ? { place: right.place } : {};
    if (chance(0.5)) guess.city = chance(0.4) ? right.city : 'Tivoli';
    if (chance(0.5)) guess.year = right.year! + Math.floor(luck() * 3) - 1;
    if (chance(0.5)) guess.month = ((right.month! + 10 + Math.floor(luck() * 3)) % 12) + 1;
    if (chance(0.3)) up.send({ type: 'typing', guess: { place: '', city: '', year: null, month: null, ...guess } });
    if (chance(0.1)) return void up.send({ type: 'typing', guess: { place: '', city: '', year: null, month: null, ...guess } }); // Never sent.
    up.guess(guess);
    if (chance(0.1)) up.guess(guess);
  };
  const photos = await playOut(night, play);
  expect(photos.length).toBeGreaterThan(0);
  while (busy) await pause(5);
  expect(night.game.players).toHaveLength(players);
  expect(night.game.players.filter((p) => !p.connected)).toEqual([]);
  expect(night.wrong).toEqual([]);
  await again();
  expect(night.game.players.map((p) => p.score)).toEqual(Array(players).fill(0));
}, 60_000);

test('two parts taken in one guess count as one steal, and the host can set up a new game over this one', async () => {
  await lobby(2, new Album(40), 1000);
  start();
  let turn = 0;
  await playOut(night, (up) => {
    const right = rightGuess(night), near = right.month === 12 ? 11 : right.month! + 1;
    up.guess(turn++ === 0 ? { place: right.place, year: right.year! + 1, month: near } : right);
  });
  expect(night.game.winner!.highlights[0]).toEqual({ title: 'Biggest steal', text: 'Ben took 150 from Ana' });
  await again();
  const { hostToken, base } = night;
  const ask = (token?: string) => fetch(`http://${base}/api/games`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ target: 1000, hostToken: token }) });
  expect((await ask()).status).toBe(409);
  expect((await ask(hostToken)).status).toBe(200);
  await night.until('an empty lobby', (g) => g.phase === 'lobby' && !g.players.length);
  expect(night.wrong).toEqual([]);
}, 60_000);

test('a player who took over may set up a new game, and when everyone leaves the TV shows an empty lobby', async () => {
  hurry({ hostGraceMs: 60, emptyLobbyMs: 200 });
  await lobby(3, new Album(80));
  start();
  await night.until('a turn', (g) => g.phase === 'guessing' && !!g.turn);
  const ben = night.players.get('Ben')!, { code } = night.game;
  const ask = (playerToken: string) => fetch(`http://${night.base}/api/games`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ target: 1000, playerToken }) });
  expect((await ask(ben.token)).status).toBe(409);
  night.host.drop();
  await night.until('Ben as host', (g) => g.players.find((p) => p.isHost)?.name === 'Ben');
  night.players.get('Cam')!.drop(); ben.drop();
  await night.until('an empty lobby', (g) => g.phase === 'lobby' && !g.players.length, 10_000);
  expect(night.game).toMatchObject({ code });
  await night.add('Dee');
  await night.until('Dee as host', (g) => g.players.length === 1 && g.players[0]!.name === 'Dee' && g.players[0]!.isHost);
  expect((await ask(night.players.get('Dee')!.token)).status).toBe(200);
}, 30_000);

test.each([2, 5])('with %i players, whoever is in the photo guesses last in both laps, and only the TV is told', async (players) => {
  const album = new Album(90);
  await lobby(players, album, 3000, true);
  start();
  const photos = await playOut(night, (up) => up.guess(WRONG));
  expect(photos).toHaveLength(RULES.maxPhotos);
  for (const p of photos) {
    const inIt = (name: string) => album.photos.find((x) => x.id === p.libraryId)!.people.includes(`lib-person-${name}`);
    const lap = p.turns.slice(0, players);
    expect(p.turns).toEqual([...lap, ...lap]);
    expect([...lap].sort()).toEqual(NAMES.slice(0, players).sort());
    expect(lap.map(inIt)).toEqual(lap.map(inIt).sort());
  }
  // Everyone gets to start.
  expect(new Set(photos.map((p) => p.turns[0])).size).toBe(players);
  expect(night.wrong).toEqual([]);
}, 60_000);
