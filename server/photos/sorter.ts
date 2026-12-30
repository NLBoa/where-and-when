import { clueScore } from './clues.ts';
import { checkPhoto, LIMITS, type Check, type FaceBox } from './quality.ts';
import { doubtOf, Eyes, type Doubt, type Seen, type SortingTools } from './screen.ts';

export { fingerprint, lookDistance, looksOf, SAME_LOOK, type FaceBox } from './quality.ts';

/** `day` is ISO local time, and `faces` are the named ones only. */
export interface PhotoFacts { day: string; dateTrusted: boolean; south: boolean; faces: FaceBox[] }

export interface Sorted {
  /** Upright, at most 1600 on the longest side, never enlarged. */
  width: number;
  height: number;
  /** 64-bit fingerprint, as hex. */
  looks: string;
  group: 'ready' | 'needs-person' | 'held';
  /** Short plain words for the library page. Null when ready. */
  reason: string | null;
  /** Held or doubted for what it shows, not for blur or darkness. */
  sensitive: boolean;
  /** 1 to 5. */
  clueScore: number;
  /** 0 to 2, for choosing the best of near-identical pictures. */
  worth: number;
  /** False when a tool that should work didn't answer, so it is worth looking again next time. */
  complete: boolean;
}

export interface Sorter {
  /** Throws only if the picture can't be read. */
  sort(preview: Buffer, facts: PhotoFacts): Promise<Sorted>;
  /** Goes up when the rules change or a better tool becomes available, so photos are looked at again. */
  readonly version: number;
  readonly tools: SortingTools;
  /** Settles when the picture model is here or won't be. */
  prepare(): Promise<void>;
  stop(): void;
}

/** Raise this when the rules or limits change, and every photo is sorted again. */
const RULES_VERSION = 1;

const SHOWS: Record<Doubt, string> = {
  paper: 'may be a document or screen', hospital: 'may show a hospital', grave: 'may show a grave or memorial',
  bare: 'may show bare skin', bathroom: 'may show a bathroom', smoke: 'may show smoking or drinking',
};

type Verdict = Pick<Sorted, 'group' | 'reason' | 'sensitive'>;

/** What to do with a photo. `checked` is false when nobody could say whether it is fine to show. */
export function judge(check: Pick<Check, 'sharpness' | 'of' | 'brightness'>, seen: Seen | null, checked: boolean, dateTrusted: boolean): Verdict {
  const doubt = seen && doubtOf(seen);
  const sensitive = !!doubt;
  const { sharpness, brightness } = check;
  const blur = LIMITS[check.of];
  const held = (reason: string): Verdict => ({ group: 'held', reason, sensitive });
  const ask = (reason: string): Verdict => ({ group: 'needs-person', reason, sensitive });

  if (doubt?.sure) return held(SHOWS[doubt.why]);
  if (brightness < LIMITS.brightness.held) return held('too dark');
  if (sharpness < blur.held) return held(check.of === 'face' ? 'a blurry face' : 'blurry');
  if (doubt) return ask(SHOWS[doubt.why]);
  // Apple's labels miss four in ten photos of bare skin, so without the picture model nothing is ever ready.
  if (!checked) return ask('the AI couldn’t check it');
  if (!dateTrusted) return ask('the date may be wrong');
  if (brightness < LIMITS.brightness.doubt) return ask('a little dark');
  if (sharpness < blur.doubt) return ask('a little blurry');
  return { group: 'ready', reason: null, sensitive };
}

/** Sharpness counts most, then how pleasing it is, how well it gives away the place, and how well the faces came out. */
function worthOf(check: Check, seen: Seen | null, clue: number): number {
  const sharp = Math.min(1, check.sharpness / (check.of === 'face' ? 120 : 1000));
  const faces = seen?.faces ?? [];
  const caught = faces.reduce((sum, f) => sum + f.quality, 0) / (faces.length || 1);
  return sharp * 0.6 + (((seen?.beauty ?? 0) + 1) / 2) * 0.6 + ((clue - 1) / 4) * 0.5 + caught * 0.3;
}

/** Looks at photos with CLIP, and on a Mac with Apple's Vision too. Both run here, and no photo leaves this computer. */
export class PhotoSorter implements Sorter {
  private readonly eyes: Eyes;

  constructor(modelsDir: string) {
    this.eyes = new Eyes(modelsDir);
  }

  get tools(): SortingTools {
    return this.eyes.tools;
  }

  get version(): number {
    const { vision, clip } = this.tools;
    return RULES_VERSION * 4 + 2 * Number(clip) + Number(vision);
  }

  prepare(): Promise<void> {
    return this.eyes.prepare();
  }

  async sort(preview: Buffer, facts: PhotoFacts): Promise<Sorted> {
    const check = await checkPhoto(preview, facts.faces);
    // Also when it is too dark or blurry: a person may still open it, and should know what it shows.
    const { seen, complete } = await this.eyes.look(preview);
    const clue = clueScore(seen, facts);
    return {
      width: check.width, height: check.height, looks: check.looks,
      ...judge(check, seen, complete && !!seen?.safety, facts.dateTrusted),
      clueScore: clue, worth: worthOf(check, seen, clue), complete,
    };
  }

  stop(): void {
    this.eyes.stop();
  }
}

/** For the painted sample photos. There is nothing to find out about what they show, so only blur, darkness and size are measured. */
export class SampleSorter implements Sorter {
  readonly version = RULES_VERSION;
  readonly tools: SortingTools = { vision: null, clip: false };

  async sort(preview: Buffer, facts: PhotoFacts): Promise<Sorted> {
    const check = await checkPhoto(preview, facts.faces);
    // Made up, but always the same for the same picture.
    const clue = 1 + Number(BigInt(`0x${check.looks}`) % 5n);
    return {
      width: check.width, height: check.height, looks: check.looks,
      ...judge(check, null, true, facts.dateTrusted),
      clueScore: clue, worth: worthOf(check, null, clue), complete: true,
    };
  }

  prepare(): Promise<void> {
    return Promise.resolve();
  }

  stop(): void {}
}
