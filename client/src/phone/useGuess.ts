/** The boxes of whoever is up: what is typed, what the server hears of it, and how each box looks. The phone and the one-screen game lay them out differently. */
import { useEffect, useState, type FormEvent } from 'react';
import { MONTHS } from '../../../shared/rules.ts';
import type { GameView, GuessInput, PartKey, PartView } from '../../../shared/types.ts';
import type { Live } from '../live.ts';
import { useCountdown } from '../ui/index.tsx';
import { whoGot } from './words.ts';

/** Back to 1950, for scanned family photos. */
const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR - 1949 }, (_, i) => {
  const year = String(THIS_YEAR - i);
  return { value: year, name: year };
});

/** Sends the first value at once and then at most one per `wait`, always ending with the last. */
export function atMost<T>(send: (value: T) => void, wait = 200) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let next: { value: T } | null = null;
  let sentAt = -Infinity;
  const flush = () => {
    timer = undefined;
    if (next) {
      sentAt = Date.now();
      const { value } = next;
      next = null;
      send(value);
    }
  };
  return {
    push(value: T) {
      next = { value };
      timer ??= setTimeout(flush, Math.max(0, sentAt + wait - Date.now()));
    },
    stop() {
      clearTimeout(timer);
      timer = undefined;
      next = null;
    },
  };
}

/** Short enough to leave room for about 11 typed letters. */
export function closeNote(value: string) {
  if (value.length <= 8) return `${value} is close`;
  return `${value.length <= 11 ? value : `${value.slice(0, 10).trimEnd()}…`} close`;
}

/** Which parts this guess fills in that aren't solved yet. */
export const filled = (parts: PartView[], guess: GuessInput) =>
  parts.filter((p) => p.state !== 'solved' && String(guess[p.key] ?? '').trim()).map((p) => p.key);

/** `as` is the player this guess is for, on a screen that several players share. */
export function useGuess(game: GameView, live: Live, as?: string) {
  const turn = game.turn!;
  // Empty when a turn starts, but not when the page was reloaded in the middle of it.
  const [guess, setGuess] = useState<GuessInput>(turn.boxes);
  const [sent, setSent] = useState(false);
  const { problem, connected } = live;
  const time = useCountdown(live.local(turn.endsAt), turn.seconds);
  const [typing] = useState(() => atMost((g: GuessInput) => live.send({ type: 'typing', guess: g, as })));
  useEffect(() => typing.stop, [typing]);
  // When time runs out the server judges the boxes, so it must have them again after a lost connection.
  useEffect(() => {
    if (connected && filled(game.parts, guess).length) typing.push(guess);
  }, [connected]);
  // `sent` locks the boxes until the server answers: it is judging, it refused, or the connection dropped.
  useEffect(() => {
    if (problem || !connected || turn.status === 'judging') setSent(false);
  }, [problem, connected, turn.status]);

  const judging = sent || turn.status === 'judging';
  const late = !judging && time.left === 0;
  const part = (key: PartKey) => game.parts.find((p) => p.key === key)!;
  const year = part('year');
  const month = part('month');
  const change = (more: Partial<GuessInput>) => {
    if (judging) return;
    const next = { ...guess, ...more };
    setGuess(next);
    typing.push(next);
    if (problem) live.clearProblem();
  };
  /** How a box looks: who solved it, what was close, and its hint. */
  const look = (key: PartKey) => {
    const p = part(key);
    // Year and month share a row, so there is less room, and a hint has to say it by itself.
    const narrow = key === 'year' || key === 'month';
    if (p.state === 'solved') return { state: 'solved' as const, who: whoGot(game, p, narrow) };
    const hint = p.hint ? (narrow ? p.hint : `hint: ${p.hint}`) : undefined;
    return p.state === 'close' ? { state: 'close' as const, note: closeNote(p.value!), hint } : { hint };
  };
  /** What a text box shows: the answer once it is solved, and until then what is typed. */
  const text = (key: 'place' | 'city') => (part(key).state === 'solved' ? part(key).value! : guess[key]);
  const mine = filled(game.parts, guess);
  const ready = mine.length > 0 && connected && !judging;
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    typing.stop();
    live.clearProblem();
    setSent(true);
    live.send({ type: 'guess', guess, as });
  };
  const twoCountries = !judging && problem?.problem === 'pick-one-country';
  const say = (): [color: string, line: string] => {
    if (judging) return ['ice', 'Checking your guess…'];
    if (problem) return ['red', problem.message];
    if (late && mine.length) return ['ice', 'What you typed is your guess.'];
    const hints = game.parts.some((p) => p.hint);
    return ['muted', hints ? 'Hints are up! Wrong ones are free.' : 'Guess any box. Wrong ones are free.'];
  };
  const [color, line] = say();
  return {
    time,
    judging,
    late,
    ready,
    send,
    part,
    look,
    text,
    change,
    twoCountries,
    color,
    line,
    // A picked year needs the room that "close" takes.
    year: {
      label: 'Year',
      ...look('year'),
      note: year.state === 'close' ? `${year.value}${guess.year ? '' : ' close'}` : undefined,
      value: year.state === 'solved' ? year.value! : String(guess.year ?? ''),
      options: YEARS,
      onPick: (v: string) => change({ year: v ? Number(v) : null }),
    },
    month: {
      label: 'Month',
      ...look('month'),
      note: month.state === 'close' ? `${month.value!.slice(0, 3)} close` : undefined,
      value: month.state === 'solved' ? String(MONTHS.indexOf(month.value!) + 1) : String(guess.month ?? ''),
      options: MONTHS.map((name, i) => ({
        value: String(i + 1),
        name: month.state === 'close' ? name.slice(0, 3) : name,
      })),
      onPick: (v: string) => change({ month: v ? Number(v) : null }),
    },
  };
}
