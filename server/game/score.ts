/** Scoring one guess. Pure: no clock, no players list, and the board passed in is never changed. */
import { MONTHS, RULES } from '../../shared/rules.ts';
import type { GuessInput, PartKey } from '../../shared/types.ts';
import type { Answer } from '../contracts.ts';
import { PART_KEYS, type Board, type PlaceCall, type Scored } from './types.ts';

export const newBoard = (): Board => {
  const open = () => ({ state: 'open' as const, value: null, by: null, hint: null });
  return { place: open(), city: open(), year: open(), month: open() };
};

const MAX_TEXT = 60;
/** Also drops the invisible marks that flip text direction, since this ends up on the TV. */
const cleanText = (v: unknown) =>
  typeof v !== 'string'
    ? ''
    : [...v.replace(/[\p{Cc}\p{Bidi_Control}\s]+/gu, ' ').trim()].slice(0, MAX_TEXT).join('').trim();
const wholeNumber = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;

/** Comes straight from a phone, so nothing about it can be trusted. */
export function cleanGuess(g: GuessInput): GuessInput {
  const raw: Partial<Record<PartKey, unknown>> = g ?? {};
  return {
    place: cleanText(raw.place),
    city: cleanText(raw.city),
    year: wholeNumber(raw.year, 1800, 2200),
    month: wholeNumber(raw.month, 1, 12),
  };
}

/** The answer for one box, as players read it. */
export function rightValue(key: PartKey, a: Answer, home: boolean): string {
  if (key === 'place') return home ? (a.state ?? a.country) : a.country;
  if (key === 'city') return a.city;
  return key === 'year' ? String(a.year) : MONTHS[a.month - 1];
}

/** The guess with every solved box filled in, whatever the player typed there. */
export function fillSolved(g: GuessInput, board: Board, a: Answer, home: boolean): GuessInput {
  const done = (key: PartKey) => board[key].state === 'solved';
  return {
    place: done('place') ? rightValue('place', a, home) : g.place,
    city: done('city') ? a.city : g.city,
    year: done('year') ? a.year : g.year,
    month: done('month') ? a.month : g.month,
  };
}

/** What the player typed for one part, as shown on screen. Empty when they left it out. */
const typed = (key: PartKey, g: GuessInput): string =>
  key === 'month' ? (g.month ? MONTHS[g.month - 1] : '') : key === 'year' ? String(g.year ?? '') : g[key];

export const formatGuess = (g: GuessInput): string =>
  [g.place, g.city, [typed('month', g), typed('year', g)].filter(Boolean).join(' ')].filter(Boolean).join(', ');

export const answerTitle = (a: Answer, home: boolean): string =>
  `${a.city}, ${rightValue('place', a, home)} · ${rightValue('month', a, home)} ${a.year}`;

export const solved = (board: Board): boolean => PART_KEYS.every((k) => board[k].state === 'solved');

/** Keeps a long name from filling the headline. */
const short = (s: string, max = 24) =>
  [...s].length > max
    ? `${[...s]
        .slice(0, max - 1)
        .join('')
        .trim()}…`
    : s;
const list = (items: string[], word: 'and' | 'or') =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${word} ${items.at(-1)}`;

type Verdict = 'exact' | 'close' | 'wrong';

/** Null when the part is already solved or was left empty. */
function verdictOn(key: PartKey, board: Board, g: GuessInput, call: PlaceCall, a: Answer): Verdict | null {
  if (board[key].state === 'solved' || !typed(key, g)) return null;
  if (key === 'place' || key === 'city') return call[key];
  const off = Math.abs(g[key]! - a[key]);
  // December and January are neighbours.
  return off === 0 ? 'exact' : off === 1 || (key === 'month' && off === 11) ? 'close' : 'wrong';
}

/** What one guess is worth, whom it takes points from, and what everyone reads about it. */
export function scoreGuess(
  board: Board,
  playerId: string,
  guess: GuessInput,
  call: PlaceCall,
  a: Answer,
  home: boolean,
  nameOf: (id: string) => string,
): Scored {
  const next = structuredClone(board);
  const out: Scored = { kind: 'wrong', text: '', gained: 0, steals: [], parts: [], bonus: 0, board: next };

  // A right town, or a near one in the right country, gives the country away. Whoever named the town earns it too,
  // unless they named a wrong country. Either way that box locks, so nobody is paid for it later.
  const city = verdictOn('city', board, guess, call, a);
  const givenAway = board.place.state !== 'solved' && (city === 'exact' || (city === 'close' && !!call.cityInPlace));

  const exact: PartKey[] = [];
  const close: PartKey[] = [];
  const held: PartKey[] = [];
  const missed: PartKey[] = [];
  for (const key of PART_KEYS) {
    const was = board[key];
    const pay = RULES.points[key];
    const verdict = key === 'place' && givenAway && !guess.place ? 'exact' : verdictOn(key, board, guess, call, a);
    if (verdict === 'exact') {
      const own = was.state === 'close' && was.by === playerId;
      if (was.state === 'close' && was.by && !own) out.steals.push({ from: was.by, part: key, points: pay.close });
      out.parts.push({ key, verdict, points: own ? pay.exact - pay.close : pay.exact });
      next[key] = { state: 'solved', value: rightValue(key, a, home), by: playerId, hint: null };
      exact.push(key);
    } else if (verdict === 'close' && was.state === 'close') held.push(key);
    else if (verdict === 'close') {
      out.parts.push({ key, verdict, points: pay.close });
      next[key] = { ...was, state: 'close', value: typed(key, guess), by: playerId };
      close.push(key);
    } else if (verdict === 'wrong') missed.push(key);
  }

  if (givenAway && next.place.state !== 'solved')
    next.place = { state: 'solved', value: rightValue('place', a, home), by: null, hint: null };

  // Four exact in one guess also means nothing was solved before it.
  if (exact.length === PART_KEYS.length) out.bonus = RULES.points.allAtOnce;
  out.gained = [...out.parts, ...out.steals].reduce((sum, p) => sum + p.points, out.bonus);
  out.kind = out.steals.length ? 'steal' : exact.length ? 'correct' : close.length || held.length ? 'close' : 'wrong';

  const said = (keys: PartKey[]) => keys.map((k) => short(typed(k, guess), keys.length > 2 ? 14 : 24));
  if (out.bonus) out.text = 'Perfect guess!';
  else if (exact.length) {
    const best = exact.toSorted((x, y) => RULES.points[y].exact - RULES.points[x].exact).slice(0, 2);
    out.text = `${list(
      best.map((k) => short(rightValue(k, a, home))),
      'and',
    )} ${best.length > 1 ? 'are' : 'is'} right`;
  } else if (close.length) out.text = `${list(said(close), 'and')} ${close.length > 1 ? 'are' : 'is'} close`;
  else if (held.length)
    out.text = held.every((k) => board[k].by === playerId)
      ? 'Still close, but not exact'
      : `Close, but ${short(nameOf(board[held.find((k) => board[k].by !== playerId)!].by!), 16)} has it already`;
  else if (missed.length === PART_KEYS.length) out.text = 'None of that is right';
  else out.text = missed.length ? `Not ${list(said(missed), 'or')}` : 'Nothing new';
  return out;
}
