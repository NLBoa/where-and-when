/** The TV before the first photo: how to join, who is here, and what the game is waiting for. */
import { useEffect, useRef } from 'react';
import { RULES } from '../../../shared/rules.ts';
import type { GameView, PlayerView } from '../../../shared/types.ts';
import { SeatDock, SeatNote } from '../one-screen/Seats.tsx';
import { OneScreenStart } from '../one-screen/Start.tsx';
import { points, Panel } from '../ui/index.tsx';
import { MamaBear, PlayerCub, seat } from '../ui/scene.tsx';
import { Qr } from './Qr.tsx';
import type { TvProps } from './Tv.tsx';
import './lobby.css';

/** Also the idle screen: before a game exists, the code opens Host setup. */
export function Lobby({ game, live, onSheet }: TvProps) {
  const idle = game.phase === 'idle';
  // Cubs already here when the lobby opens come in one after another. Later ones come in at once.
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
  }, []);
  const { lobby, players, oneScreen } = game;
  const { screen } = live;
  return (
    <>
      <MamaBear>
        {oneScreen || game.solo ? (
          <div className="one-title">{game.solo ? 'Just you!' : 'Who’s playing?'}</div>
        ) : (
          <div className="join-card">
            <Qr text={idle ? game.hostUrl : game.joinUrl} />
            <div>
              <div className="green join-label">{idle ? 'HOST' : 'CODE'}</div>
              <div className={idle ? 'join-start' : 'join-code'}>{idle ? 'Start a game' : game.code}</div>
            </div>
          </div>
        )}
      </MamaBear>
      <Panel {...heading(game, !!screen)} style={{ left: 36, top: 28 }} />
      {idle && <OneScreenStart live={live} />}
      {!idle && !game.solo && (
        <Panel
          label="Players"
          title={`${players.length} of ${RULES.maxPlayers}`}
          style={{ right: 36, top: 28, textAlign: 'right' }}
        />
      )}
      {players.map((p, i) => {
        const { check } = p;
        return (
          <PlayerCub
            key={p.id}
            {...seat(i, players.length)}
            hat={p.hat}
            name={p.name}
            away={!p.connected}
            active={!oneScreen && check?.finished}
            waddleIn={here.current ? 0 : i * 250}
            bubble={oneScreen ? screen && <SeatNote id={p.id} live={live} screen={screen} /> : progress(p)}
          />
        );
      })}
      {lobby && screen && onSheet ? (
        <SeatDock game={game} live={live} screen={screen} onOpen={onSheet} />
      ) : (
        lobby && !oneScreen && <Dock lobby={lobby} players={players.length} />
      )}
    </>
  );
}

/** The panel in the corner. `here`: this is the screen that a one-screen game is played on. */
function heading(game: GameView, here: boolean): { label: string; title: string } {
  if (game.phase === 'idle') return { label: 'Where and When', title: 'Scan to set up a game' };
  if (game.solo) return { label: 'A game for one', title: `${game.maxPhotos} photos` };
  if (game.oneScreen)
    return {
      label: `First to ${points(game.target)}`,
      title: here ? 'Everyone plays right here' : 'Playing on another screen',
    };
  return { label: 'Join on your phone', title: 'Scan, or type the code' };
}

/** How far a player is with their photos, over their cub. */
function progress({ connected, check }: PlayerView) {
  if (!connected) return 'dropped off';
  if (!check) return 'just joined';
  return check.finished ? <span className="green">ready!</span> : `checking photos ${check.done}/${check.total}`;
}

/** The good photos so far, and what the game is still waiting for. */
function Dock({ lobby, players }: { lobby: NonNullable<GameView['lobby']>; players: number }) {
  const { approved, needed, everyoneReady, note } = lobby;
  const missing = needed - approved;
  const ready = `${points(approved)} good ${approved === 1 ? 'photo' : 'photos'} ready`;
  const go = !note && missing <= 0 && everyoneReady && players >= RULES.minPlayers;
  const big = () => {
    if (players === 0) return 'Waiting for the first player';
    if (missing > 0) return `${approved} of ${needed} good photos ready`;
    return go ? ready : `${ready} so far`;
  };
  const waitingFor = () => {
    if (note) return note;
    if (missing > 0)
      return `${missing} more good ${missing === 1 ? 'photo' : 'photos'} needed before the game can start`;
    if (players === 0) return ready;
    if (go) return 'Everyone is ready. Host, tap start';
    return everyoneReady ? 'Waiting for one more player' : 'The game starts when everyone is done';
  };
  const small = waitingFor();
  return (
    <Panel className="lobby-dock">
      <div style={{ fontSize: 44 }}>{big()}</div>
      <div className={go ? 'green' : 'ice'} style={{ fontSize: small.length > 60 ? 28 : 34, marginTop: 6 }}>
        {small}
      </div>
    </Panel>
  );
}
