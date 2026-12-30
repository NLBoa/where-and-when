/** "/tv": the big picture that everyone looks at. It draws the same ice in every phase and swaps what stands on it. */
import { useState, type ComponentType, type ReactNode } from 'react';
import type { GameView, Phase } from '../../../shared/types.ts';
import { useLive, type Live } from '../live.ts';
import { AddPlayer, CheckPhotos, Sheet } from '../one-screen/Seats.tsx';
import { playsHere, typesOnPage } from '../one-screen/TurnDock.tsx';
import { MemoryLane } from '../phone/MemoryLane.tsx';
import { Offline } from '../phone/parts.tsx';
import { Turn } from '../phone/Turn.tsx';
import { ArcticScene } from '../ui/scene.tsx';
import { Panel } from '../ui/index.tsx';
import { Answer } from './Answer.tsx';
import { EndGame } from './EndGame.tsx';
import { Guessing } from './Guessing.tsx';
import { JoinBack } from './JoinBack.tsx';
import { Lobby } from './Lobby.tsx';
import { Reveal } from './Reveal.tsx';
import { Winner } from './Winner.tsx';
import './tv.css';

/** The pages that open over the scene: a new player, the photo check, and Memory Lane. */
type SheetName = 'add' | 'check' | 'lane';

/** `onSheet` opens a page over the scene of a one-screen game. */
export interface TvProps {
  game: GameView;
  live: Live;
  onSheet?(sheet: SheetName): void;
}

const SCREENS: Record<Phase, ComponentType<TvProps>> = {
  idle: Lobby,
  lobby: Lobby,
  reveal: Reveal,
  guessing: Guessing,
  answer: Answer,
  winner: Winner,
};

export const Tv = () => <TvPicture live={useLive('tv')} />;

/** `children` go over the picture, in real pixels. */
export function TvPicture({ live, children }: { live: Live; children?: ReactNode }) {
  const { game, screen } = live;
  const [sheet, setSheet] = useState<SheetName | null>(null);
  if (!game)
    return (
      <ArcticScene>
        <Panel title="Getting the game…" style={{ left: 36, top: 28 }} />
      </ArcticScene>
    );
  const up =
    game.phase === 'guessing' &&
    game.turn &&
    game.turn.status !== 'result' &&
    game.players.find((p) => p.id === game.turn!.playerId);
  // On a touch screen, whoever is up gets the phone's page instead of boxes on the ice.
  if (up && playsHere(live, up.id) && typesOnPage())
    return (
      <div className={`one-turn ${live.connected ? '' : 'offline'}`}>
        <Offline live={live} />
        <Turn key={`${game.photoNumber}-${game.lap}-${up.id}`} game={game} me={up} live={live} as={up.id} />
      </div>
    );
  // The server calls it guessing as soon as the countdown ends. Nobody is up yet, because the photo is still shrinking.
  const shrinking = game.phase === 'guessing' && !game.turn && !game.result && game.players.some((p) => p.connected);
  const Screen = shrinking ? Reveal : SCREENS[game.phase];
  const close = () => {
    live.clearProblem();
    setSheet(null);
  };
  const inPhoto = !shrinking && (game.phase === 'guessing' || game.phase === 'answer');
  return (
    <>
      <ArcticScene variant={game.phase === 'winner' ? 'celebration' : 'game'}>
        <Screen
          game={game}
          live={live}
          onSheet={(s) => {
            live.clearProblem();
            setSheet(s);
          }}
        />
        {inPhoto && !game.oneScreen && !game.solo && <JoinBack game={game} />}
        {/* Not during the reveal: that corner says who goes first. */}
        {!live.seat && game.phase !== 'idle' && game.phase !== 'reveal' && <EndGame live={live} />}
        {!live.connected && <Panel className="reconnecting" title="Reconnecting…" />}
      </ArcticScene>
      {screen && game.phase === 'lobby' && sheet === 'add' && <AddPlayer game={game} live={live} onClose={close} />}
      {screen && game.phase === 'lobby' && sheet === 'check' && (
        <CheckPhotos own={!!live.seat} live={live} screen={screen} onClose={close} />
      )}
      {screen && game.winner && sheet === 'lane' && (
        <Sheet label="Memory Lane">
          <MemoryLane memories={game.winner.memories} onBack={close} />
        </Sheet>
      )}
      {children}
    </>
  );
}
