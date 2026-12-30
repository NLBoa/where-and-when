/** "/host": sets up a game for a group. The lobby itself is the phone's join page. */
import { useState } from 'react';
import { RULES } from '../../../shared/rules.ts';
import { demoName } from '../live.ts';
import '../phone/phone.css';
import '../phone/wide.css';
import { BigButton, OptionCard, points } from '../ui/index.tsx';
import { BackHome } from '../phone/Back.tsx';
import { useNewGame } from './new-game.ts';
import '../solo/solo.css';
import './host.css';

const LENGTHS: Record<number, string> = { 1000: 'a quick game', 2000: 'a regular game', 3000: 'a long game' };

/** Only the points. Whose photos are played follows from who joins. */
export function HostSetup() {
  const [target, setTarget] = useState<number>(RULES.defaultTarget);
  const { opening, refused, open } = useNewGame();
  const start = () => {
    if (demoName()) location.href = '/join?demo=phone-join';
    else void open({ target });
  };

  return (
    <main className="phone host">
      <div className="leave-row">
        <BackHome />
        <div className="kicker">New game</div>
      </div>
      <h1>Play to how many points?</h1>
      <div className="options" role="radiogroup" aria-label="Points to play to">
        {RULES.targets.map((t) => (
          <OptionCard
            key={t}
            title={points(t)}
            note={LENGTHS[t] ?? ''}
            picked={t === target}
            onPick={() => setTarget(t)}
          />
        ))}
      </div>
      <div className="say">
        You play on this device and everyone else on theirs. No TV needed, but you can turn on TV mode here later.
      </div>
      <div className="say">
        {RULES.maxPhotos} photos at most. Next, everyone picks their own face, and the photos are of them.{' '}
        <a href="/solo">Play alone?</a>
      </div>
      {refused && (
        <div className="say red" role="alert">
          {refused}
        </div>
      )}
      <div className="foot">
        <BigButton disabled={opening} onClick={start}>
          {opening ? 'OPENING…' : 'OPEN THE LOBBY'}
        </BigButton>
      </div>
    </main>
  );
}
