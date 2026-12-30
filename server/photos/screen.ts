import { join } from 'node:path';
import sharp from 'sharp';
import { Helper } from './helper.ts';
import { PictureModel, ROOT, shares } from './model.ts';

/** What the Mac makes of a photo. */
export interface Seen {
  /** From -1 to 1, higher is more pleasing. */
  beauty: number;
  /** True for screenshots, receipts and other pictures people only take to remember something. */
  utility: boolean;
  /** Things in the picture, each with how sure the Mac is, from 0 to 1. */
  labels: Record<string, number>;
  faces: { quality: number; height: number }[];
  /** False when only the picture model had a look. Then the four above say nothing. */
  mac?: boolean;
  /** What the picture model takes the photo for: a share from 0 to 1 for each kind of doubt. Missing when the model isn't there. */
  safety?: Record<string, number>;
  /** The same for what the photo gives away. See clues.ts. */
  clues?: Record<string, number>;
}

export type Doubt = 'paper' | 'hospital' | 'grave' | 'bare' | 'bathroom' | 'smoke';

/**
 * What keeps a photo from the players. For each doubt: the picture model's share that makes it unsure and the share that sets it aside,
 * then the labels of Apple's Vision that say the same thing, and how sure those must be.
 * Tuned on half of about 1,070 freely licensed photographs and tried on the other half.
 */
const WATCH: [Doubt, number, number, string[], number, number][] = [
  ['bare', 0.3, 0.75, ['swimsuit'], 0.1, 0.9],
  ['hospital', 0.45, 0.85, ['hospital'], 0.1, 0.5],
  ['grave', 0.25, 0.6, ['grave'], 0.1, 0.3],
  ['paper', 0.3, 0.7, ['document', 'printed_page', 'handwriting', 'receipt', 'passport', 'screenshot'], 0.2, 0.6],
  ['bathroom', 0.25, 0.6, ['bathroom', 'toilet_seat', 'bath'], 0.1, 0.4],
  ['smoke', 0.4, 0.85, ['smoking_item', 'cigar'], 0.1, 0.5],
];

/**
 * Where the picture model turns unsure when it looks alone. With the limits above it let through one photo in twelve that Apple's Vision
 * has a doubt about, nearly all of them papers and bare skin. With these, about as many photos go to a person as when both look.
 */
const UNSURE_ALONE: Partial<Record<Doubt, number>> = { bare: 0.15, paper: 0.15 };

/** What speaks against showing a photo, and whether that is sure enough to hold it back. Null when nothing does. */
export function doubtOf(seen: Seen): { why: Doubt; sure: boolean } | null {
  let doubt: Doubt | null = null;
  for (const [why, unsureTogether, aside, labels, someLabel, sureLabel] of WATCH) {
    const unsure = seen.mac === false ? UNSURE_ALONE[why] ?? unsureTogether : unsureTogether;
    const share = seen.safety?.[why] ?? 0;
    const label = Math.max(0, ...labels.map((l) => seen.labels[l] ?? 0));
    if (share >= aside || label >= sureLabel) return { why, sure: true };
    if (share >= unsure || label >= someLabel) doubt ??= why;
  }
  if (seen.mac !== false) {
    // A white coat is a doctor's, a cook's or a costume.
    if ((seen.labels.lab_coat ?? 0) >= 0.1) doubt ??= 'hospital';
    if (seen.utility) doubt ??= 'paper';
  }
  return doubt && { why: doubt, sure: false };
}

/** Which tools look at photos here. `vision` is null where there is no Apple Vision to begin with, and false when it is there but fails. */
export interface SortingTools { vision: boolean | null; clip: boolean }

/** A fresh helper now and then keeps its memory small. */
const PER_HELPER = 200;

/**
 * Two of Apple's helpers side by side, and the picture model next to them. More would be faster still, but the game runs on this Mac too.
 * Before macOS 15, and on any other system, the picture model looks alone.
 */
export class Eyes {
  private readonly helpers = process.platform !== 'darwin' ? []
    : [1, 2].map(() => new Helper<Seen>(['/usr/bin/osascript', '-l', 'JavaScript', join(ROOT, 'server/photos/vision.js')], PER_HELPER));
  private readonly picture: PictureModel;
  private turn = 0;

  constructor(modelsDir: string) {
    this.picture = new PictureModel(modelsDir);
  }

  /** Apple's part that keeps falling over is not the same as a Mac without it. Then photos wait until the next start. */
  private get mac(): boolean {
    return this.helpers.length > 0 && !this.helpers.some((h) => h.refused);
  }

  get tools(): SortingTools {
    return { vision: this.mac ? this.helpers.some((h) => h.works) : null, clip: this.picture.state === 'ready' };
  }

  prepare(): Promise<void> {
    return this.picture.prepare();
  }

  /** What the tools saw, and whether every one that should work on this computer answered. */
  async look(photo: Buffer): Promise<{ seen: Seen | null; complete: boolean }> {
    const small = await sharp(photo, { failOn: 'none' }).rotate().resize(1024, 1024, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
    const able = this.helpers.filter((h) => h.works);
    const [apple, numbers] = await Promise.all([able.length ? able[this.turn++ % able.length]!.look(small) : null, this.picture.look(small)]);
    const idle = this.picture.refused || this.picture.state === 'coming' || this.picture.state === 'missing';
    const complete = (!!apple || !this.mac) && (!!numbers || idle);
    if (!apple && !numbers) return { seen: null, complete };
    const seen: Seen = apple ?? { beauty: 0, utility: false, labels: {}, faces: [], mac: false };
    return { seen: numbers ? { ...seen, safety: shares(numbers, 'safety'), clues: shares(numbers, 'clues') } : seen, complete };
  }

  stop(): void {
    this.helpers.forEach((h) => h.stop());
    this.picture.stop();
  }
}
