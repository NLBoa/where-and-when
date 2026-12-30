/** What the TV shows to let people in, on a player's own device: a game needs no TV. */
import type { GameView } from '../../../shared/types.ts';
import { onlyHere, Qr } from '../tv/Qr.tsx';
import { BigButton } from '../ui/index.tsx';

/** What to type in a browser. The front page leads to the join page. */
const address = (joinUrl: string) => {
  try {
    return new URL(joinUrl).host;
  } catch {
    return joinUrl;
  }
};

export const InviteCard = ({ game }: { game: GameView }) => (
  <div className="invite">
    <Qr text={game.joinUrl} />
    <div>
      {onlyHere(game.joinUrl) ? (
        'The room code is'
      ) : (
        <>
          Scan to join, or open<span className="address">{address(game.joinUrl)}</span>and type
        </>
      )}
      <b className="green">{game.code}</b>
    </div>
  </div>
);

export function Invite({ game, onBack }: { game: GameView; onBack(): void }) {
  return (
    <main className="phone inviting">
      <h1>Get everyone in</h1>
      <div className="say">Everyone plays on their own phone, tablet or computer, on the same Wi-Fi.</div>
      <InviteCard game={game} />
      <div className="foot">
        <BigButton onClick={onBack}>BACK</BigButton>
      </div>
    </main>
  );
}
