/** A new photo: big in the middle while everyone takes a look, before it shrinks into the frame. */
import { useEffect, useState } from 'react';
import { RULES } from '../../../shared/rules.ts';
import { Panel, useCountdown } from '../ui/index.tsx';
import { PhotoBear, photoHole } from '../ui/scene.tsx';
import { whyLast } from './order.ts';
import type { TvProps } from './Tv.tsx';
import './reveal.css';

/** The whole photo, then it shrinks into the frame. The server moves on to guessing RULES.shrinkMs after the countdown. */
export function Reveal({ game, live }: TvProps) {
  const { left } = useCountdown(game.revealEndsAt === null ? null : live.local(game.revealEndsAt), RULES.revealSeconds);
  const url = game.photo?.url;
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState({ url, times: 0 });
  const loaded = !!url && loadedUrl === url;
  const tries = failed.url === url ? failed.times : 0;
  // Ask again a second after it fails. The new key makes a new <img>.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!tries) return;
    const t = setTimeout(() => setAttempt((n) => n + 1), 1000);
    return () => clearTimeout(t);
  }, [tries, url]);
  const shrinking = left <= 0;
  const first = game.players.find((p) => p.id === game.firstPlayerId);
  return (
    <>
      {game.photo && <PhotoBear photo={game.photo} players={game.players.length} empty />}
      {url && (
        <img
          key={`${url} ${attempt}`}
          className={`reveal-photo ${loaded ? '' : 'loading'}`}
          src={url}
          alt=""
          onLoad={() => setLoadedUrl(url)}
          onError={() => setFailed({ url, times: tries + 1 })}
          style={
            shrinking
              ? { ...photoHole(game.photo!, game.players.length), background: 'var(--background)' }
              : { left: 0, top: 0, width: 1920, height: 1080 }
          }
        />
      )}
      {(!shrinking || !loaded) && (
        <Panel
          label={`Photo ${game.photoNumber}`}
          title={loaded ? 'Take a good look' : tries ? 'Still fetching the photo…' : 'Fetching the photo…'}
          style={{ left: 36, top: 28 }}
        />
      )}
      {!shrinking && (
        <>
          {first && !game.solo && (
            <Panel
              title={
                <>
                  <span className="green">{first.name}</span> goes first
                </>
              }
              style={{ left: 36, bottom: 36 }}
            >
              {whyLast(game) && <div className="why-last">{whyLast(game)}</div>}
            </Panel>
          )}
          {loaded && (
            <Panel className="reveal-count green" style={{ right: 36, bottom: 36 }}>
              {left}
            </Panel>
          )}
        </>
      )}
    </>
  );
}
