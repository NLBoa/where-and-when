/** Measures sharpness and brightness, and tells whether two pictures look the same. */
import sharp from 'sharp';

/** A named face, as fractions of the picture, so it fits any size of copy. */
export interface FaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Check {
  /** Upright, and no larger than the copy that is played with. */
  width: number;
  height: number;
  /** Of the sharpest large face, or of the sharpest parts of the picture when there is none. */
  sharpness: number;
  of: 'face' | 'picture';
  /** Average brightness from 0 to 255. */
  brightness: number;
  /** A 64-bit fingerprint of what the picture looks like, as hex. */
  looks: string;
}

/** Longest side of the copy that is played with. */
const LONGEST = 1600;
/**
 * Squares along each side, and which of them counts, from the sharpest down. A clear face before a soft background is a
 * sharp picture, and so is a hill under an empty sky.
 */
const SQUARES = 8;
const COUNTS = 4;

/** Below `held` a photo is held back, and below `doubt` a person decides. */
export const LIMITS = {
  /** Lower is blurrier. */
  face: { held: 18, doubt: 18 },
  /**
   * Sharp pictures gave 227 or more, most of them over 700. Blurred by 2 dots in 1024 the scenes gave 26 to 54, by 1.5
   * dots 56 to 136.
   */
  picture: { held: 60, doubt: 200 },
  brightness: { held: 38, doubt: 50 },
  /** Height of a face as a fraction of the picture's shorter side. A smaller one says little about sharpness. */
  faceSize: 0.07,
};

/** Measures a photo. Nothing about it leaves the computer. */
export async function checkPhoto(preview: Buffer, faces: FaceBox[]): Promise<Check> {
  // A small grey copy, turned the right way up, is enough to measure everything.
  const grey = await sharp(preview, { failOn: 'none' })
    .rotate()
    .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = grey.info;
  const px = new Uint8Array(width * height);
  for (let i = 0; i < px.length; i++) px[i] = grey.data[i * channels]!;

  let sum = 0;
  for (const v of px) sum += v;
  const brightness = sum / px.length;

  const large = faces.filter((f) => (f.h * height) / Math.min(width, height) >= LIMITS.faceSize);
  const side = 1 / SQUARES;
  const sharpness = large.length
    ? Math.max(...large.map((f) => detail(px, width, height, f)))
    : Array.from({ length: SQUARES ** 2 }, (_, i) =>
        detail(px, width, height, { x: (i % SQUARES) * side, y: Math.floor(i / SQUARES) * side, w: side, h: side }),
      ).sort((a, b) => b - a)[COUNTS - 1]!;

  const { autoOrient: full } = await sharp(preview, { failOn: 'none' }).metadata();
  const scale = Math.min(1, LONGEST / Math.max(full.width, full.height));
  return {
    width: Math.round(full.width * scale),
    height: Math.round(full.height * scale),
    sharpness,
    of: large.length ? 'face' : 'picture',
    brightness,
    looks: await looksOf(preview),
  };
}

/**
 * A 64-bit fingerprint of what a picture looks like, as hex. It hardly changes when the same picture is saved again,
 * also as another kind of file.
 */
export async function looksOf(preview: Buffer): Promise<string> {
  const tiny = await sharp(preview, { failOn: 'none' })
    .rotate()
    .greyscale()
    .resize(9, 8, { fit: 'fill', fastShrinkOnLoad: false })
    .raw()
    .toBuffer({ resolveWithObject: true });
  let bits = '';
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const at = (cx: number) => tiny.data[(y * 9 + cx) * tiny.info.channels]!;
      bits += at(x) > at(x + 1) ? '1' : '0';
    }
  return BigInt(`0b${bits}`).toString(16).padStart(16, '0');
}

/**
 * How much fine detail an area holds: the spread of a Laplacian filter, scaled by the area's own
 * contrast so that a soft-lit face is not mistaken for a blurry one.
 */
function detail(
  px: Uint8Array,
  width: number,
  height: number,
  area: { x: number; y: number; w: number; h: number },
): number {
  const x0 = Math.max(1, Math.floor(area.x * width));
  const y0 = Math.max(1, Math.floor(area.y * height));
  const x1 = Math.min(width - 1, Math.ceil((area.x + area.w) * width));
  const y1 = Math.min(height - 1, Math.ceil((area.y + area.h) * height));
  let n = 0;
  let sum = 0;
  let squares = 0;
  let light = 0;
  let lightSquares = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = y * width + x;
      const c = px[i]!;
      const v = 4 * c - px[i - 1]! - px[i + 1]! - px[i - width]! - px[i + width]!;
      n++;
      sum += v;
      squares += v * v;
      light += c;
      lightSquares += c * c;
    }
  if (n < 64) return 0;
  const spread = squares / n - (sum / n) ** 2;
  const contrast = Math.max(120, lightSquares / n - (light / n) ** 2);
  return (spread / contrast) * 1000;
}

/** A picture's looks as two numbers, which are quick to compare. */
export type Fingerprint = [number, number];

export function fingerprint(looks: string): Fingerprint {
  const hex = looks.padStart(16, '0');
  return [parseInt(hex.slice(0, 8), 16), parseInt(hex.slice(8), 16)];
}

/** Pictures that differ this little look the same to people. */
export const SAME_LOOK = 6;

/** How different two pictures look, from 0 (the same) to 64. */
export function lookDistance(a: Fingerprint, b: Fingerprint): number {
  return ones(a[0] ^ b[0]) + ones(a[1] ^ b[1]);
}

function ones(bits: number): number {
  let n = bits - ((bits >>> 1) & 0x55555555);
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return Math.imul((n + (n >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}
