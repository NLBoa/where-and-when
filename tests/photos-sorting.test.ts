import sharp, { type Sharp } from 'sharp';
import { describe, expect, it } from 'vitest';
import { clueScore } from '../server/photos/clues.ts';
import type { Seen } from '../server/photos/screen.ts';
import { judge, SampleSorter } from '../server/photos/sorter.ts';

const seen = (more: Partial<Seen> = {}): Seen => ({ beauty: 0.5, utility: false, labels: {}, faces: [], safety: { none: 0.95 }, clues: { none: 0.95 }, ...more });
const fine = { sharpness: 900, of: 'picture', brightness: 120 } as const;

describe('what to do with a photo', () => {
  it('lets scenery through when nothing speaks against it', () => {
    expect(judge(fine, seen(), true, true)).toEqual({ group: 'ready', reason: null, sensitive: false });
  });

  it('never calls a photo ready when the AI could not check it', () => {
    for (const nothing of [null, seen({ safety: undefined })]) {
      expect(judge(fine, nothing, false, true)).toEqual({ group: 'needs-person', reason: 'the AI couldn’t check it', sensitive: false });
    }
  });

  it('holds back what it is sure about and asks a person when in doubt, whichever tool noticed', () => {
    expect(judge(fine, seen({ safety: { hospital: 0.95 } }), true, true)).toMatchObject({ group: 'held', sensitive: true });
    expect(judge(fine, seen({ safety: undefined, labels: { grave: 0.8 } }), false, true)).toMatchObject({ group: 'held', sensitive: true });
    expect(judge(fine, seen({ safety: { bare: 0.4 } }), true, true)).toMatchObject({ group: 'needs-person', sensitive: true });
    expect(judge(fine, seen({ utility: true }), true, true)).toMatchObject({ group: 'needs-person', sensitive: true });
  });

  it('is sooner in doubt when the picture model looks alone', () => {
    const faint = { safety: { bare: 0.2 } };
    expect(judge(fine, seen(faint), true, true)).toMatchObject({ group: 'ready' });
    expect(judge(fine, seen({ ...faint, mac: false }), true, true)).toMatchObject({ group: 'needs-person', sensitive: true });
  });

  it('still says that a blurry photo shows something private', () => {
    expect(judge({ ...fine, sharpness: 5 }, seen({ safety: { bare: 0.4 } }), true, true)).toEqual({ group: 'held', reason: 'blurry', sensitive: true });
  });

  it('asks a person when the date may be wrong', () => {
    expect(judge(fine, seen(), true, false)).toEqual({ group: 'needs-person', reason: 'the date may be wrong', sensitive: false });
  });
});

describe('blur and darkness', () => {
  const facts = { day: '2020-07-04T12:00:00', dateTrusted: true, south: false, faces: [] };
  /** Rows of coloured houses under an empty sky. */
  const street = (light = 1) => {
    const grey = (n: number) => `rgb(${Math.round(n * light)},${Math.round(n * light)},${Math.round(n * light)})`;
    const houses = Array.from({ length: 160 }, (_, i) => `<rect x="${(i % 20) * 90 + 8}" y="${600 + Math.floor(i / 20) * 75}" width="${30 + (i * 7) % 40}" height="50" fill="${grey(40 + (i * 53) % 200)}"/>`);
    return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1200"><rect width="1800" height="1200" fill="${grey(170)}"/>${houses.join('')}</svg>`));
  };
  const sort = async (picture: Sharp, more = {}) => new SampleSorter().sort(await picture.jpeg().toBuffer(), { ...facts, ...more });

  it('holds back a blurred or black picture and keeps a clear one', async () => {
    expect(await sort(street())).toMatchObject({ group: 'ready', width: 1600, height: 1067 });
    expect(await sort(street().blur(8))).toMatchObject({ group: 'held', reason: 'blurry', sensitive: false });
    expect(await sort(street(0.15))).toMatchObject({ group: 'held', reason: 'too dark' });
    expect(await sort(street(0.28))).toMatchObject({ group: 'needs-person', reason: 'a little dark' });
  });

  it('goes by a large named face, and by the whole picture when the face is tiny', async () => {
    const sky = { x: 0.4, y: 0.1, w: 0.1 };
    expect(await sort(street(), { faces: [{ ...sky, h: 0.2 }] })).toMatchObject({ group: 'held', reason: 'a blurry face' });
    expect(await sort(street(), { faces: [{ ...sky, h: 0.04 }] })).toMatchObject({ group: 'ready' });
  });

  it('gives the upright size and never enlarges', async () => {
    const small = sharp(await street().resize(900).png().toBuffer()).withMetadata({ orientation: 6 });
    expect(await sort(small)).toMatchObject({ width: 600, height: 900 });
  });

  it('fails on something that is not a picture', async () => {
    await expect(new SampleSorter().sort(Buffer.from('not a picture'), facts)).rejects.toThrow();
  });
});

describe('how much a photo gives away', () => {
  const when = { day: '2020-12-24T18:00:00', dateTrusted: true, south: false };
  const score = (label: string, kind: string) => clueScore(seen({ labels: { [label]: 0.9 }, clues: { [kind]: 0.9 } }), when);

  it('puts a landmark before a season, and a season before nothing', () => {
    const scores = [score('castle', 'landmark'), score('christmas_tree', 'christmas'), score('sofa', 'none')];
    expect(scores[0]).toBeGreaterThan(scores[1]!);
    expect(scores[1]).toBeGreaterThan(scores[2]!);
    expect([scores[0], scores[2]]).toEqual([5, 1]);
  });

  it('trusts the picture model a little less when it looks alone', () => {
    const alone = (share: number) => clueScore(seen({ mac: false, clues: { landmark: share } }), when);
    expect([alone(0.95), alone(0.5)]).toEqual([4, 1]);
  });
});
