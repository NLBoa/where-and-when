/** Paints the pictures of the sample album: painted people in front of painted scenery. */
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { seeded, type SamplePhoto, type Who } from './album.ts';

const ART = fileURLToPath(new URL('../../../assets/sample/', import.meta.url));
/** The three pictures the sample screens use too. */
const READY_MADE = fileURLToPath(new URL('../../../client/public/sample/', import.meta.url));

/** Where each painted person's face is, and how tall they stand next to the others. */
const PEOPLE: Record<
  Exclude<Who, 'stranger'>,
  { art: string; face: [x: number, y: number, w: number, h: number]; tall: number }
> = {
  dee: { art: 'odette', face: [0.4, 0.13, 0.16, 0.125], tall: 0.88 },
  gus: { art: 'walter', face: [0.41, 0.08, 0.16, 0.16], tall: 0.97 },
  ana: { art: 'ines', face: [0.42, 0.11, 0.14, 0.13], tall: 0.94 },
  ben: { art: 'bram', face: [0.42, 0.057, 0.14, 0.16], tall: 1.04 },
  ivy: { art: 'posy', face: [0.39, 0.14, 0.175, 0.145], tall: 0.78 },
  cam: { art: 'kit', face: [0.325, 0.2, 0.245, 0.18], tall: 0.62 },
};
/** Change this when the pictures change, so old copies are painted again. */
const STYLE = 1;
/** For the steps in between: packing them small would take most of the time. */
const LOOSE = { compressionLevel: 0 };
/** Width of a painted person's picture for each unit of height. */
const FIGURE_RATIO = 1328 / 1760;

export interface PlacedFace {
  who: Who;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
export interface Layout {
  width: number;
  height: number;
  figures: { who: Exclude<Who, 'stranger'>; left: number; top: number; height: number }[];
  faces: PlacedFace[];
}

/** Decides where everyone stands. The stand-in server reports faces from this same plan. */
export function layout(photo: SamplePhoto): Layout {
  if (photo.file) return { width: photo.file.width, height: photo.file.height, figures: [], faces: [] };
  const random = seeded(photo.seed);
  const tallPicture = photo.who.length <= 2 && random() < 0.35;
  const [width, height] = tallPicture ? [1080, 1440] : [1440, 1080];
  const who = photo.who.map((w) => (w === 'stranger' ? 'gus' : w));
  const close = photo.flaw === 'tiny' ? 0.16 : closeness(who.length);
  const step = Math.min(width / (who.length + 0.35), height * 0.5 * close);
  const start = (width - step * (who.length - 1)) / 2 + (random() - 0.5) * step * 0.3;
  const order = who.map((w, i) => ({ w, original: photo.who[i]! })).sort(() => random() - 0.5);
  const figures: Layout['figures'] = [];
  const faces: PlacedFace[] = [];
  order.forEach(({ w, original }, i) => {
    let h = Math.round(height * close * PEOPLE[w].tall * (0.97 + random() * 0.06));
    // Close groups are framed from the waist up, so everyone's head sits near one line.
    const top = Math.round(
      photo.flaw === 'tiny'
        ? height * 0.72
        : Math.max(height * 0.1 + (1.04 - PEOPLE[w].tall) * height * close * 0.62, height * 0.955 - h),
    );
    // Nobody loses just their shoes: they either stand fully in the picture or are framed higher up.
    const feet = (top + h) / height;
    if (feet > 0.97 && feet < 1.07) h = Math.round(height * 0.955 - top);
    else if (feet >= 1.07 && feet < 1.17) h = Math.round(height * 1.17 - top);
    const wide = Math.round(h * FIGURE_RATIO);
    const left = Math.round(start + step * i - wide / 2 + (photo.nudge ?? 0));
    figures.push({ who: w, left, top, height: h });
    const [fx, fy, fw, fh] = PEOPLE[w].face;
    faces.push({
      who: original,
      x1: left + fx * wide,
      y1: top + fy * h,
      x2: left + (fx + fw) * wide,
      y2: top + (fy + fh) * h,
    });
  });
  return {
    width,
    height,
    figures,
    faces: faces.map((f) => ({
      who: f.who,
      x1: Math.round(f.x1),
      y1: Math.round(f.y1),
      x2: Math.round(f.x2),
      y2: Math.round(f.y2),
    })),
  };
}

/** How tall people are next to the picture: the more there are, the further back they stand. */
function closeness(people: number): number {
  if (people === 1) return 1.35;
  if (people === 2) return 1.2;
  return people <= 4 ? 0.95 : 0.8;
}

/** The finished picture of a sample photo. Painted once, and then kept in `cacheDir`. */
export async function paint(photo: SamplePhoto, cacheDir: string): Promise<Buffer> {
  if (photo.flaw === 'broken') return Buffer.from('this is not a picture');
  const file = join(cacheDir, `${photo.id}-${STYLE}.jpg`);
  const cached = await readFile(file).catch(() => null);
  if (cached) return cached;

  let picture = photo.file ? sharp(join(READY_MADE, photo.file.name)) : await scene(photo);
  if (photo.flaw === 'blurry') picture = picture.blur(9);
  if (photo.flaw === 'dark') picture = picture.linear(0.16, 0);
  // Real copies can carry a location, so the sample ones do too. The game must strip it.
  const out = await picture
    .withExif({ IFD0: { ImageDescription: `SECRET ${photo.city}`, Model: 'Sample Cam 5' } })
    .jpeg({ quality: 86 })
    .toBuffer();
  await mkdir(cacheDir, { recursive: true });
  const part = `${file}.${process.pid}.${Math.random()}`;
  await writeFile(part, out);
  await rename(part, file);
  return out;
}

/** The people in front of their backdrop. */
async function scene(photo: SamplePhoto): Promise<Sharp> {
  const random = seeded(photo.seed + 1);
  const plan = layout(photo);
  const zoom = 1 + random() * 0.35;
  const w = Math.round(plan.width * zoom);
  const h = Math.round(plan.height * zoom);
  const scenery = sharp(join(ART, `scene-${photo.scene}.webp`)).resize(w, h, { fit: 'cover' });
  if (random() < 0.5) scenery.flop();
  const backdrop = await scenery
    .extract({
      left: Math.floor(random() * (w - plan.width)),
      top: h - plan.height,
      width: plan.width,
      height: plan.height,
    })
    .modulate({ brightness: 0.95 + random() * 0.12, saturation: 0.9 + random() * 0.25 })
    .png(LOOSE)
    .toBuffer();
  // A soft shadow under everyone whose feet are in the picture, so nobody floats.
  const ground = plan.figures
    .filter((f) => f.top + f.height < plan.height)
    .map((f) => {
      const wide = f.height * FIGURE_RATIO;
      return `<ellipse cx="${f.left + wide * 0.5}" cy="${f.top + f.height * 0.962}" rx="${wide * 0.3}" ry="${f.height * 0.022}"/>`;
    });
  const shadows = await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${plan.width}" height="${plan.height}"><g fill="#1b1420" fill-opacity=".62">${ground.join('')}</g></svg>`,
    ),
  )
    .blur(7)
    .png(LOOSE)
    .toBuffer();
  const layers = await Promise.all(
    plan.figures.map(async (f) => {
      const wide = Math.round(f.height * FIGURE_RATIO);
      const figure = await sharp(join(READY_MADE, `person-${PEOPLE[f.who].art}.webp`))
        .resize(wide, f.height, { fit: 'fill' })
        .png(LOOSE)
        .toBuffer();
      // Keep only the part that lands inside the picture.
      const left = Math.max(0, -f.left);
      const top = Math.max(0, -f.top);
      const right = Math.min(wide, plan.width - f.left);
      const bottom = Math.min(f.height, plan.height - f.top);
      if (right <= left || bottom <= top) return null;
      const input = await sharp(figure)
        .extract({ left, top, width: right - left, height: bottom - top })
        .png(LOOSE)
        .toBuffer();
      return { input, left: Math.max(0, f.left), top: Math.max(0, f.top) };
    }),
  );
  return sharp(
    await sharp(backdrop)
      .composite([{ input: shadows }, ...layers.filter((l) => l !== null)])
      .png(LOOSE)
      .toBuffer(),
  );
}

/** A close-up of one person, for the tiles that ask who somebody is. */
export async function portrait(who: Exclude<Who, 'stranger'>): Promise<Buffer> {
  const [x, y, w, h] = PEOPLE[who].face;
  const meta = await sharp(join(READY_MADE, `person-${PEOPLE[who].art}.webp`)).metadata();
  const size = Math.round(Math.max(w * meta.width, h * meta.height) * 1.75);
  const cx = (x + w / 2) * meta.width;
  const cy = (y + h / 2) * meta.height;
  const left = Math.max(0, Math.round(cx - size / 2));
  const top = Math.max(0, Math.round(cy - size * 0.55));
  const cut = await sharp(join(READY_MADE, `person-${PEOPLE[who].art}.webp`))
    .extract({ left, top, width: Math.min(size, meta.width - left), height: Math.min(size, meta.height - top) })
    .toBuffer();
  const tint = { dee: '#a9c3d9', gus: '#d9c7a3', ana: '#e8c9a0', ben: '#9fb8a5', ivy: '#b9c9de', cam: '#e4d3b0' }[who];
  return sharp(cut).resize(320, 320, { fit: 'cover' }).flatten({ background: tint }).jpeg({ quality: 88 }).toBuffer();
}
