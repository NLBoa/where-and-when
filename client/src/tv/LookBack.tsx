/** The TV's part of Memory Lane: the game's photos one after another, once everyone has seen the podium. */
import { useEffect, useState, type ReactNode } from 'react';
import type { Memory } from '../../../shared/types.ts';
import { Panel } from '../ui/index.tsx';
import { PhotoBear } from '../ui/scene.tsx';
import { fit } from './fit.ts';
import './look-back.css';

/** The podium has the screen first and between rounds. Then each photo gets its turn. */
const PODIUM_MS = 20_000;
const PHOTO_MS = 7000;

/** The photo to show now, or null while the podium is up. Goes around until the host does something. */
export function useLookBack(memories: Memory[]): (Memory & { number: number }) | null {
  const [at, setAt] = useState(-1);
  const count = memories.length;
  useEffect(() => {
    if (!count) return;
    const t = setTimeout(() => setAt((n) => (n + 1 < count ? n + 1 : -1)), at < 0 ? PODIUM_MS : PHOTO_MS);
    // So the next photo is there when its turn comes.
    const next = memories[at + 1];
    if (next) new Image().src = next.photo.url;
    return () => clearTimeout(t);
  }, [at, count]);
  const memory = memories[at];
  return memory ? { ...memory, number: at + 1 } : null;
}

export function LookBack({
  photo,
  title,
  number,
  total,
  children,
}: Memory & { number: number; total: number; /** In place of the line about phones. */ children?: ReactNode }) {
  return (
    <>
      <PhotoBear key={photo.id} photo={photo} players={0} />
      <Panel label="Memory Lane" title={`${number} of ${total}`} style={{ left: 36, top: 28 }} />
      {children ?? (
        <Panel style={{ right: 36, top: 28, fontSize: 40, textAlign: 'right' }}>
          Keep a photo?
          <div className="ice" style={{ fontSize: 32, marginTop: 6 }}>
            Memory Lane, on your phone
          </div>
        </Panel>
      )}
      <Panel className="look-back">
        <span style={{ fontSize: fit(title.length, 1240, 72) }}>{title}</span>
      </Panel>
    </>
  );
}
