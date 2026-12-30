/**
 * Hundreds of made-up game nights with a fake clock: 2 to 8 players who guess, type, drop off, come back, leave and
 * join at random. A second, simpler scorer works out what everybody should have, and the rules are checked after every
 * change. A failure names its seed, so it can be played again: SEED=123 npm test -- tests/game-fuzz.test.ts
 */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Judge, PlayPhoto } from '../server/contracts.ts';
import { Game } from '../server/game/game.ts';
import { HAT_IDS, RULES } from '../shared/rules.ts';
import type { GameView, GuessInput, PartKey } from '../shared/types.ts';

const NAMES = ['Ana', 'Ben', 'Cam', 'Dee', 'Gus', 'Ivy', 'Kit', 'Lou'];
const KEYS: PartKey[] = ['place', 'city', 'year', 'month'];

function dice(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return {
    chance: (p: number) => next() < p,
    below: (n: number) => Math.floor(next() * n),
    of: <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]!,
  };
}

/** The made-up judge: "Rightland" and "Righttown" are right, "Neartown" is close and in the right country, "Bordertown" across it. */
const judge = (roll: ReturnType<typeof dice>): Judge => ({
  model: null,
  close: async () => {},
  judge: async ({ place, city }) => {
    if (roll.chance(0.3)) await new Promise((done) => setTimeout(done, roll.below(RULES.judgeTimeoutMs)));
    if (place === 'two') return { kind: 'pick-one-country', message: 'Pick one.' };
    return {
      kind: 'judged',
      by: 'plain',
      place: !place ? null : place === 'Rightland' ? 'exact' : 'wrong',
      city: !city ? null : city === 'Righttown' ? 'exact' : city === 'Neartown' || city === 'Bordertown' ? 'close' : 'wrong',
      cityInPlace: city === 'Neartown',
    };
  },
});

/** Plays one night. Returns what went wrong. */
async function night(seed: number): Promise<string[]> {
  const roll = dice(seed);
  const wrong: string[] = [];
  const log: string[] = [];
  const bad = (what: string) => {
    if (wrong.length < 3) wrong.push(`seed ${seed}: ${what}\n    ${log.slice(-12).join('\n    ')}`);
  };
  const photos: PlayPhoto[] = Array.from({ length: 1 + roll.below(25) }, (_, i) => ({
    id: `lib-${i}`,
    width: 4,
    height: 3,
    people: NAMES.filter(() => roll.chance(0.3)),
    answer: { country: 'Rightland', countryCode: 'IT', state: null, city: 'Righttown', lat: 1, lon: 1, year: 1990 + roll.below(35), month: 1 + roll.below(12) },
  }));

  // The second scorer.
  const score = new Map<string, number>();
  let board = new Map<PartKey, { state: 'close' | 'solved'; by: string | null }>();
  let photo = '';
  let turns = new Map<string, number>();
  let lastTurn: GameView['turn'] = null;
  let sent: { id: string; guess: GuessInput } | null = null;
  let lastResult = 0;
  let removed = false;

  function settle(v: GameView, answer: PlayPhoto['answer']) {
    const r = v.result!;
    if (r.kind === 'timeout') return;
    const { id, guess } = sent!;
    let gained = 0;
    const steals: string[] = [];
    const solve = (key: PartKey, paid: boolean) => {
      const was = board.get(key);
      const worth = RULES.points[key];
      if (paid) {
        gained += worth.exact;
        if (was?.by === id) gained -= worth.close;
        else if (was?.by) {
          gained += worth.close;
          score.set(was.by, score.get(was.by)! - worth.close);
          steals.push(was.by);
        }
      }
      board.set(key, { state: 'solved', by: paid ? id : null });
    };
    const open = (key: PartKey) => board.get(key)?.state !== 'solved';
    const untouched = KEYS.every(open);
    let exact = 0;
    const near = (key: PartKey) => {
      if (board.has(key)) return;
      board.set(key, { state: 'close', by: id });
      gained += RULES.points[key].close;
    };
    const cityOpen = open('city');
    if (open('place')) {
      const bringsIt = cityOpen && (guess.city === 'Righttown' || guess.city === 'Neartown');
      if (guess.place === 'Rightland' || (!guess.place && bringsIt)) (solve('place', true), exact++);
      else if (bringsIt) solve('place', false);
    }
    if (cityOpen && guess.city === 'Righttown') (solve('city', true), exact++);
    else if (cityOpen && (guess.city === 'Neartown' || guess.city === 'Bordertown')) near('city');
    if (open('year') && guess.year) {
      const off = Math.abs(guess.year - answer.year);
      if (off === 0) (solve('year', true), exact++);
      else if (off === 1) near('year');
    }
    if (open('month') && guess.month) {
      const off = Math.abs(guess.month - answer.month);
      if (off === 0) (solve('month', true), exact++);
      else if (off === 1 || off === 11) near('month');
    }
    if (exact === 4 && untouched) gained += RULES.points.allAtOnce;
    score.set(id, score.get(id)! + gained);
    if (r.gained !== gained) bad(`${r.text}: paid ${r.gained}, should be ${gained}`);
    if (r.steals.map((s) => s.from).join() !== steals.join()) bad('the wrong steals');
  }

  const game = new Game({ judge: judge(roll), target: roll.of(RULES.targets), onChange: () => look(game.view() as GameView) });
  const answerNow = () => photos.find((p) => p.id === game.libraryId(game.view().photo?.id ?? ''))?.answer;

  function look(v: GameView) {
    const { turn } = v;
    if (v.photo && v.photo.id !== photo) {
      photo = v.photo.id;
      board = new Map();
      turns = new Map();
      lastResult = v.result?.id ?? lastResult;
    }
    if (v.phase === 'lobby') for (const p of v.players) score.set(p.id, 0);
    for (const p of v.players) if (!score.has(p.id)) score.set(p.id, 0);
    if (v.result && v.result.id !== lastResult && v.photo) {
      lastResult = v.result.id;
      if (v.result.kind !== 'timeout' && !sent) {
        // Judged from what was in the boxes.
        sent = { id: v.result.playerId, guess: boxes.get(v.result.playerId)! };
      }
      settle(v, answerNow()!);
      sent = null;
      for (const { key, state, by } of v.parts) {
        const mine = board.get(key);
        if ((mine?.state ?? 'open') !== state || (mine?.by ?? null) !== by) bad(`${key} is ${state} by ${by}, should be ${mine?.state} by ${mine?.by}`);
      }
    }
    for (const p of v.players) {
      if (p.score !== score.get(p.id)) bad(`${p.name} has ${p.score}, should have ${score.get(p.id)}`);
      if (p.score < 0) bad(`${p.name} is below zero`);
    }
    if (v.players.filter((p) => p.isHost).length > 1) bad('two hosts');
    if (new Set(v.players.map((p) => p.hat)).size !== v.players.length) bad('two of one hat');
    if (turn) {
      if (v.phase !== 'guessing') bad(`a turn during ${v.phase}`);
      if (turn.status === 'typing' && (lastTurn?.playerId !== turn.playerId || lastTurn.status === 'result')) {
        turns.set(turn.playerId, (turns.get(turn.playerId) ?? 0) + 1);
        if (turns.get(turn.playerId)! > RULES.laps) bad('a third turn');
        boxes.set(turn.playerId, { place: '', city: '', year: null, month: null });
        if (!v.players.find((p) => p.id === turn.playerId)?.connected) bad('up while gone');
      }
      const you = game.you(turn.playerId)!;
      if (turn.status !== 'result' && you.turnsUntilUp !== 0) bad(`the player who is up reads ${you.turnsUntilUp}`);
    }
    if (oneScreen && lastTurn?.status === 'typing' && !turn && v.phase === 'guessing') turns.set(lastTurn.playerId, turns.get(lastTurn.playerId)! - 1);
    lastTurn = turn && { ...turn };
    if (v.phase === 'answer' && !v.parts.every((p) => p.state === 'solved')) {
      // Everyone who is here had both turns, unless they were away or joined during this photo.
      const early = v.order.filter((id) => (turns.get(id) ?? 0) < RULES.laps && !missed.has(id));
      if (early.length) bad(`the answer came before ${early.length} had their turns`);
    }
    if (v.phase === 'reveal') {
      missed.clear();
      if (tossed.has(game.libraryId(v.photo!.id)!)) bad('a tossed photo came up');
    }
    if (!oneScreen) for (const p of v.players) if (!p.connected) missed.add(p.id);
    if (v.photoNumber > v.maxPhotos) bad(`photo ${v.photoNumber} of ${v.maxPhotos}`);
    if (v.phase === 'winner') {
      const best = Math.max(...v.players.map((p) => p.score));
      if (v.players.some((p) => (p.score === best) !== v.winner!.winnerIds.includes(p.id))) bad('the wrong winner');
    }
    const secret = JSON.stringify([v.parts.filter((p) => p.state !== 'solved'), v.photo, v.order]);
    if (v.phase !== 'answer' && /lib-|Right/.test(secret)) bad('the answer leaked');
  }

  /** Photos taken out before or after they were up. */
  const tossed = new Set<string>();
  const boxes = new Map<string, GuessInput>();
  /** Who was away at some moment of this photo. */
  const missed = new Set<string>();
  const add = (name: string, host = false) => {
    const hat = HAT_IDS.find((h) => !game.view().players.some((p) => p.hat === h));
    if (hat) game.join(name, hat, host, roll.chance(0.7) ? { id: name, name } : null, true);
  };
  const count = 2 + roll.below(7);
  const skill = roll.of([0.05, 0.3, 0.7]);
  const trouble = roll.of([0, 0.05, 0.25]);
  const oneScreen = roll.chance(0.25);
  NAMES.slice(0, count).forEach((n, i) => add(n, i === 0));
  if (game.start(photos)) bad('it won’t start');

  const guess = (): GuessInput => {
    const a = answerNow()!;
    const good = roll.chance(skill);
    return {
      place: roll.chance(0.4) ? '' : good ? 'Rightland' : roll.of(['Wrongland', 'two', 'Rightland']),
      city: roll.chance(0.4) ? '' : good ? 'Righttown' : roll.of(['Neartown', 'Bordertown', 'Farville']),
      year: roll.chance(0.4) ? null : a.year + (good ? 0 : roll.of([-1, 1, 5, -4])),
      month: roll.chance(0.4) ? null : good ? a.month : 1 + roll.below(12),
    };
  };

  /** Since when somebody has been here with nobody up. */
  let still = 0;
  for (let step = 0; step < 900; step++) {
    const v = game.view();
    if (v.phase === 'winner') break;
    const up = v.turn?.status === 'typing' ? v.players.find((p) => p.id === v.turn!.playerId)! : null;
    if (up?.connected && roll.chance(0.6)) {
      const g = guess();
      const said = roll.chance(0.75) ? 'guess' : 'typing';
      log.push(`${up.name} ${said} ${JSON.stringify(g)}`);
      const held = boxes.get(up.id)!;
      boxes.set(up.id, g);
      if (said === 'typing') game.typing(up.id, g);
      else {
        const before = sent;
        sent = { id: up.id, guess: g };
        void game.guess(up.id, g).then((r) => {
          if (r && sent?.guess === g) sent = before;
          // Nothing new in it, so what was typed before still counts.
          if (r?.problem === 'empty-guess') boxes.set(up.id, held);
        });
        await vi.advanceTimersByTimeAsync(0);
      }
    } else if (roll.chance(trouble)) {
      const p = roll.of(v.players);
      const what = roll.below(13);
      log.push(`${v.phase} ${v.turn?.status ?? 'nobody up'}: trouble ${what} for ${p.name}`);
      if (what === 12) {
        const id = roll.of(photos).id;
        if (id !== game.libraryId(v.photo?.id ?? '')) tossed.add(id);
        game.remove(id);
        removed = true;
      } else if (oneScreen) game.setAllConnected(what > 5);
      else if (what < 5) game.setConnected(p.id, false);
      else if (what < 8) game.setConnected(p.id, true);
      else if (what === 8) game.leave(p.id);
      else if (what === 9) add(roll.of(NAMES));
      else if (what === 10) for (const x of v.players) game.setConnected(x.id, false);
      else for (const x of v.players) game.setConnected(x.id, true);
    }
    if (v.phase === 'answer' && roll.chance(0.3)) {
      if (roll.chance(0.5)) game.next();
      else if (game.neverAgain()) removed = true;
    }
    await vi.advanceTimersByTimeAsync(roll.of([0, 50, 900, 2600, 6000, 15_000, 33_000]));
    const now = game.view();
    still = now.players.some((p) => p.connected) && now.phase === v.phase && now.photoNumber === v.photoNumber && !now.turn && now.phase === 'guessing' ? still || Date.now() : 0;
    if (still && Date.now() - still > RULES.turnSeconds * 1000 + 40_000) {
      bad('it hangs with somebody here');
      break;
    }
  }
  // Whatever happened, it can be finished.
  if (oneScreen) game.setAllConnected(true);
  else for (const p of game.view().players) game.setConnected(p.id, true);
  await vi.advanceTimersByTimeAsync(16 * (8 * 2 * 37_000 + 20_000));
  if (game.view().phase !== 'winner') bad(`it never ends: ${game.view().phase}`);
  if (!removed && game.view().winner?.memories.length !== game.view().photoNumber && game.view().winner?.memories.length !== game.view().maxPhotos) {
    if (game.view().winner?.memories.length !== game.view().photoNumber) bad('Memory Lane misses a photo');
  }
  if (game.view().winner?.memories.some((m) => tossed.has(game.libraryId(m.photo.id)!))) bad('Memory Lane has a tossed photo');
  game.close();
  if (vi.getTimerCount()) bad(`${vi.getTimerCount()} timers left running`);
  vi.clearAllTimers();
  return wrong;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test('made-up nights keep every rule', async () => {
  const from = Number(process.env.SEED ?? 1);
  const nights = process.env.SEED && !process.env.NIGHTS ? 1 : Number(process.env.NIGHTS ?? 150);
  const wrong: string[] = [];
  for (let seed = from; seed < from + nights; seed++) wrong.push(...(await night(seed)));
  expect(wrong.slice(0, 8), `${wrong.length} problems`).toEqual([]);
}, 60_000);
