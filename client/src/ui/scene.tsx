/**
 * The arctic scene, mama bear and the cubs. Sprites are measured in art
 * pixels on a 320x180 picture. On the TV one art pixel is 6px, or 4px for cubs when more than four play.
 */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import art from '../art.json';
import type { HatId, PhotoView } from '../../../shared/types.ts';
import { Panel } from './index.tsx';
import './scene.css';

type SpriteName = keyof typeof art.sprites;
export type CubPose = 'sit' | 'cheer' | 'clap' | 'champ';
const U = 6;

/** One picture, placed by its art pixels. Without x and y it goes where the painting had it. */
export function Sprite({
  name,
  file,
  x,
  y,
  u = U,
  className = '',
}: {
  name: SpriteName;
  file?: string;
  x?: number;
  y?: number;
  u?: number;
  className?: string;
}) {
  const s = art.sprites[name];
  return (
    <img
      className={`sprite ${className}`}
      src={`/art/${file ?? name}.png`}
      alt=""
      draggable={false}
      style={{ left: (x ?? s.x) * u, top: (y ?? s.y) * u, width: s.w * u, height: s.h * u }}
    />
  );
}

/** In art pixels. */
Sprite.size = (name: SpriteName) => art.sprites[name];

export function ArcticScene({
  variant = 'game',
  children,
}: {
  variant?: 'game' | 'celebration';
  children?: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const k = Math.min(innerWidth / 1920, innerHeight / 1080);
      stage.current!.style.transform = `scale(${k}) translate(-50%, -50%)`;
    };
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, []);
  return (
    <div className="stage-room">
      <div className="stage" ref={stage}>
        <Snow confetti={variant === 'celebration'} />
        {children}
      </div>
    </div>
  );
}

function Snow({ confetti }: { confetti: boolean }) {
  const flakes = useMemo(
    () =>
      Array.from({ length: confetti ? 70 : 46 }, (_, i) => {
        const r = (n: number) => ((Math.sin(i * 91.7 + n * 13.3) + 1) * 4999) % 1;
        const colour = confetti && i % 3 ? ['#ef4a4a', '#ffc857', '#4fe3a1', '#5fb4f0'][i % 4] : undefined;
        return (
          <i
            key={i}
            style={{
              left: `${r(1) * 104}%`,
              animationDuration: `${9 + r(2) * 12}s`,
              animationDelay: `${-r(3) * 21}s`,
              opacity: 0.4 + r(4) * 0.6,
              background: colour,
              width: colour ? 10 : undefined,
            }}
          />
        );
      }),
    [confetti],
  );
  return <div className={`snow ${confetti ? 'confetti' : ''}`}>{flakes}</div>;
}

/** The hole in her frame on the 1920x1080 stage. */
const FRAME_HOLE = { left: art.hole.x * U, top: art.hole.y * U, width: art.hole.w * U, height: art.hole.h * U };

/** All of mama, holding a small frame: the lobby and its code. */
export function MamaBear({ children }: { children?: ReactNode }) {
  return (
    <>
      <Sprite name="mama-rings" />
      <Sprite name="mama" />
      <div className="scan" />
      <div className="hole" style={FRAME_HOLE}>
        {children}
      </div>
    </>
  );
}

/** Mama while there is a photo: her head and paws over a frame that has the photo's own shape, as big as the cubs allow. */
const PEEK = 4;
const WOOD = 7 * PEEK;
const HEAD = 37 * PEEK;
/** The frame rests here on her floe. A tall photo starts right under her head and reaches down to the dock. */
const REST = 815;
const TOP = HEAD + 8;
const LOWEST = 860;

/** Where the photo goes on the 1920x1080 stage. It shrinks to exactly here. */
export function photoHole({ width, height }: Pick<PhotoView, 'width' | 'height'>, players: number) {
  const maxW = (players > 4 ? 840 : 1040) - 2 * WOOD;
  const maxH = LOWEST - TOP - 2 * WOOD;
  const k = Math.min(maxW / width, maxH / height);
  // Room for her head and paws, even over a sliver of a photo.
  const w = Math.max(320, Math.round(width * k));
  const h = Math.max(200, Math.round(height * k));
  return { left: 960 - w / 2, top: Math.max(TOP, REST - h - 2 * WOOD) + WOOD, width: w, height: h };
}

/** `empty` leaves the photo out, for when it is still on its way into the frame. */
export function PhotoBear({
  photo,
  players,
  facing = 'center',
  empty,
}: {
  photo: PhotoView;
  players: number;
  facing?: 'left' | 'center' | 'right';
  empty?: boolean;
}) {
  const hole = photoHole(photo, players);
  const top = hole.top - WOOD;
  const paw = art.sprites['mama-paw'];
  const head = art.sprites.mama;
  return (
    <>
      <Sprite name="mama-rings" />
      <Sprite name="mama-floe" />
      <div className="scan" />
      <div className="photo-bear">
        <div className="peek" style={{ left: 960, top: top - HEAD }}>
          <Sprite name={facing === 'center' ? 'mama' : `mama-${facing}`} x={head.x - 160} y={0} u={PEEK} />
        </div>
        <div
          className="frame"
          style={{
            left: hole.left - WOOD,
            top,
            width: hole.width + 2 * WOOD,
            height: hole.height + 2 * WOOD,
            borderWidth: WOOD,
          }}
        />
        <div className="hole" style={hole}>
          {!empty && <img src={photo.url} alt="" />}
        </div>
        {[-1, 1].map((side) => (
          <div
            key={side}
            className={`paw ${side > 0 ? 'flip' : ''}`}
            style={{ left: 960 + side * 116, top: top - 5 * PEEK }}
          >
            <Sprite name="mama-paw" x={-paw.w / 2} y={0} u={PEEK} />
          </div>
        ))}
      </div>
    </>
  );
}

export const CheeringMama = () => <Sprite name="mama-cheer" />;

/** Where each cub's floe sits: its middle, and the row its far edge starts on. In joining order.
 * They keep to the sides, so the photo gets the middle. The top right corner, down to y=250, is for the code to join again. */
const FOUR = [
  [40, 71],
  [280, 69],
  [280, 133],
  [40, 135],
] as const;

const EIGHT = [
  [23, 63],
  [297, 63],
  [297, 137],
  [23, 137],
  [66, 58],
  [254, 58],
  [254, 108],
  [66, 108],
] as const;

export interface Seat {
  x: number;
  y: number;
  small: boolean;
  faces: 'left' | 'right';
}

/** A cub's feet are this many art pixels below the floe's far edge. */
export const CUB_FEET = 11;

export function seat(index: number, players: number): Seat {
  const small = players > 4;
  const [x, y] = (small ? EIGHT : FOUR)[index % (small ? 8 : 4)]!;
  return { x: x * U, y: y * U, small, faces: x < 160 ? 'right' : 'left' };
}

export interface CubProps {
  x: number;
  y: number;
  hat: HatId;
  name?: string;
  score?: ReactNode;
  bubble?: ReactNode;
  pose?: CubPose;
  faces?: 'left' | 'right';
  small?: boolean;
  active?: boolean;
  away?: boolean;
  /** On the front of the floe: when this player is up. */
  tag?: string | null;
  /** False on the podium. */
  floe?: boolean;
  /** The floe is empty: this cub is out stealing a fish. */
  gone?: boolean;
  /** Waddle in from the side of the screen after this many ms. Read once, when the cub first appears. */
  waddleIn?: number;
}

/** (x, y) is the middle of the floe's far edge, or the spot between the cub's feet without a floe. */
export function PlayerCub({
  x,
  y,
  hat,
  name,
  score,
  bubble,
  pose = 'sit',
  faces = 'right',
  small,
  active,
  away,
  tag,
  floe = true,
  gone,
  waddleIn,
}: CubProps) {
  const u = small ? 4 : U;
  const f = art.sprites.floe;
  const c = art.sprites[`cub-${pose}`];
  const rings = art.sprites['floe-rings'];
  const [walk] = useState(waddleIn);
  const start = x < 960 ? -x - 120 : 1920 - x + 120;
  const walking = walk !== undefined && ({ '--start': `${start}px`, '--wait': `${walk}ms` } as React.CSSProperties);
  return (
    <div
      className={`cub ${small ? 'small' : ''} ${active ? 'glow' : ''} ${away ? 'away' : ''} ${walking ? 'arriving' : ''}`}
      style={{ left: x, top: y, ...walking }}
    >
      {walking &&
        [0.36, 0.56, 0.76].map((far) => (
          <div key={far} className="stone" style={{ left: start * far, top: CUB_FEET * u }}>
            <Sprite name="floe" x={-f.w / 2} y={-8} u={2} />
          </div>
        ))}
      {floe && <Sprite name="floe-rings" x={-rings.w / 2} y={9} u={u} className="rings" />}
      {floe && <Sprite name={active ? 'floe-glow' : 'floe'} x={-f.w / 2} y={0} u={u} className="floe" />}
      {!gone && (
        <div className="walk">
          <div className="sway" style={{ transformOrigin: `0 ${floe ? CUB_FEET * u : 0}px` }}>
            <div className={faces === 'left' ? 'flip' : ''}>
              <Sprite
                name={`cub-${pose}`}
                file={`cub-${pose}-${hat}`}
                x={-c.w / 2}
                y={(floe ? CUB_FEET : 0) - c.h}
                u={u}
              />
            </div>
          </div>
        </div>
      )}
      {tag && (
        <div className={`tag ${tag.length > 4 ? 'gold' : ''}`} style={{ top: 13 * u }}>
          <span>{tag}</span>
        </div>
      )}
      {name && (
        <div className="words" style={{ top: (floe ? 20 : 8) * u }}>
          <div className="name">
            {name} {score !== undefined && <span>{score}</span>}
          </div>
          {bubble && <GuessBubble>{bubble}</GuessBubble>}
        </div>
      )}
    </div>
  );
}

/** Two lines at most. A long guess gets smaller letters, so its date still shows. */
export function GuessBubble({ children }: { children: ReactNode }) {
  return (
    <Panel className={`bubble ${typeof children === 'string' && children.length > 36 ? 'long' : ''}`}>
      <div className="lines">{children}</div>
    </Panel>
  );
}
