/**
 * Sets up a new game in a browser, from the first page to playing with "own" photos, making every common mistake on the
 * way:
 *   npm run build && node scripts/play-setup.ts <folder> [phone|laptop]
 * It starts its own game and a pretend Immich, both in a throwaway folder, so nothing real is touched. MODELS=<folder
 * with CLIP> saves downloading it again.
 */
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startStandIn } from '../server/library/sample/stand-in.ts';
import { lanAddress } from '../server/net/home.ts';
import { NEEDED_PERMISSIONS } from '../shared/immich.ts';

const [out = 'test-results/setup', kind = 'laptop'] = process.argv.slice(2);
const port = process.env.PORT ?? '4796';
// Not localhost, which needs no password and would hide half of this.
const BASE = `http://${lanAddress()}:${port}`;
const PASSWORD = 'polar bears waddle';
const KEY = 'stand-in-key-0123456789';
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'where-and-when-setup-'));
if (process.env.MODELS) cpSync(process.env.MODELS, join(dir, 'models'), { recursive: true });

const immich = await startStandIn({ cacheDir: join(dir, 'painted'), key: KEY, permissions: NEEDED_PERMISSIONS });
const strong = await startStandIn({ cacheDir: join(dir, 'painted'), key: KEY, permissions: ['all'] });
const game = spawn(process.execPath, ['server/main.ts'], {
  env: { ...process.env, PORT: port, DATA_DIR: dir },
  stdio: 'inherit',
});
const browser = await chromium.launch();
try {
  for (const end = Date.now() + 15_000; !(await fetch(`${BASE}/api/library/setup`).catch(() => null))?.ok;) {
    if (Date.now() > end) throw new Error('The game didn’t start.');
    await new Promise((r) => setTimeout(r, 200));
  }
  const phone = kind === 'phone';
  const context = await browser.newContext(
    phone
      ? { viewport: { width: 390, height: 763 }, hasTouch: true, isMobile: true }
      : { viewport: { width: 1440, height: 790 } },
  );
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let shots = 0;
  const shot = async (name: string) => {
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: `${out}/${kind}-${++shots}-${name}.png`, fullPage: true });
  };
  /** Fills in the given boxes, presses CONNECT and waits for the answer. */
  const connect = async (boxes: Record<string, string>, answer: string | RegExp, name: string) => {
    for (const [label, value] of Object.entries(boxes)) await page.getByLabel(label).fill(value);
    await page.getByRole('button', { name: 'CONNECT' }).click();
    await page.getByText(answer).first().waitFor();
    await shot(name);
  };

  // The library page has nothing to ask for yet, so it leads to the setup page.
  await page.goto(`${BASE}/library`);
  await page.waitForURL('**/setup');
  await page.goto(BASE);
  await shot('first-page');
  await page.getByRole('link', { name: /Use your photos/ }).click();
  await page.getByRole('heading', { name: 'Play with your own photos' }).waitFor();
  await shot('empty');

  await connect(
    { 'Choose a password': 'short', 'Immich address': 'http://localhost:9', 'Immich API key': KEY },
    'at least 8',
    'short-password',
  );
  await connect({ 'Choose a password': PASSWORD }, 'could not reach Immich', 'no-answer');
  if (await page.getByLabel('Choose a password').count()) throw new Error('The password is asked for again.');
  await connect({ 'Immich address': BASE }, 'isn’t Immich', 'not-immich');
  await connect(
    { 'Immich address': immich.url, 'Immich API key': 'another-key-987' },
    'did not accept the key',
    'wrong-key',
  );
  await connect({ 'Immich address': strong.url, 'Immich API key': KEY }, 'can do more than look', 'strong-key');

  // Another device has to know the password.
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`${BASE}/setup`);
  await guest.getByLabel('The game’s password').waitFor();

  await connect({ 'Immich address': immich.url }, /Connected|ready to play/, 'connected');
  await page.getByRole('link', { name: 'PLAY', exact: true }).waitFor({ timeout: 90_000 });
  await shot('ready');
  await guest.reload();
  await guest.getByText('Already set up').waitFor();

  await page.getByRole('link', { name: 'PLAY', exact: true }).click();
  await page.getByRole('heading', { name: 'Pick a game' }).waitFor();
  if (await page.getByRole('link', { name: /Use your photos/ }).count())
    throw new Error('The first page still offers the setup.');
  await page.getByRole('link', { name: /Play alone/ }).click();
  await page.getByRole('button', { name: 'START' }).click();
  await page.getByRole('heading', { name: 'OK to play with?' }).waitFor();
  await shot('own-photos');
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('Set up from the first page to the first own photo.');
} finally {
  await browser.close();
  game.kill();
  await Promise.all([immich.close(), strong.close()]);
  rmSync(dir, { recursive: true, force: true });
}
