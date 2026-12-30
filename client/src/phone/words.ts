/** What the Waiting screen says. Kept apart from the page so it can be tested. */
import type { GameView, PartView, YouView } from '../../../shared/types.ts';
import { points } from '../ui/index.tsx';

/** "Ann, Bo and Cy". */
export const list = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

/** 1st, 2nd, 3rd, 4th. There are never more than 8 players, so 21st can't come up. */
const nth = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;

/** "Italy! +300", or "Italy: +300". */
const plus = (text: string, n: number) => `${text}${text.endsWith('!') ? '' : ':'} +${points(n)}`;

const nameIn = (g: GameView) => (id: string | null) => g.players.find((p) => p.id === id)?.name ?? 'Someone';

/** `green` comes first and is drawn in green. */
export function headline(g: GameView, me: string): { green?: string; text: string } {
  const name = nameIn(g);
  const t = g.turn;
  if (g.solo && g.phase === 'winner') return { green: `${points(g.players[0]?.score ?? 0)} points`, text: '' };
  if (g.solo && g.phase === 'reveal') return { green: `Photo ${g.photoNumber}`, text: ` of ${g.maxPhotos}` };
  if (g.phase === 'winner') {
    const ids = g.winner?.winnerIds ?? [];
    if (ids.includes(me)) return { green: ids.length > 1 ? 'You share the win!' : 'You win!', text: '' };
    const rank = g.winner?.ranking.find((r) => r.playerId === me)?.rank;
    return { text: rank ? `You came ${nth(rank)}` : 'Good game!' };
  }
  if (g.phase === 'answer') return { text: g.answer?.title ?? '' };
  if (g.phase === 'reveal')
    return g.firstPlayerId === me
      ? { green: 'You go first!', text: '' }
      : { green: name(g.firstPlayerId), text: ' goes first' };
  if (!t) return { text: 'Get ready…' };
  if (t.status === 'result') return { text: t.playerId === me ? 'Your guess' : `${name(t.playerId)}'s guess` };
  return { green: name(t.playerId), text: t.status === 'judging' ? ' guessed' : ' is up' };
}

/** What just happened, seen by this player. `loud` gets the gold box. */
export function news(g: GameView, me: string): { loud: boolean; title: string; more?: string } | null {
  const name = nameIn(g);
  const r = g.result;
  if (g.phase === 'winner') {
    const ids = g.winner?.winnerIds ?? [];
    const best = g.players.find((p) => p.id === ids[0]);
    // The headline already tells winners that they won.
    if (!best || ids.includes(me)) return null;
    const won = ids.length > 1 ? 'share the win' : 'wins';
    return { loud: false, title: `${list(ids.map(name))} ${won} with ${points(best.score)}.` };
  }
  if (g.phase === 'answer') {
    const { gained, lost } = g.players.find((p) => p.id === me)?.delta ?? { gained: 0, lost: 0 };
    if (!gained && !lost) return { loud: false, title: 'No points for you on this photo.' };
    const got = gained ? [`You got ${points(gained)}`] : [];
    if (lost) got.push(`${gained ? 'lost' : 'You lost'} ${points(lost)} to a steal`);
    return { loud: false, title: `${got.join(' and ')} on this photo.` };
  }
  if (!r) return null;
  const sum = (steals: typeof r.steals) => steals.reduce((n, s) => n + s.points, 0);
  if (r.playerId === me) {
    if (r.steals.length)
      return {
        loud: true,
        title: `You stole ${sum(r.steals)} from ${list([...new Set(r.steals.map((s) => name(s.from)))])}!`,
        more: `${plus(r.text, r.gained - sum(r.steals))}, plus the steal`,
      };
    if (r.kind === 'timeout') return { loud: false, title: 'You ran out of time. No points lost.' };
    return { loud: false, title: r.gained ? plus(r.text, r.gained) : r.text };
  }
  const mine = r.steals.filter((s) => s.from === me);
  if (mine.length) return { loud: true, title: `${name(r.playerId)} stole ${sum(mine)} from you!`, more: r.text };
  return { loud: false, title: r.kind === 'timeout' ? r.text : `${name(r.playerId)}: ${r.text}` };
}


/** Next to a solved box. `narrow` boxes only have room for a longer name by itself. */
export function whoGot(g: GameView, part: PartView, narrow = false): string {
  if (!part.by) return narrow ? 'from the city' : 'came with the city';
  const name = nameIn(g)(part.by);
  return narrow && name.length > 5 ? name : `${name} got it`;
}

/** The small line of each box while someone else guesses. */
export function boxNote(g: GameView, part: PartView): string {
  if (part.state === 'solved') return whoGot(g, part, true);
  // Once the answer is up it stands in every box, so this says who came close.
  if (g.phase === 'answer') {
    if (g.solo) return part.by ? 'close' : 'missed';
    return part.by ? `${nameIn(g)(part.by)} close` : 'nobody';
  }
  if (part.state === 'close') return part.hint ?? 'close, open';
  return part.hint ? 'hint' : 'still open';
}

/** When this player gets to guess again. */
export function nextTurn(g: GameView, you: YouView): string {
  const n = you.turnsUntilUp;
  if (!g.order.includes(you.id)) return 'You play from the next photo.';
  if (g.parts.every((p) => p.state === 'solved')) return 'The answer is coming up.';
  if (g.solo) return n === null ? 'That was your last try.' : 'One more try, with hints.';
  if (n === null) return 'No more turns for you on this photo.';
  const again = g.players.find((p) => p.id === you.id)?.lastGuess ? ' again' : '';
  return n <= 1 ? "You're up next!" : `You're up${again} in ${n} turns.`;
}

/** A room code as it was typed or pasted. Spaces go before it is cut to size, or " SNOW" would lose its last letter. */
export const tidyCode = (typed: string) => typed.replace(/\s/g, '').toUpperCase().slice(0, 4);
