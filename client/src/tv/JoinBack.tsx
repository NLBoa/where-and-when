/** The corner of the TV that lets people in, or back in, during a game. */
import type { GameView } from '../../../shared/types.ts';
import { Panel } from '../ui/index.tsx';
import { Qr } from './Qr.tsx';
import './join-back.css';

/** The way back in during a game. Smaller than this, a phone can't read the code from the couch. */
export function JoinBack({ game }: { game: GameView }) {
  const gone = game.players.some((p) => !p.connected);
  return (
    <Panel className="join-back">
      <Qr text={game.joinUrl} />
      <div>
        <div className={gone ? 'gold' : 'ice'}>{gone ? 'Dropped off?' : 'Join in'}</div>
        <div className="join-back-say">{gone ? 'Scan to come back' : 'Scan with your phone'}</div>
        <div className="green join-back-code">{game.code}</div>
      </div>
    </Panel>
  );
}
