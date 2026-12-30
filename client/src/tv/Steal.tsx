/** A steal: the thief swims past everyone it took points from, and brings home a fish from each. */
import { useEffect, useRef, useState } from 'react';
import type { GuessResult, PlayerView } from '../../../shared/types.ts';
import { CUB_FEET, seat, Sprite, type Seat } from '../ui/scene.tsx';
import './steal.css';

interface Point {
  x: number;
  y: number;
}

interface Leg {
  points: Point[];
  start: number;
  ms: number;
}

const OUT = 600;
const NEXT = 500;
const HOME = 650;
const SNATCH = 250;
/** Between the left and right cubs a thief crosses mama's ice, behind her photo. */
const CROSSING = { left: { x: 480, y: 840 }, right: { x: 1440, y: 840 } };
export const scale = (s: Seat) => (s.small ? 4 : 6);
const inward = (s: Seat) => (s.x < 960 ? 1 : -1);
export const victimsOf = (r: GuessResult) => [...new Set(r.steals.map((s) => s.from))];

function route(a: Point, b: Point): Point[] {
  if (a.x < 960 === b.x < 960) return [a, b];
  return a.x < 960 ? [a, CROSSING.left, CROSSING.right, b] : [a, CROSSING.right, CROSSING.left, b];
}

/** Where the thief's feet go, and when. One trip visits everyone who was robbed. */
export function stealPlan(thief: Seat, victims: Seat[]) {
  const feet = (s: Seat): Point => ({ x: s.x, y: s.y + CUB_FEET * scale(s) });
  const beside = (s: Seat): Point => ({ x: s.x + inward(s) * 20 * scale(s), y: feet(s).y });
  const stops = [feet(thief), ...victims.map(beside), feet(thief)];
  const legs: Leg[] = [];
  let at = 0;
  for (let i = 1; i < stops.length; i++) {
    const ms = i === stops.length - 1 ? HOME : i === 1 ? OUT : NEXT;
    legs.push({ points: route(stops[i - 1]!, stops[i]!), start: at, ms });
    at += ms + SNATCH;
  }
  return { legs, snatchedAt: legs.slice(1).map((l) => l.start), totalMs: at - SNATCH };
}

export function planFor(result: GuessResult, players: PlayerView[]) {
  const at = (id: string) =>
    seat(
      players.findIndex((p) => p.id === id),
      players.length,
    );
  return stealPlan(
    at(result.playerId),
    victimsOf(result)
      .filter((id) => players.some((p) => p.id === id))
      .map(at),
  );
}

/** The thief slides over, snatches a fish from each cub it robbed and slides home. Its own seat stays empty meanwhile. */
export function Steal({ result, players }: { result: GuessResult; players: PlayerView[] }) {
  const thief = players.find((p) => p.id === result.playerId);
  const victims = victimsOf(result)
    .map((id) => players.findIndex((p) => p.id === id))
    .filter((i) => i >= 0)
    .map((i) => seat(i, players.length));
  const [plan] = useState(() => planFor(result, players));
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [step, setStep] = useState(still ? plan.legs.length : 0);
  const cub = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (still) return;
    const frames: Keyframe[] = [];
    for (const { points, start, ms } of plan.legs) {
      const lengths = points.map((p, i) => (i ? Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y) : 0));
      const all = lengths.reduce((a, b) => a + b, 0) || 1;
      let gone = 0;
      points.forEach((p, i) => {
        gone += lengths[i]!;
        frames.push({
          transform: `translate(${p.x}px, ${p.y}px)`,
          offset: (start + (ms * gone) / all) / plan.totalMs,
          easing:
            points.length === 2 ? 'ease-in-out' : i === 0 ? 'ease-in' : i === points.length - 2 ? 'ease-out' : 'linear',
        });
      });
    }
    frames.at(-1)!.offset = 1;
    const slide = cub.current!.animate(frames, { duration: plan.totalMs, fill: 'both' });
    const timers = [...plan.legs.slice(1).map((l) => l.start), plan.totalMs].map((ms, i) =>
      setTimeout(() => setStep(i + 1), ms),
    );
    return () => {
      slide.cancel();
      timers.forEach(clearTimeout);
    };
  }, [plan, still]);

  if (!thief || !victims.length) return null;
  const home = seat(players.indexOf(thief), players.length);
  const u = scale(home);
  const leg = plan.legs[step];
  const end = plan.legs.at(-1)!.points.at(-1)!;
  // At home it looks at mama again, like everyone else.
  const left = leg ? leg.points.at(-1)!.x < leg.points[0]!.x : home.faces === 'left';
  // Sitting down again, with the fish next to it, keeps its hat off the guess above.
  const pose = step > 0 && leg ? 'cub-champ' : 'cub-sit';
  return (
    <div className="steal" aria-hidden="true">
      {victims.map(
        (v, i) =>
          step <= i && (
            <div
              key={i}
              className="steal-fish"
              style={{ left: v.x + inward(v) * 17 * scale(v), top: v.y + 13 * scale(v) }}
            >
              <Sprite name="fish" x={-10} y={-20} u={scale(v) * 0.8} />
            </div>
          ),
      )}
      <div ref={cub} className="steal-cub" style={{ transform: `translate(${end.x}px, ${end.y}px)` }}>
        <div className={leg ? `sliding ${left ? 'to-left' : ''}` : ''}>
          <div className={left ? 'flip' : ''}>
            <CubSprite pose={pose} hat={thief.hat} u={u} />
            {!leg && <Sprite name="fish" x={7} y={-18} u={u * 0.8} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function CubSprite({ pose, hat, u }: { pose: 'cub-sit' | 'cub-champ'; hat: string; u: number }) {
  const s = Sprite.size(pose);
  return <Sprite name={pose} file={`${pose}-${hat}`} x={-s.w / 2} y={-s.h} u={u} />;
}
