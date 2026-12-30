import { expect, test } from 'vitest';
import { scale, stealPlan } from '../client/src/tv/Steal.tsx';
import { photoHole, seat, Sprite } from '../client/src/ui/scene.tsx';

const SHAPES = [[900, 600], [900, 675], [600, 900], [675, 900], [1600, 900], [900, 1600], [3000, 800], [800, 3000]] as const;

test('a thief is never half behind the photo where it stops, whoever robs whom', () => {
  // On the way across it slides behind the photo, never in front: .photo-bear lies over the cubs.
  for (const players of [2, 4, 8]) for (let thief = 0; thief < players; thief++) for (let from = 0; from < players; from++) {
    if (thief === from) continue;
    const home = seat(thief, players), half = Sprite.size('cub-champ').w * scale(home) / 2;
    for (const { points } of stealPlan(home, [seat(from, players)]).legs) for (const [width, height] of SHAPES) {
      const hole = photoHole({ width, height }, players), { x } = points.at(-1)!;
      expect(x + half <= hole.left || x - half >= hole.left + hole.width, `${thief} robs ${from} of ${players}, photo ${width}x${height}`).toBe(true);
    }
  }
});

test('a photo of any shape stays clear of the names, the boxes and the join code', () => {
  for (const players of [2, 4, 5, 8]) for (const [width, height] of SHAPES) {
    const hole = photoHole({ width, height }, players), words = players > 4 ? 129 : 180;
    expect(hole.top).toBeGreaterThan(150);
    expect(hole.top + hole.height).toBeLessThan(868);
    for (let i = 0; i < players; i++) {
      const s = seat(i, players);
      expect(s.faces === 'right' ? s.x + words < hole.left : s.x - words > hole.left + hole.width).toBe(true);
      expect(s.y - (Sprite.size('cub-sit').h - 11) * scale(s)).toBeGreaterThanOrEqual(250);
    }
  }
  const { width, height } = photoHole({ width: 900, height: 600 }, 4);
  expect(width / height).toBeCloseTo(1.5, 2);
});

test('one steal takes about 1.5 seconds and three fit in the time the server gives', () => {
  expect(stealPlan(seat(2, 4), [seat(0, 4)]).totalMs).toBe(1500);
  expect(stealPlan(seat(2, 4), [seat(0, 4), seat(1, 4), seat(3, 4)]).totalMs).toBeLessThan(3600);
});
