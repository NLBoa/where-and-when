/**
 * Runs the picture model in a process of its own, so the game never waits for it: node server/photos/clip.ts <model
 * file> Like vision.js it reads one JSON line for each photo, {"id", "image"}, and answers with one. What it saw is a
 * list of 512 numbers.
 */
import { createInterface } from 'node:readline';
import sharp from 'sharp';

const SIZE = 224;
const MEAN = [0.48145466, 0.4578275, 0.40821073];
const SPREAD = [0.26862954, 0.26130258, 0.27577711];
const say = (answer: object) => process.stdout.write(`${JSON.stringify(answer)}\n`);
// The model's library can crash while it tidies up, and macOS would show that as a problem. This way it never gets to
// tidy up.
const leave = () => process.kill(process.pid, 'SIGKILL');

const ort = await import('onnxruntime-node').then((m) => m.default).catch(() => null);
const model = await ort?.InferenceSession.create(process.argv[2]!, { intraOpNumThreads: 2, logSeverityLevel: 3 }).catch(
  () => null,
);
if (!ort || !model) process.stdout.write('{"ready":false}\n', leave);
else {
  say({ ready: true });
  for await (const line of createInterface(process.stdin)) {
    const { id, image } = JSON.parse(line) as { id: number; image: string };
    let seen: number[] | null = null;
    try {
      const rgb = await sharp(Buffer.from(image, 'base64'))
        .resize(SIZE, SIZE, { fit: 'fill' })
        .toColourspace('srgb')
        .removeAlpha()
        .raw()
        .toBuffer();
      const area = SIZE * SIZE;
      const numbers = Float32Array.from({ length: 3 * area }, (_, i) => {
        const colour = Math.floor(i / area);
        return (rgb[(i % area) * 3 + colour]! / 255 - MEAN[colour]!) / SPREAD[colour]!;
      });
      const { image_embeds: out } = await model.run({
        pixel_values: new ort.Tensor('float32', numbers, [1, 3, SIZE, SIZE]),
      });
      seen = Array.from(out!.data as Float32Array, (n) => Math.round(n * 1e4) / 1e4);
    } catch {
      /* It stays null, and then a person decides. */
    }
    say({ id, seen });
  }
  leave();
}
