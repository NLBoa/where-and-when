/** The answer to a photo: where and when it was, who got each box, and what it brought everyone. */
import { RULES } from '../../../shared/rules.ts';
import type { GameView, PartView, PlayerView } from '../../../shared/types.ts';
import { points, Panel, PartBox, TimerBar, useCountdown } from '../ui/index.tsx';
import { PhotoBear, PlayerCub, seat } from '../ui/scene.tsx';
import { useSure } from '../ui/hooks.ts';
import { fit } from './fit.ts';
import type { TvProps } from './Tv.tsx';
import './dock.css';

export function Answer({ game, live }: TvProps) {
  const { players, answer } = game;
  const time = useCountdown(answer ? live.local(answer.endsAt) : null, answer?.seconds ?? 0);
  const [sure, setSure] = useSure();
  if (!answer) return null;
  // Said with each button, so a late press can't reach the next photo.
  const on = game.photo ? { photoId: game.photo.id } : undefined;
  const solved = answer.solvedInLap ? `Solved in ${game.solo ? 'try' : 'lap'} ${answer.solvedInLap}` : 'Not solved';
  const goal = game.solo ? `${game.maxPhotos} photos` : `First to ${points(game.target)}`;
  return (
    <>
      {game.photo && <PhotoBear photo={game.photo} players={players.length} />}
      <Panel
        label={`Photo ${game.photoNumber} · ${solved} · ${goal}`}
        title={<Title text={answer.title} />}
        style={{ left: 36, top: 28 }}
      />
      {players.map((p, i) => (
        <PlayerCub
          key={p.id}
          {...seat(i, players.length)}
          hat={p.hat}
          name={p.name}
          score={points(p.score)}
          away={!p.connected}
          bubble={<Change {...p.delta} small={players.length > 4} />}
        />
      ))}
      <Panel className="dock">
        <div className="dock-row" style={{ display: 'grid', gridTemplateColumns: columns(game) }}>
          {game.parts.map((p) => (
            <PartBox key={p.key} part={p} note={note(p, game)} />
          ))}
        </div>
        <div className="dock-bar">
          {live.screen ? (
            <button
              type="button"
              className={`small ${sure ? 'sure' : ''}`}
              disabled={!live.connected}
              onClick={() => {
                if (!sure) return setSure(true);
                setSure(null);
                live.send({ type: 'host', action: 'never-again', on });
              }}
            >
              {sure ? 'SURE? TAP AGAIN' : 'NEVER SHOW AGAIN'}
            </button>
          ) : (
            <span>Next photo</span>
          )}
          <TimerBar share={time.share} label="Time to the next photo" />
          <span>{time.left}s</span>
          {live.screen && (
            <button
              type="button"
              className="small go"
              disabled={!live.connected}
              onClick={() => live.send({ type: 'host', action: 'next', on })}
            >
              NEXT
            </button>
          )}
        </div>
      </Panel>
    </>
  );
}

/** Stops short of mama bear's paw. A very long place puts the date on its own line. */
function Title({ text }: { text: string }) {
  const width = 710;
  const size = fit(text.length, width, 50, 0);
  if (size >= 40) return <span style={{ fontSize: size }}>{text}</span>;
  const lines = text.split(' · ');
  return (
    <div style={{ fontSize: fit(Math.max(...lines.map((l) => l.length)), width, 44), whiteSpace: 'nowrap' }}>
      {lines.map((l) => (
        <div key={l}>{l}</div>
      ))}
    </div>
  );
}

/** What this photo did to one player's score, over their cub. */
function Change({ gained, lost, stole, small }: PlayerView['delta'] & { small: boolean }) {
  return (
    <span style={lost && stole ? { fontSize: small ? 24 : 32 } : undefined}>
      <span className={gained ? 'green' : ''}>+{gained}</span>
      {lost > 0 && <span className="red"> lost {lost}</span>}
      {stole > 0 && <span className="gold"> stole {stole}</span>}
    </span>
  );
}

/** Whoever was close keeps those points. The box holds 17 characters, so a long name is cut; their cub has it in full. */
function note(part: PartView, { players, solo }: GameView) {
  if (solo && part.state !== 'solved') return part.by ? `close +${RULES.points[part.key].close}` : 'missed';
  const name = players.find((p) => p.id === part.by)?.name;
  if (part.state === 'solved' && !name) return 'came with city';
  if (!name || part.state === 'open') return 'nobody got it';
  if (part.state === 'solved') return `${name} +${part.worth}`;
  return `${name.length > 6 ? `${name.slice(0, 5)}…` : name} close +${RULES.points[part.key].close}`;
}

/** Four equal boxes, unless a long place needs more room. The small line always fits; a very long value ends in dots, and the title has it in full. */
function columns(game: GameView) {
  const { parts } = game;
  if (parts.every((p) => (p.value?.length ?? 0) <= 10)) return `repeat(${parts.length}, minmax(0, 1fr))`;
  return parts
    .map((p) => {
      const line = 34 + note(p, game).length * 9.6;
      return `minmax(${line}px, ${Math.max(line, 36 + (p.value?.length ?? 0) * 16)}fr)`;
    })
    .join(' ');
}
