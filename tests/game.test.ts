import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Game } from '../server/game/game.ts';
import type { Judge, PlaceVerdict, PlayPhoto } from '../server/contracts.ts';
import { HAT_IDS, RULES } from '../shared/rules.ts';
import type { GuessInput } from '../shared/types.ts';

const rome = (id = 'lib-rome', people: string[] = []): PlayPhoto => ({ id, people, width: 900, height: 600, answer: { country: 'Italy', countryCode: 'IT', state: 'Lazio', city: 'Rome', lat: 41.9, lon: 12.5, year: 2019, month: 6 } });
const many = (n: number) => Array.from({ length: n }, (_, i) => rome(`lib-${i}`));
const g = (place = '', city = '', year: number | null = null, month: number | null = null): GuessInput => ({ place, city, year, month });
const perfect = g('Italy', 'Rome', 2019, 6);
const judge = (over: Partial<Judge> = {}): Judge => ({
  model: null, close: async () => {},
  judge: async ({ place, city }, a): Promise<PlaceVerdict> => place.includes(' or ')
    ? { kind: 'pick-one-country', message: 'Pick one country.' }
    : { kind: 'judged', by: 'plain', place: place === a.country ? 'exact' : 'wrong', city: !city ? null : city === a.city ? 'exact' : city === 'Tivoli' ? 'close' : 'wrong' },
  ...over,
});

let game: Game;
const S = 1000, afterReveal = RULES.revealSeconds * S + RULES.shrinkMs;
/** One whole turn in which nobody types. */
const TIMEOUT = RULES.turnSeconds * S + RULES.turnGraceMs + RULES.resultMs;
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const player = (name: string) => game.view().players.find((p) => p.name === name)!;
const id = (name: string) => player(name).id;
const up = () => { const v = game.view(); return v.players.find((p) => p.id === v.turn?.playerId)?.name ?? null; };
const say = (name: string, guess: GuessInput) => game.guess(id(name), guess);
/** Guess, then let everyone see the result. */
const play = async (name: string, guess: GuessInput) => {
  expect(await say(name, guess)).toBeNull();
  await wait(game.view().result!.kind === 'steal' ? RULES.stealResultMs : RULES.resultMs);
};
/** From the reveal to the answer, by a perfect first guess. */
const solve = async () => { await wait(afterReveal); await play(up()!, perfect); expect(game.view().phase).toBe('answer'); };
function setup(names: string[], photos = [rome()], over: Partial<Judge> = {}, target = 2000) {
  game = new Game({ judge: judge(over), target, onChange: () => {
    // While nothing is solved or shown, no screen may hold the answer or the library id.
    const v = game.view();
    if (v.phase === 'reveal' || (v.phase === 'guessing' && v.parts.every((p) => p.state === 'open')))
      // The decade in a hint ends in 2019, and a random id can have 2019 in it too.
      expect(JSON.stringify([v.parts, v.photo, v.answer, v.result]).replaceAll('"2010-2019"', '').replace(/[\da-f]{8}(-[\da-f]{4,12}){4}/g, 'an id')).not.toMatch(/Rome|2019|June|lib-/);
  } });
  names.forEach((n, i) => expect(game.join(n, HAT_IDS[i]!, i === 0).ok).toBe(true));
  expect(game.start(photos)).toBeNull();
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { game.close(); vi.useRealTimers(); });

test('the spec demo: Ana gets the country and a close city, Cam steals it, the answer follows', async () => {
  setup(['Ana', 'Ben', 'Cam', 'Dee']);
  expect(game.view().phase).toBe('reveal');
  await wait(afterReveal);
  expect(up()).toBe('Ana');
  await play('Ana', g('Italy', 'Tivoli'));
  await play('Ben', g('', 'Florence'));
  await play('Cam', g('', 'Rome'));
  expect(game.view().result).toMatchObject({ kind: 'steal', gained: 400 });
  expect(player('Ana')).toMatchObject({ score: 100, delta: { gained: 200, lost: 100, stole: 0 } });
  expect(player('Cam')).toMatchObject({ score: 400, delta: { gained: 400, stole: 100 }, lastGuess: 'Italy, Rome' });
  await play('Dee', g('', '', 2019, 6));
  const v = game.view();
  expect(v.phase).toBe('answer');
  expect(v.answer).toMatchObject({ title: 'Rome, Italy · June 2019', solvedInLap: 1 });
  expect(player('Dee').score).toBe(500);
  expect(player('Ben').score).toBe(0);
  await wait(RULES.answerSeconds * S);
  expect(game.view().winner).toMatchObject({ winnerIds: [id('Dee')], highlights: [{ text: 'Cam took 100 from Ana' }, { text: 'Dee, 500 points' }] });
});

test('the second lap starts with a hint on every box nobody solved, and solving a box clears it', async () => {
  setup(['Ana', 'Ben']);
  const hints = () => game.view().parts.map((p) => p.hint);
  await wait(afterReveal);
  await play('Ana', g('Italy', '', 2018));
  expect(hints()).toEqual([null, null, null, null]);
  await say('Ben', g('', 'Florence'));
  // Not while the last result of the first lap is still up.
  expect(game.view()).toMatchObject({ lap: 1, turn: { status: 'result' } });
  expect(hints()).toEqual([null, null, null, null]);
  await wait(RULES.resultMs);
  expect(game.view().lap).toBe(2);
  expect(hints()).toEqual([null, 'R, 4 letters', '1 year off', 'Apr to Jun']);
  await play('Ana', g('', 'Tivoli', null, 6));
  expect(hints()).toEqual([null, 'R, 4 letters', '1 year off', null]);
  await wait(TIMEOUT);
  expect(game.view().phase).toBe('answer');
  expect(hints()).toEqual([null, null, null, null]);
});

test('boxes in any order: each one locks, a near miss stays open, and the photo ends when all are solved', async () => {
  setup(['Ana', 'Ben']);
  const boxes = () => game.view().parts.map((p) => `${p.state} ${p.value ?? '?'}`);
  await wait(afterReveal);
  expect(game.view().turn!.seconds).toBe(30);
  await play('Ana', g('Spain', '', 2018, 6));
  expect(boxes()).toEqual(['open ?', 'open ?', 'close 2018', 'solved June']);
  expect(await say('Ben', g('', '', null, 6))).toMatchObject({ problem: 'empty-guess' });
  await play('Ben', g('Spain', 'Rome', 2019));
  expect(boxes()).toEqual(['solved Italy', 'solved Rome', 'solved 2019', 'solved June']);
  expect(game.view()).toMatchObject({ phase: 'answer', answer: { solvedInLap: 1 }, parts: [{ by: null }, { by: id('Ben') }, { by: id('Ben') }, { by: id('Ana') }] });
  expect([player('Ana').score, player('Ben').score]).toEqual([300, 550]);
});

test('time runs out after the hidden grace, and two laps end the photo with the answer', async () => {
  setup(['Ana', 'Ben']);
  await wait(afterReveal + RULES.turnSeconds * S + RULES.turnGraceMs - 1);
  expect(game.view().turn?.status).toBe('typing');
  await wait(1);
  expect(game.view().result?.kind).toBe('timeout');
  await wait(RULES.resultMs);
  await play('Ben', g('Spain'));
  await play('Ana', g('Spain'));
  expect(game.view().lap).toBe(2);
  await play('Ben', g('Spain', '', 2019, 6));
  const v = game.view();
  expect(v.phase).toBe('answer');
  expect(v.answer?.solvedInLap).toBeNull();
  expect(v.parts.map((p) => [p.state, p.value])).toEqual([['open', 'Italy'], ['open', 'Rome'], ['solved', '2019'], ['solved', 'June']]);
});

test('a dropped player gets a few seconds, then is skipped until they rejoin with their score', async () => {
  setup(['Ana', 'Ben', 'Cam']);
  await wait(afterReveal);
  await play('Ana', g('Italy'));
  game.setConnected(id('Ben'), false);
  await wait(RULES.dropGraceMs - 1);
  game.setConnected(id('Ben'), true);
  await wait(1000);
  expect(up()).toBe('Ben');
  game.setConnected(id('Ben'), false);
  await wait(RULES.dropGraceMs);
  expect(up()).toBe('Cam');
  game.setConnected(id('Ana'), false);
  expect(game.you(id('Cam'))?.turnsUntilUp).toBe(0);
  expect(game.join('ana', 'blue')).toMatchObject({ ok: true, rejoined: true });
  expect(player('Ana')).toMatchObject({ score: 100, isHost: true, hat: 'yellow' });
  expect(game.you(id('Ana'))?.turnsUntilUp).toBe(1);
  await play('Cam', g('', 'Oslo'));
  await play('Ana', g('', 'Oslo'));
  expect(up()).toBe('Cam');
});

test('the game holds still while everyone is gone and carries on when one comes back', async () => {
  setup(['Ana', 'Ben']);
  await wait(afterReveal);
  game.setConnected(id('Ana'), false);
  game.setConnected(id('Ben'), false);
  await wait(60 * S);
  expect(game.view()).toMatchObject({ phase: 'guessing', turn: null });
  game.setConnected(id('Ben'), true);
  expect(up()).toBe('Ben');
});

test('someone new who joins while everyone is gone doesn’t end the photo for the others', async () => {
  const gone = async () => {
    setup(['Ana', 'Ben'], many(20));
    await wait(afterReveal);
    game.setConnected(id('Ana'), false);
    game.setConnected(id('Ben'), false);
    await wait(60 * S);
    game.join('Cam', 'green');
    expect(game.view()).toMatchObject({ phase: 'guessing', turn: null });
  };
  await gone();
  await wait(RULES.turnSeconds * S - 1);
  game.setConnected(id('Ben'), true);
  expect(up()).toBe('Ben');
  game.close();

  // Nobody comes back, so Cam gets to play the next photo.
  await gone();
  await wait(RULES.turnSeconds * S);
  expect(game.view().phase).toBe('answer');
  await wait(RULES.answerSeconds * S + afterReveal);
  expect(up()).toBe('Cam');
  game.close();

  // Cam leaves again too, so the photo waits as before.
  await gone();
  game.setConnected(id('Cam'), false);
  await wait(60 * S);
  expect(game.view()).toMatchObject({ phase: 'guessing', turn: null });
  game.setConnected(id('Ana'), true);
  expect(up()).toBe('Ana');
});

test('two countries in one guess: the player keeps the turn and gets time to fix it', async () => {
  setup(['Ana', 'Ben']);
  await wait(afterReveal + RULES.turnSeconds * S - 1000);
  expect(await say('Ana', g('Italy or Spain'))).toMatchObject({ problem: 'pick-one-country' });
  expect(up()).toBe('Ana');
  expect(game.view().turn!.endsAt - Date.now()).toBe(5000);
  await play('Ana', perfect);
  expect(player('Ana').score).toBe(1000);
});

test('only the player who is up can guess, once, and not with nothing new', async () => {
  setup(['Ana', 'Ben']);
  expect(await say('Ana', perfect)).toMatchObject({ problem: 'not-your-turn' });
  await wait(afterReveal);
  expect(await say('Ben', perfect)).toMatchObject({ problem: 'not-your-turn' });
  expect(await say('Ana', g('  '))).toMatchObject({ problem: 'empty-guess' });
  const first = say('Ana', g('Italy'));
  expect(await say('Ana', perfect)).toMatchObject({ problem: 'not-your-turn' });
  await first;
  await wait(RULES.resultMs);
  expect(await say('Ben', g('Italy'))).toMatchObject({ problem: 'empty-guess' });
});

test('a judge that hangs falls back to exact names', async () => {
  setup(['Ana', 'Ben'], [rome()], { judge: () => new Promise(() => {}) });
  await wait(afterReveal);
  const sent = say('Ana', g('ITALY', 'Róme'));
  await wait(RULES.judgeTimeoutMs + 500);
  await sent;
  expect(player('Ana').score).toBe(400);
});

test('nobody can skip a question, not even while it is judged, and the next photo starts with the next player', async () => {
  setup(['Ana', 'Ben'], many(2), { judge: () => new Promise((done) => setTimeout(done, 1000, { kind: 'judged', by: 'ai', place: 'exact', city: 'exact' })) });
  const refused = () => { expect(game.next()).toMatchObject({ problem: 'not-allowed' }); expect(game.neverAgain()).toBeNull(); };
  refused();
  await wait(afterReveal);
  refused();
  const sent = say('Ana', perfect);
  await wait(10);
  refused();
  await wait(1000);
  await sent;
  expect(player('Ana').score).toBe(1000);
  refused();
  await wait(RULES.resultMs);
  expect(game.view().phase).toBe('answer');
  expect(game.next()).toBeNull();
  expect(game.view()).toMatchObject({ phase: 'reveal', photoNumber: 2, firstPlayerId: id('Ben') });
});

test('never again on the answer takes the photo off at once, and a spare stands in', async () => {
  setup(['Ana', 'Ben'], many(2));
  await solve();
  const viewId = game.view().photo!.id;
  expect(game.libraryId(viewId)).toBe('lib-0');
  expect(game.neverAgain()).toBe('lib-0');
  expect(game.libraryId(viewId)).toBeNull();
  expect(game.view()).toMatchObject({ phase: 'reveal', photoNumber: 1 });
  await solve();
  expect(game.neverAgain()).toBe('lib-1');
  expect(game.view().phase).toBe('winner');
});

test('reaching the target still finishes the photo; without that, 15 photos is the end', async () => {
  setup(['Ana', 'Ben'], many(20), {}, 600);
  await wait(afterReveal);
  await play('Ana', g('Italy', 'Rome', 2019));
  expect(game.view().phase).toBe('guessing');
  await play('Ben', g('', '', null, 6));
  expect(game.view().phase).toBe('answer');
  game.next();
  expect(game.view().phase).toBe('winner');
  expect(game.playAgain()).toBeNull();
  expect(game.view()).toMatchObject({ phase: 'lobby', players: [{ name: 'Ana', score: 0 }, { name: 'Ben', score: 0 }] });
  game.start(many(20));
  for (let i = 1; i <= 15; i++) { expect(game.view().photoNumber).toBe(i); await wait(afterReveal + 4 * TIMEOUT); expect(game.view().phase).toBe('answer'); game.next(); }
  expect(game.view().phase).toBe('winner');
});

test('joining: taken names and hats, a full game, and too few players', () => {
  game = new Game({ judge: judge(), target: 1000, onChange: () => {} });
  game.join('Ana', 'yellow', true);
  expect(game.start([rome()])).toMatchObject({ problem: 'not-allowed' });
  expect(game.join(' ANA ', 'blue')).toMatchObject({ problem: 'name-taken' });
  expect(game.join('Ben', 'yellow')).toMatchObject({ problem: 'hat-taken' });
  expect(game.join(' ', 'blue')).toMatchObject({ problem: 'bad-name' });
  HAT_IDS.slice(1).forEach((h, i) => expect(game.join(`P${i}`, h).ok).toBe(true));
  expect(game.join('Ninth', 'blue')).toMatchObject({ problem: 'game-full' });
  expect(game.start([])).toMatchObject({ problem: 'too-few-photos' });
});

test('the host’s buttons go to another player when the host is away, and back when they return', async () => {
  setup(['Ana', 'Ben', 'Cam'], many(3));
  const ana = id('Ana'), host = () => game.view().players.filter((p) => p.isHost).map((p) => p.name).join();
  game.setConnected(ana, false);
  await wait(RULES.hostGraceMs - 1);
  expect(host()).toBe('Ana');
  await wait(1);
  expect(host()).toBe('Ben');
  // The one standing in can drop off too.
  game.setConnected(id('Ben'), false);
  await wait(RULES.hostGraceMs);
  expect(host()).toBe('Cam');
  game.setConnected(id('Ben'), true);
  expect(host()).toBe('Cam');
  game.setConnected(ana, true);
  expect(host()).toBe('Ana');
  await wait(RULES.hostGraceMs * 2);
  expect(host()).toBe('Ana');
  // With nobody left, the first one back takes over.
  for (const n of ['Ana', 'Ben', 'Cam']) game.setConnected(id(n), false);
  await wait(RULES.hostGraceMs);
  game.setConnected(id('Cam'), true);
  expect(host()).toBe('Cam');
});

test('a restart while a guess is being judged gives a clean lobby', async () => {
  setup(['Ana', 'Ben'], many(3), { judge: () => new Promise((done) => setTimeout(done, 1000, { kind: 'judged', by: 'plain', place: 'exact', city: 'exact' })) });
  await wait(afterReveal);
  const sent = say('Ana', perfect);
  game.restart();
  await wait(60_000);
  expect(await sent).toBeNull();
  expect(game.view()).toMatchObject({ phase: 'lobby', photo: null, turn: null, players: [{ score: 0, isHost: true }, { score: 0 }] });
  expect(game.start(many(3))).toBeNull();
  await wait(afterReveal);
  expect(up()).toBe('Ana');
});

// ---------- Time runs out without SEND GUESS ----------

const TURN = RULES.turnSeconds * S + RULES.turnGraceMs;

test('what is in the boxes when time runs out is the guess, with the year blank or wrong', async () => {
  setup(['Ana', 'Ben']);
  await wait(afterReveal);
  game.typing(id('Ana'), g('Ita'));
  await wait(TURN - 1);
  game.typing(id('Ana'), g('Italy', 'Rome'));
  await wait(1);
  expect(game.view()).toMatchObject({ turn: { status: 'result' }, result: { kind: 'correct', gained: 400 } });
  expect(player('Ana')).toMatchObject({ score: 400, lastGuess: 'Italy, Rome' });
  await wait(RULES.resultMs);
  expect(up()).toBe('Ben');
  game.typing(id('Ben'), g('', '', 1999, 6));
  await wait(TURN);
  expect(player('Ben').score).toBe(300);
  expect(game.view().parts.map((p) => p.state)).toEqual(['solved', 'solved', 'open', 'solved']);
});

test('an unsent guess can steal and can end the photo', async () => {
  setup(['Ana', 'Ben']);
  await wait(afterReveal);
  await play('Ana', g('Italy', 'Tivoli', 2019, 6));
  game.typing(id('Ben'), g('', 'Rome'));
  await wait(TURN);
  expect(game.view().result).toMatchObject({ kind: 'steal', gained: 400 });
  await wait(RULES.stealResultMs);
  expect(game.view().phase).toBe('answer');
});

test('a page that was reloaded gets its boxes back, and the next turn starts empty', async () => {
  setup(['Ana', 'Ben']);
  await wait(afterReveal);
  game.typing(id('Ana'), g('Ita', 'Rom', 2019));
  expect(game.view().turn?.boxes).toEqual({ place: 'Ita', city: 'Rom', year: 2019, month: null });
  await play('Ana', g('Spain'));
  expect(up()).toBe('Ben');
  expect(game.view().turn?.boxes).toEqual({ place: '', city: '', year: null, month: null });
});

test('boxes that are empty, emptied again or already solved are a pass', async () => {
  setup(['Ana', 'Ben']);
  await wait(afterReveal);
  game.typing(id('Ana'), g('Italy'));
  game.typing(id('Ana'), g('  '));
  await wait(TURN);
  expect(game.view().result?.kind).toBe('timeout');
  await wait(RULES.resultMs);
  await play('Ben', g('Italy'));
  game.typing(id('Ana'), g('Italy'));
  await wait(TURN);
  expect(game.view().result?.kind).toBe('timeout');
  await wait(RULES.resultMs);
  // Ana's words are not Ben's.
  await wait(TURN);
  expect(game.view().result).toMatchObject({ kind: 'timeout', playerId: id('Ben') });
  expect(player('Ben').score).toBe(100);
});

test('two countries still in the box at the end are wrong, and the turn passes', async () => {
  setup(['Ana', 'Ben']);
  await wait(afterReveal);
  expect(await say('Ana', g('Italy or Spain'))).toMatchObject({ problem: 'pick-one-country' });
  await wait(TURN);
  expect(game.view().result).toMatchObject({ kind: 'wrong', gained: 0 });
  await wait(RULES.resultMs);
  expect(up()).toBe('Ben');
});

test('a right city still counts when time runs out with two countries in the box', async () => {
  setup(['Ana', 'Ben']);
  await wait(afterReveal);
  game.typing(id('Ana'), g('Italy or Spain', 'Rome', 2019));
  await wait(TURN);
  expect(game.view().result).toMatchObject({ kind: 'correct', gained: 500 });
  // The city gives the country away, but nobody is paid for a wrong one.
  expect(game.view().parts[0]).toMatchObject({ state: 'solved', value: 'Italy', by: null });
});

test('what a player had typed counts when they drop off and don’t come back', async () => {
  setup(['Ana', 'Ben']);
  await wait(afterReveal);
  game.typing(id('Ana'), g('Italy', 'Rome'));
  game.setConnected(id('Ana'), false);
  await wait(RULES.dropGraceMs);
  expect(player('Ana').score).toBe(400);
  await wait(RULES.resultMs);
  expect(up()).toBe('Ben');
});

// ---------- Two laps at most ----------

/** Who had a turn on this photo, until the answer. `each` plays the turn. */
async function turns(each: (name: string, turn: number) => Promise<unknown> | void) {
  const had: string[] = [];
  await wait(afterReveal);
  while (game.view().phase === 'guessing') {
    const name = up()!;
    had.push(name);
    if (had.length > 40) throw new Error('This photo never ends.');
    await each(name, had.length);
    // Until the result has been seen and someone else is up.
    while (game.view().phase === 'guessing' && game.view().turn?.status !== 'typing') await wait(100);
  }
  expect(game.view().phase).toBe('answer');
  return had;
}
const timeOut = () => wait(TURN);

test('two players: two turns each and then the answer, however the turns end', async () => {
  const ways: Record<string, (name: string, turn: number) => Promise<unknown> | void> = {
    wrong: (n) => say(n, g('Spain')),
    'a pass': timeOut,
    unsent: (n) => { game.typing(id(n), g('Spain')); return timeOut(); },
    'near misses': (n) => say(n, g('Italy', 'Tivoli', 2018, 5)),
    'a steal in lap 1': (n, t) => say(n, t === 1 ? g('Italy', 'Tivoli') : t === 2 ? g('', 'Rome') : g('', '', 1990)),
    'a steal in the last turn': (n, t) => say(n, t < 4 ? g('Italy', 'Tivoli') : g('', 'Rome')),
    'two countries first': async (n) => { await say(n, g('Italy or Spain')); await say(n, g('Italy or Spain')); await say(n, g('Spain')); },
  };
  for (const [way, each] of Object.entries(ways)) {
    setup(['Ana', 'Ben'], many(2));
    expect(await turns(each), way).toEqual(['Ana', 'Ben', 'Ana', 'Ben']);
    expect(game.view().answer?.solvedInLap).toBeNull();
    game.close();
  }
});

test('dropping off and coming back never gives anyone a third turn', async () => {
  setup(['Ana', 'Ben'], many(2));
  const had = await turns(async (n, t) => {
    // Ana is away for Ben's turn, and Ben blinks in the middle of theirs.
    if (n === 'Ana') { await say(n, g('Spain')); game.setConnected(id('Ana'), false); return; }
    game.setConnected(id('Ben'), false); await wait(1000); game.join('Ben', 'blue');
    game.join('Ana', 'yellow');
    await say(n, g('Spain', '', t));
  });
  expect(had).toEqual(['Ana', 'Ben', 'Ana', 'Ben']);
});

test('everyone gone again and again still ends the photo', async () => {
  setup(['Ana', 'Ben'], many(2));
  await wait(afterReveal);
  let turnsHad = 0;
  while (game.view().phase === 'guessing') {
    if (++turnsHad > 4) throw new Error('This photo never ends.');
    for (const n of ['Ana', 'Ben']) game.setConnected(id(n), false);
    await wait(RULES.dropGraceMs + 1000);
    for (const n of ['Ana', 'Ben']) game.setConnected(id(n), true);
  }
  expect(game.view().phase).toBe('answer');
});

/** Who is up at each turn until the answer, when nobody types. */
async function turnsOnPhoto() {
  await wait(afterReveal);
  const names: string[] = [];
  while (game.view().phase === 'guessing') { names.push(up()!); await wait(TIMEOUT); }
  return names;
}
const ANA = { id: 'person-ana', name: 'Ana' }, BEN = { id: 'person-ben', name: 'Ben' };

test('whoever is in the photo guesses last in both laps, and starts the next one they aren’t in', async () => {
  setup(['Ana', 'Ben', 'Cam'], [rome('lib-0'), rome('lib-1', [ANA.id, 'someone else']), rome('lib-2'), rome('lib-3', [ANA.id, BEN.id])]);
  game.setPerson(id('Ana'), ANA); game.setPerson(id('Ben'), BEN);
  await solve(); game.next(); // Ana started, so Ben is next.
  expect(game.view()).toMatchObject({ order: [id('Ben'), id('Cam'), id('Ana')], inPhoto: [id('Ana')], firstPlayerId: id('Ben') });
  expect(JSON.stringify(game.view())).not.toContain('person-');
  expect(await turnsOnPhoto()).toEqual(['Ben', 'Cam', 'Ana', 'Ben', 'Cam', 'Ana']);
  game.next();
  expect(await turnsOnPhoto()).toEqual(['Cam', 'Ana', 'Ben', 'Cam', 'Ana', 'Ben']);
  game.next();
  expect(await turnsOnPhoto()).toEqual(['Cam', 'Ana', 'Ben', 'Cam', 'Ana', 'Ben']);
});

test('two players: the one in the photo goes second, and with both in it they go as usual', async () => {
  setup(['Ana', 'Ben'], [rome('lib-0', [BEN.id]), rome('lib-1', [BEN.id]), rome('lib-2', [ANA.id, BEN.id]), rome('lib-3', [ANA.id])]);
  expect(game.setPerson(id('Ana'), ANA)).toBeNull();
  // Said after the first photo came up, so it counts from the next one.
  expect(game.setPerson(id('Ben'), BEN)).toBeNull();
  expect(game.view().inPhoto).toEqual([]);
  await solve(); game.next();
  expect(await turnsOnPhoto()).toEqual(['Ana', 'Ben', 'Ana', 'Ben']);
  game.next();
  expect(await turnsOnPhoto()).toEqual(['Ben', 'Ana', 'Ben', 'Ana']);
  game.next();
  expect(await turnsOnPhoto()).toEqual(['Ben', 'Ana', 'Ben', 'Ana']);
});

test('a player who comes back still goes before those in the photo, as the person they were', async () => {
  setup(['Ana', 'Ben', 'Cam'], [rome('lib-0'), rome('lib-1', [ANA.id])]);
  game.setPerson(id('Ana'), ANA);
  await solve();
  game.setConnected(id('Ben'), false); game.setConnected(id('Cam'), false);
  game.next();
  // Only Ana is here, so she starts, although she is in it.
  expect(game.view()).toMatchObject({ firstPlayerId: id('Ana'), inPhoto: [id('Ana')] });
  await wait(afterReveal);
  expect(up()).toBe('Ana');
  expect(game.join('ben', 'white', false, ANA)).toMatchObject({ ok: true, rejoined: true });
  expect(game.you(id('Ben'))!.person).toBeNull();
  await wait(TIMEOUT);
  expect([up(), game.view().lap]).toEqual(['Ben', 2]);
  await wait(TIMEOUT);
  expect(up()).toBe('Ana');
});

test('picking the same person as someone else is asked about, and may be meant', () => {
  setup(['Ana', 'Ben']);
  game.setPerson(id('Ana'), ANA);
  expect(game.setPerson(id('Ana'), ANA)).toBeNull();
  expect(game.setPerson(id('Ben'), ANA)).toMatchObject({ problem: 'person-taken', message: 'Ana already picked Ana’s face.' });
  expect(game.join('Cam', 'green', false, ANA)).toMatchObject({ ok: false, problem: 'person-taken' });
  expect(game.join('Cam', 'green', false, ANA, true)).toMatchObject({ ok: true });
  expect(game.you(id('Cam'))!.person).toEqual(ANA);
  expect(game.setPerson(id('Ana'), null)).toBeNull();
  expect(game.you(id('Ana'))!.person).toBeNull();
});
