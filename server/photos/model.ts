/** The CLIP picture model: fetching it once, and comparing photos with sentences. */
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, readFileSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { Helper } from './helper.ts';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** OpenAI's CLIP, which says how well a picture and a sentence fit together. This exact file and no other. */
export const CLIP = {
  url: 'https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523/onnx/vision_model_quantized.onnx',
  bytes: 89_117_001,
  sha256: '583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299',
};

/** Still on its way, here, not to be had this time, or here on a computer that can't run it. */
export type ModelState = 'coming' | 'ready' | 'missing' | 'unable';

/** A download that says nothing for this long has failed. */
const SILENCE = 30_000;

/**
 * The picture model. It is fetched once, when sorting first runs, and kept in the models folder. Only that file ever
 * comes in, and nothing about any photo goes out. The game does without it until it is here, or until the next start if
 * it can't be had.
 */
export class PictureModel {
  private arrived: Promise<void> | null = null;
  private failed = false;
  private helper: Helper<number[]> | null = null;
  private readonly stopping = new AbortController();
  private readonly file: string;
  private readonly folder: string;

  constructor(modelsDir: string) {
    this.folder = modelsDir;
    this.file = join(modelsDir, 'clip-vit-base-patch32.onnx');
  }

  get state(): ModelState {
    if (this.failed) return 'missing';
    if (this.helper?.works === false) return 'unable';
    return this.helper ? 'ready' : 'coming';
  }

  /** It has said itself that it can't work on this computer. */
  get refused(): boolean {
    return !!this.helper?.refused;
  }

  /** Settles when the model is here and running, or clearly won't be. */
  prepare(): Promise<void> {
    return (this.arrived ??= this.fetch().then(
      () => {
        if (this.stopping.signal.aborted) {
          this.failed = true;
          return;
        }
        this.helper = new Helper([process.execPath, join(ROOT, 'server/photos/clip.ts'), this.file]);
        return this.helper.wake();
      },
      () => {
        this.failed = true;
      },
    ));
  }

  /** What a photo looks like to the model, or null without it. */
  async look(photo: Buffer): Promise<number[] | null> {
    const numbers = await this.helper?.look(photo);
    return numbers?.length === 512 && numbers.every((n) => Number.isFinite(n)) ? numbers : null;
  }

  private async fetch(): Promise<void> {
    const { url, bytes, sha256 } = CLIP;
    if ((await fingerprint(this.file).catch(() => null)) === sha256) return;

    await mkdir(this.folder, { recursive: true });
    const part = `${this.file}.part`;
    const quiet = new AbortController();
    let timer = setTimeout(() => quiet.abort(), SILENCE);
    try {
      const signal = AbortSignal.any([this.stopping.signal, quiet.signal]);
      const res = await fetch(url, { signal });
      if (!res.ok || !res.body) throw new Error('The picture model could not be fetched');
      const got = createHash('sha256');
      let size = 0;
      await pipeline(
        res.body,
        async function* (pieces: AsyncIterable<Uint8Array>) {
          for await (const piece of pieces) {
            clearTimeout(timer);
            timer = setTimeout(() => quiet.abort(), SILENCE);
            if ((size += piece.length) > bytes) break;
            got.update(piece);
            yield piece;
          }
        },
        createWriteStream(part),
        { signal },
      );
      if (got.digest('hex') !== sha256) throw new Error('The picture model did not arrive in one piece');
      await rename(part, this.file);
    } finally {
      clearTimeout(timer);
      await rm(part, { force: true });
    }
  }

  stop(): void {
    this.stopping.abort();
    this.helper?.stop();
  }
}

async function fingerprint(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const piece of createReadStream(file)) hash.update(piece);
  return hash.digest('hex');
}

type Prompt = { group: string; numbers: number[] };
let prompts: Record<string, Prompt[]> | null = null;

/** The sentences the model compares photos with, already turned into numbers with CLIP's text model. */
function sentences(set: string): Prompt[] {
  prompts ??= Object.fromEntries(
    Object.entries(
      JSON.parse(readFileSync(join(ROOT, 'assets/prompts.json'), 'utf8')) as Record<string, [string, string, string][]>,
    ).map(([name, list]) => [
      name,
      list.map(([group, , packed]) => ({
        group,
        numbers: unit(Array.from(new Int8Array(Buffer.from(packed, 'base64')))),
      })),
    ]),
  );
  return prompts[set]!;
}

function unit(numbers: number[]): number[] {
  const length = Math.hypot(...numbers);
  return numbers.map((n) => n / length);
}

/** How a photo divides over the groups of a set. The shares add up to 1. */
export function shares(photo: number[], set: 'clues' | 'safety'): Record<string, number> {
  const picture = unit(photo);
  const fits = sentences(set).map(({ group, numbers }) => ({
    group,
    fit: 100 * numbers.reduce((sum, n, i) => sum + n * picture[i]!, 0),
  }));
  const best = Math.max(...fits.map((f) => f.fit));
  const weights = fits.map(({ group, fit }) => ({ group, weight: Math.exp(fit - best) }));
  const all = weights.reduce((sum, w) => sum + w.weight, 0);
  const result: Record<string, number> = {};
  for (const { group, weight } of weights) result[group] = (result[group] ?? 0) + weight / all;
  return result;
}
