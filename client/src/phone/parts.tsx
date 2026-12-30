/** What the pages in a game share: what each one is given, the cub at the top, and the line that says what went wrong. */
import type { ReactNode } from 'react';
import type { GameView, HatId, PlayerView, YouView } from '../../../shared/types.ts';
import type { Live } from '../live.ts';
import { PlayerCub } from '../ui/scene.tsx';
import type { TvSwitch } from './TvMode.tsx';

/** What `Phone` gives the page it shows to someone who has joined. */
export interface PhoneProps {
  game: GameView;
  you: YouView;
  /** Their own entry in `game.players`. */
  me: PlayerView;
  live: Live;
  tv: TvSwitch;
  /** Their best score alone with this many photos, before this game. */
  best: number | null;
}

export function PhoneCub({
  hat,
  glow,
  short,
  tiny,
  children,
}: {
  hat: HatId;
  glow?: boolean;
  short?: boolean;
  /** Head and shoulders only. */
  tiny?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={`phone-art ${short ? 'short' : ''} ${tiny ? 'tiny' : ''}`}>
      <PlayerCub x={215} y={short ? 142 : 148} hat={hat} active={glow} />
      {children}
    </div>
  );
}

/** Says when the connection is gone. The page keeps trying by itself. */
export const Offline = ({ live }: { live: Live }) =>
  !live.connected && (
    <div className="strip" role="status">
      Connection lost. Trying again…
    </div>
  );

/** Why the server refused the last thing this player did, if it did. */
export const Refusal = ({ live }: { live: Live }) =>
  live.problem && (
    <div className="red" role="alert" style={{ fontSize: 28 }}>
      {live.problem.message}
    </div>
  );
