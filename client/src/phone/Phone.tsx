/** "/" and "/join": picks the page that a player's own device shows, from whether they have joined and where the game is. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GameView } from '../../../shared/types.ts';
import { demoName, useLive, type Live } from '../live.ts';
import { SoloCheck, SoloDoor, useBest } from '../solo/Solo.tsx';
import { Check } from './Check.tsx';
import { Choices } from './Choices.tsx';
import { Join } from './Join.tsx';
import { Turn } from './Turn.tsx';
import { Waiting } from './Waiting.tsx';
import { TvMode, useTvMode } from './TvMode.tsx';
import { Offline, PhoneCub, type PhoneProps } from './parts.tsx';
import './phone.css';
import './wide.css';

export function Phone() {
  const wire = useLive('phone');
  const { game, you } = wire;
  // Whoever left or ended the game themselves goes to the first page, without being told that it ended.
  const left = useRef(false);
  useEffect(() => {
    if (you) left.current = false;
  }, [you?.id]);
  const live: Live = {
    ...wire,
    ended: wire.ended && !left.current,
    send: (m) => {
      if (m.type === 'leave' || m.type === 'end-game') left.current = true;
      wire.send(m);
    },
  };
  const tv = useTvMode(you);
  const me = you && game?.players.find((p) => p.id === you.id);
  const best = useBest(game, me?.score);

  if (!game || (live.joined && !me)) return <Finding />;
  if (!me)
    return (
      <Shell live={live}>
        <AtTheDoor live={live} game={game} />
      </Shell>
    );
  const props = { game, you, me, live, tv, best };
  if (tv.on) return <TvMode {...props} />;
  return (
    <Shell live={live}>
      <InTheGame {...props} />
    </Shell>
  );
}

/** For someone who hasn't joined: what there is to join, if anything. */
function AtTheDoor({ live, game }: { live: Live; game: GameView }) {
  if (game.phase === 'idle') return <NoGame ended={live.ended} sample={game.sample} />;
  if (game.solo) return <SoloDoor live={live} free={<NoGame ended={false} sample={game.sample} />} game={game} />;
  if (game.oneScreen) return <Elsewhere />;
  return <Join live={live} game={game} />;
}

function InTheGame(props: PhoneProps) {
  const { game, me } = props;
  if (game.phase === 'lobby') return game.solo ? <SoloCheck {...props} /> : <Check {...props} />;
  const up = game.phase === 'guessing' && game.turn?.playerId === me.id && game.turn.status !== 'result';
  if (!up) return <Waiting {...props} />;
  return (
    <div className="one-turn">
      {/* A key per turn, so every turn starts with empty boxes. */}
      <Turn key={`${game.photoNumber}-${game.lap}`} {...props} />
    </div>
  );
}

/** Around every page, so each one says when the connection drops. */
function Shell({ live, children }: { live: Live; children: ReactNode }) {
  return (
    <div className={live.connected ? undefined : 'offline'}>
      <Offline live={live} />
      {children}
    </div>
  );
}

/** While this page doesn't know yet whether there is a game, or whether its seat is still there. */
function Finding() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, []);
  return (
    <main className="phone plain">
      <h1>Finding the game…</h1>
      {slow && (
        <div className="say" role="status">
          This is taking a while. Check that this device is on the home Wi-Fi.
        </div>
      )}
    </main>
  );
}

/** A game on one screen has no seats for phones. */
function Elsewhere() {
  return (
    <main className="phone">
      <PhoneCub hat="white" />
      <h1>No phones in this one</h1>
      <div className="say">
        This game is played on one screen. Ask to be added there while they are still in the lobby.
      </div>
    </main>
  );
}

/** The first page. After a game it stays where it is, and says that the game ended. */
function NoGame({ ended, sample }: { ended: boolean; sample: boolean }) {
  // The next game has another code, so the old one must not be filled in on the join page.
  useEffect(() => {
    if (!demoName()) history.replaceState(null, '', location.pathname);
  }, []);
  return (
    <main className="phone first">
      <PhoneCub hat="white" short />
      <h1>{ended ? 'The game ended' : 'Pick a game'}</h1>
      <Choices sample={sample} />
      <div className="say">
        {ended
          ? 'Keep this page open for the next group game. When it is set up, type the new code, or scan it.'
          : 'Joining someone else’s game? Wait here. This page moves on when they set it up.'}
      </div>
    </main>
  );
}
