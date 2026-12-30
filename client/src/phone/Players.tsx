/** Everyone's points on each player's own device, so nobody has to look at a TV for them. */
import type { ReactNode } from 'react';
import { HATS } from '../../../shared/rules.ts';
import type { GameView, PlayerView } from '../../../shared/types.ts';
import { points } from '../ui/index.tsx';

export function Players({ game, me }: { game: GameView; me: string }) {
  const { phase } = game;
  const over = phase === 'winner';
  if (game.solo) return <SoloPoints game={game} />;
  const rank = (id: string) => game.winner?.ranking.find((r) => r.playerId === id)?.rank ?? 99;
  // In seat order during a game, so nobody has to look for themselves. Best first when it is over.
  const players = over ? [...game.players].sort((a, b) => rank(a.id) - rank(b.id)) : game.players;
  const said = (p: PlayerView): ReactNode => {
    if (!p.connected && !over) return 'away';
    if (phase !== 'lobby') return points(p.score);
    if (p.check?.finished) return <span className="green">ready</span>;
    return p.check ? `${p.check.done}/${p.check.total}` : '…';
  };
  /** What this photo brought them, next to the name while its answer is up. */
  const change = ({ delta }: PlayerView) => {
    const n = delta.gained - delta.lost;
    if (phase !== 'answer' || n === 0) return null;
    return <small className={n > 0 ? 'green' : 'red'}>{n > 0 ? `+${n}` : n}</small>;
  };
  return (
    <ul
      className="players"
      aria-label={phase === 'lobby' ? 'Players' : 'Points'}
      style={{ gridTemplateColumns: `repeat(${players.length > 4 ? 4 : Math.max(2, players.length)}, minmax(0, 1fr))` }}
    >
      {players.map((p) => (
        <li
          key={p.id}
          className={`${p.id === me ? 'me' : ''} ${p.id === game.turn?.playerId ? 'up' : ''} ${p.connected || over ? '' : 'away'}`}
          style={{ borderTopColor: HATS[p.hat] }}
        >
          <div>
            <span>
              {over && `${rank(p.id)}. `}
              {p.id === me ? 'You' : p.name}
            </span>
            {change(p)}
          </div>
          <b>{said(p)}</b>
        </li>
      ))}
    </ul>
  );
}

/** Alone there is no ranking, only how far they are and what they have. */
function SoloPoints({ game }: { game: GameView }) {
  const { phase } = game;
  const over = phase === 'winner';
  const player = game.players[0];
  return (
    <ul className="players" aria-label="Points" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
      <li>
        <div>
          <span>{over ? 'Photos' : 'Photo'}</span>
        </div>
        <b>{over ? game.maxPhotos : `${game.photoNumber} of ${game.maxPhotos}`}</b>
      </li>
      <li className="me">
        <div>
          <span>Points</span>
          {phase === 'answer' && !!player?.delta.gained && <small className="green">+{player.delta.gained}</small>}
        </div>
        <b>{points(player?.score ?? 0)}</b>
      </li>
    </ul>
  );
}
