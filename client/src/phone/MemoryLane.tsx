/** After a game: all its photos, big, to look back at and to save. */
import { useEffect, useState } from 'react';
import type { Memory } from '../../../shared/types.ts';
import { demoName } from '../live.ts';
import { BigButton } from '../ui/index.tsx';
import './memory-lane.css';

/**
 * An iPhone puts a downloaded photo in Files, and only offers its share sheet to pages with https, which the game doesn't have.
 * Holding a photo does save it to Photos. An iPad says it is a Mac, but a Mac has no touch screen.
 */
export const savesByHolding = ({ userAgent, maxTouchPoints }: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>) =>
  /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);

/** Every photo of the game that just ended, to look at and keep. */
export function MemoryLane({ memories, onBack }: { memories: Memory[]; onBack(): void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const holding = savesByHolding(navigator);
  const open = memories.find((m) => m.photo.id === openId);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <main className="phone lane">
      <h1>Memory Lane</h1>
      <div className="say">
        {memories.length === 1 ? 'The photo' : `The ${memories.length} photos`} from this game.
        {holding ? ' Tap one to save it.' : ''}
      </div>
      {memories.map(({ photo, title }) => (
        <figure key={photo.id}>
          <button
            type="button"
            className="wood"
            style={{ aspectRatio: `${photo.width} / ${photo.height}` }}
            aria-label={`Open ${title}`}
            onClick={() => setOpenId(photo.id)}
          >
            <img src={photo.url} alt="" loading="lazy" draggable={false} />
          </button>
          <figcaption>{title}</figcaption>
          {holding ? (
            <button type="button" className="keep" onClick={() => setOpenId(photo.id)}>
              SAVE PHOTO
            </button>
          ) : (
            <a className="keep" href={full(photo.id, photo.url, true)} download>
              DOWNLOAD
            </a>
          )}
        </figure>
      ))}
      <div className="foot">
        <BigButton quiet onClick={onBack}>
          BACK
        </BigButton>
      </div>
      {open && <Viewer key={open.photo.id} memory={open} holding={holding} onClose={() => setOpenId(null)} />}
    </main>
  );
}

/** Where the full-size picture is. `save` makes the browser download it. The demo only has its `sample`. */
const full = (id: string, sample: string, save = false) =>
  demoName() ? sample : `/img/${id}/full${save ? '?save' : ''}`;

/** Holding a picture saves the one on screen, so an iPhone gets the full-size one here as soon as it has arrived. */
function Viewer({ memory: { photo, title }, holding, onClose }: { memory: Memory; holding: boolean; onClose(): void }) {
  const [state, setState] = useState<'getting' | 'full' | 'small'>(holding ? 'getting' : 'small');
  const src = full(photo.id, photo.url);
  useEffect(() => {
    if (!holding) return;
    const image = new Image();
    image.onload = () => setState('full');
    image.onerror = () => setState('small');
    image.src = src;
    return () => {
      image.onload = image.onerror = null;
    };
  }, [src, holding]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    addEventListener('keydown', escape);
    return () => removeEventListener('keydown', escape);
  }, [onClose]);
  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-label={title}>
      <div className="say" role="status">
        {!holding ? title : state === 'getting' ? 'Getting the photo…' : 'Hold the photo, then pick Save to Photos.'}
      </div>
      <img src={state === 'full' ? src : photo.url} alt={title} />
      <div className="row">
        {!holding && (
          <a className="keep" href={full(photo.id, photo.url, true)} download>
            DOWNLOAD
          </a>
        )}
        <button type="button" className="keep quiet" autoFocus onClick={onClose}>
          CLOSE
        </button>
      </div>
    </div>
  );
}
