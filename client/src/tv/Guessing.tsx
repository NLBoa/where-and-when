/** While a photo is guessed: whose turn it is, what they type, and how each guess turned out. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GuessResult, PlayerView } from '../../../shared/types.ts';
import { points, Panel, PartBox, TimerBar, useCountdown } from '../ui/index.tsx';
import { PhotoBear, PlayerCub, seat } from '../ui/scene.tsx';
import { planFor, Steal, victimsOf } from './Steal.tsx';
import { nextUp, place } from './order.ts';
import { playsHere, TurnDock } from '../one-screen/TurnDock.tsx';
import type { TvProps } from './Tv.tsx';
import './dock.css';

/** The color of each kind of result. */
const LOOK: Record<GuessResult['kind'], string> = {
  steal: 'gold',
  correct: 'green',
  close: 'gold',
  wrong: 'red',
  timeout: 'red',
};

export function Guessing({ game, live }: TvProps) {
  const { players, turn } = game;
  const upAt = players.findIndex((p) => p.id === turn?.playerId);
  // Only while everyone looks at it. Afterwards the scores are simply the scores.
  const result = turn?.status === 'result' ? game.result : null;
  const steal = result?.kind === 'steal' ? result : null;
  const sent = useLastTyping(turn?.status === 'typing' ? players[upAt] : undefined);

  /** What each cub says over its head. */
  const bubble = (p: PlayerView): ReactNode => {
    if (!p.connected) return 'dropped off';
    if (result) {
      const lost = lostBy(result, p.id);
      if (lost) return <span className="red">lost {lost}</span>;
      if (p.id === result.playerId) return <Outcome result={result} />;
    }
    if (p.id === turn?.playerId && turn.status === 'typing')
      return (
        <div className="typing">
          <div>
            {p.typing}
            <span className="cursor" />
          </div>
        </div>
      );
    if (p.id === turn?.playerId && turn.status === 'judging')
      return p.typing ?? (sent.current?.id === p.id ? sent.current.text : null) ?? '…';
    return p.lastGuess;
  };
  const lap = `${game.solo ? 'Try' : 'Lap'} ${game.lap} of ${game.laps}`;
  const goal = game.solo ? `${game.maxPhotos} photos` : `First to ${points(game.target)}`;
  return (
    <>
      {game.photo && (
        <PhotoBear
          photo={game.photo}
          players={players.length}
          facing={upAt < 0 ? 'center' : seat(upAt, players.length).x < 960 ? 'left' : 'right'}
        />
      )}
      <Panel
        label={`Photo ${game.photoNumber} · ${lap} · ${goal}`}
        title="Where and when was this?"
        style={{ left: 36, top: 28 }}
      />
      {players.map((p, i) => (
        <PlayerCub
          key={p.id}
          {...seat(i, players.length)}
          hat={p.hat}
          name={p.name}
          score={<Score key={result?.id} player={p} players={players} result={result} />}
          active={p.id === turn?.playerId}
          away={!p.connected}
          gone={steal?.playerId === p.id}
          tag={game.solo ? undefined : place(game, p.id)}
          bubble={bubble(p)}
        />
      ))}
      {steal && <Steal key={steal.id} result={steal} players={players} />}
      {turn && playsHere(live, turn.playerId) && !result && upAt >= 0 ? (
        <TurnDock
          key={`${game.photoNumber}-${game.lap}-${turn.playerId}`}
          game={game}
          live={live}
          up={players[upAt]!}
        />
      ) : (
        <Panel className="dock">
          <div className="dock-row">
            {game.parts.map((p) => (
              <div key={p.key} className={`dock-part ${result?.parts.some((x) => x.key === p.key) ? 'fresh' : ''}`}>
                <PartBox part={p} byName={players.find((x) => x.id === p.by)?.name} />
              </div>
            ))}
          </div>
          <DockBar game={game} live={live} result={result} />
        </Panel>
      )}
    </>
  );
}

/** The line under the boxes: how the guess went, or who is up and how long they have. */
function DockBar({ game, live, result }: TvProps & { result: GuessResult | null }) {
  const { players, turn } = game;
  const name = (id: string | null) => players.find((p) => p.id === id)?.name;
  const time = useCountdown(turn?.status === 'typing' ? live.local(turn.endsAt) : null, turn?.seconds ?? 0);

  if (result) {
    const next = live.screen && !game.solo ? nextUp(game) : null;
    return (
      <div className="dock-bar">
        <span className={`dock-result ${LOOK[result.kind]}`}>{headline(result, name)}</span>
        {result.gained > 0 && <span className="green">+{points(result.gained)}</span>}
        {next && <span className="ice">Next: {next}</span>}
      </div>
    );
  }
  if (!turn)
    return (
      <div className="dock-bar">
        <span>
          {players.some((p) => p.connected) ? 'Get ready…' : 'Everyone dropped off. Waiting for someone to come back'}
        </span>
      </div>
    );
  const who = <span className="green">{name(turn.playerId)}</span>;
  if (turn.status === 'judging')
    return (
      <div className="dock-bar">
        <span>
          {who} guessed. Judging
          <span className="dots" />
        </span>
      </div>
    );
  return (
    <div className="dock-bar">
      <span>
        {who} {game.solo ? 'can guess' : 'is up'}
      </span>
      {turn.status === 'typing' && (
        <>
          <TimerBar share={time.share} ending={time.left <= 5} label="Time left" />
          <span>{time.left}s</span>
        </>
      )}
    </div>
  );
}

/** What this player lost to the steals in it. */
const lostBy = (r: GuessResult, id: string) => r.steals.reduce((sum, s) => sum + (s.from === id ? s.points : 0), 0);

/** The result in the dock, for everyone. `name` turns a player's id into their name. */
function headline(r: GuessResult, name: (id: string) => string | undefined): string {
  if (r.kind !== 'steal') return r.text;
  const from = victimsOf(r).map((id) => name(id) ?? 'someone');
  const total = r.steals.reduce((sum, s) => sum + s.points, 0);
  return `${name(r.playerId)} stole ${total} from ${from.length > 2 ? `${from.length} players` : from.join(' and ')}!`;
}

/** The result in a few words, over the cub who guessed. */
function Outcome({ result: r }: { result: GuessResult }) {
  if (r.kind === 'timeout') return <span className="red">out of time</span>;
  if (r.kind === 'wrong') return <span className="red">not it</span>;
  if (r.kind === 'close') return <span className="gold">close!{r.gained > 0 && ` +${r.gained}`}</span>;
  const stole = r.steals.reduce((sum, s) => sum + s.points, 0);
  return (
    <>
      <span className="green">+{points(r.gained)}</span>
      {stole > 0 && <span className="gold"> stole {stole}</span>}
    </>
  );
}

/** The score already holds this result, so it counts up or down from what it was. A steal waits for the fish. */
function Score({ player, players, result }: { player: PlayerView; players: PlayerView[]; result: GuessResult | null }) {
  const change = !result ? 0 : player.id === result.playerId ? result.gained : -lostBy(result, player.id);
  const [shown, show] = useState(player.score - change);
  useEffect(() => {
    if (!change || matchMedia('(prefers-reduced-motion: reduce)').matches) return show(player.score);
    const plan = result!.kind === 'steal' ? planFor(result!, players) : null;
    let delay = 200;
    // The thief's points come when the fish are home, a victim's go when theirs is snatched.
    if (plan) delay = change > 0 ? plan.totalMs : (plan.snatchedAt[victimsOf(result!).indexOf(player.id)] ?? 0);
    const start = performance.now() + delay;
    let frame = requestAnimationFrame(function step(now) {
      const share = Math.min(1, Math.max(0, (now - start) / 600));
      show(Math.round((player.score - change * (1 - share)) / 10) * 10);
      if (share < 1) frame = requestAnimationFrame(step);
      else show(player.score);
    });
    return () => cancelAnimationFrame(frame);
    // One result, one count. `players` is new on every message and must not start it again.
  }, [player.score, change]);
  return points(shown);
}

/** The server clears `typing` as soon as a guess is sent, so its words are kept while the judge thinks. */
function useLastTyping(up: PlayerView | undefined) {
  const last = useRef<{ id: string; text: string | null }>(null);
  useEffect(() => {
    if (up) last.current = { id: up.id, text: up.typing };
  }, [up?.id, up?.typing]);
  return last;
}
