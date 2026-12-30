/** The way back to the first page: a link while nothing is going on, and a button that takes a second tap for someone who is in a game. */
import type { GameView, YouView } from '../../../shared/types.ts';
import type { Live } from '../live.ts';
import { useSure } from '../ui/hooks.ts';
import './back.css';

export const BackHome = () => (
  <a className="back" href="/">
    &lt; BACK
  </a>
);

/** Alone, or as the host, there is nobody to go on, so it ends the game and others can set one up. Anyone else only gets out of their seat. */
export function Leave({
  game,
  you,
  live,
  hostToken,
  children,
}: {
  game: GameView;
  /** Null for whoever set the game up and is still at the door, with the `hostToken`. */
  you: YouView | null;
  hostToken?: string;
  live: Live;
  /** What shares its row, and makes room for the question. */
  children?: React.ReactNode;
}) {
  const [sure, setSure] = useSure();
  const ends = game.solo || !you || you.isHost;
  const others = game.players.length > (you ? 1 : 0);
  const tap = () => {
    // Nothing is lost yet.
    if (!sure && (you || others)) return setSure(true);
    setSure(null);
    live.clearProblem();
    live.send(ends ? { type: 'end-game', hostToken } : { type: 'leave' });
  };
  return (
    <div className="leave-row">
      <button type="button" className={`back ${sure ? 'sure' : ''}`} disabled={!live.connected} onClick={tap}>
        {!sure ? <>&lt; BACK</> : ends && others ? 'END IT FOR EVERYONE? TAP AGAIN' : 'LEAVE THE GAME? TAP AGAIN'}
      </button>
      {!sure && children}
    </div>
  );
}
