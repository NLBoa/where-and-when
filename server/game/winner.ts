/** The final ranking and the two highlights. */
import type { GameView } from '../../shared/types.ts';

/** Something a player scored. `from` is who lost the points in a steal. */
export interface Feat {
  playerId: string;
  points: number;
  from?: string;
}

export function winnerView(
  players: { id: string; name: string; score: number }[],
  steals: Feat[],
  guesses: Feat[],
): Omit<NonNullable<GameView['winner']>, 'memories'> {
  // Ties share a rank (1, 1, 3). The sort is stable, so they keep joining order.
  const ranking = [...players]
    .sort((a, b) => b.score - a.score)
    .map((p) => ({ playerId: p.id, rank: 1 + players.filter((o) => o.score > p.score).length }));
  const names = new Map(players.map((p) => [p.id, p.name]));
  const highlights: { title: string; text: string }[] = [];
  // Feats of players who left are skipped, so the next best one is shown.
  const steal = best(steals.filter((f) => names.has(f.playerId) && f.from !== undefined && names.has(f.from)));
  if (steal)
    highlights.push({
      title: 'Biggest steal',
      text: `${names.get(steal.playerId)} took ${points(steal.points)} from ${names.get(steal.from!)}`,
    });
  const guess = best(guesses.filter((f) => names.has(f.playerId)));
  if (guess)
    highlights.push({
      title: 'Best single guess',
      text: `${names.get(guess.playerId)}, ${points(guess.points)} points`,
    });
  return { winnerIds: ranking.filter((r) => r.rank === 1).map((r) => r.playerId), ranking, highlights };
}

const points = (n: number) => n.toLocaleString('en-US');

/** The most points; the first of equals. null when nobody scored. */
function best(feats: Feat[]): Feat | null {
  let top: Feat | null = null;
  for (const f of feats) if (f.points > (top?.points ?? 0)) top = f;
  return top;
}
