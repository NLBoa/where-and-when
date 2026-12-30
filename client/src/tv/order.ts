/** What the TV says about who guesses when on this photo. */
import type { GameView } from '../../../shared/types.ts';
import { list } from '../phone/words.ts';

const nth = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;

/** Those in the photo who guess after someone else because of it. */
function movedBack(g: GameView): string[] {
  const here = g.players.filter((p) => p.connected && g.order.includes(p.id)).map((p) => p.id);
  const inIt = here.filter((id) => g.inPhoto.includes(id));
  return inIt.length < here.length ? inIt : [];
}

/** "2nd", or "3rd, in photo". Null for someone who isn't playing on this photo now. */
export function place(g: GameView, id: string): string | null {
  const n = g.order.filter((x) => g.players.some((p) => p.id === x && p.connected)).indexOf(id) + 1;
  return n ? `${nth(n)}${movedBack(g).includes(id) ? ', in photo' : ''}` : null;
}

export function whyLast(g: GameView): string | null {
  const names = g.order.filter((id) => movedBack(g).includes(id)).map((id) => g.players.find((p) => p.id === id)!.name);
  return !names.length
    ? null
    : names.length > 3
      ? `${names.length} players are in the photo and go last`
      : `${list(names)} ${names.length > 1 ? 'are in the photo and go' : 'is in the photo and goes'} last`;
}

/** Who takes the seat after the guess that was just judged, for players who share one screen. Null when the answer comes next. */
export function nextUp(g: GameView): string | null {
  if (!g.turn || g.parts.every((p) => p.state === 'solved')) return null;
  const at = g.order.indexOf(g.turn.playerId) + (g.lap - 1) * g.order.length;
  for (let slot = at + 1; slot < g.laps * g.order.length; slot++) {
    const p = g.players.find((x) => x.id === g.order[slot % g.order.length]);
    if (p?.connected) return p.name;
  }
  return null;
}
