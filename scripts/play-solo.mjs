/**
 * Plays a whole game for one in a browser, and then starts another.
 *   BASE=http://localhost:4797 node scripts/play-solo.mjs <folder> [phone|laptop]
 * `laptop` plays in TV mode. It approves photos, so point it at the sample library, on a server with no game going.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const [out = 'test-results/solo', kind = 'phone'] = process.argv.slice(2);
const BASE = (process.env.BASE ?? 'http://localhost:4797').replace(/\/$/, '');
const tv = kind === 'laptop';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const page = await (
  await browser.newContext(
    tv
      ? { viewport: { width: 1440, height: 900 } }
      : { viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true },
  )
).newPage();
page.setDefaultTimeout(12000);
let state = null;
page.on('pageerror', (e) => errors.push(e.message));
page.on('websocket', (ws) =>
  ws.on('framereceived', ({ payload }) => {
    const m = JSON.parse(String(payload));
    if (m.type === 'state') state = m;
    if (m.type === 'problem') errors.push(`refused: ${m.message}`);
  }),
);
const shot = (name) => page.screenshot({ path: `${out}/${kind}-${name}.png` });
const until = async (what, test, ms = 15000) => {
  for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(40))
    if (state && test(state.game)) return state.game;
  await shot('stuck');
  throw new Error(`waited for ${what}, phase ${state?.game.phase}, turn ${state?.game.turn?.status}`);
};
const button = (name) => page.getByRole('button', { name, exact: true });
/** Buttons of TV mode hide until the screen is touched. */
const touch = () => page.evaluate(() => dispatchEvent(new PointerEvent('pointermove')));
const check = async () => {
  await until('photos to check, or a start', (g) => g.phase === 'reveal' || (state.you && g.players[0]?.check?.total));
  let n = 0;
  while (state.you?.checkPhoto) {
    const { id } = state.you.checkPhoto;
    await page.waitForFunction(() => {
      const i = document.querySelector('.wood img');
      return i?.complete && i.naturalWidth;
    });
    if (!n++) await shot('2-check');
    await button('KEEP')
      .click()
      .catch(() => {});
    for (const end = Date.now() + 5000; Date.now() < end && state.you?.checkPhoto?.id === id;)
      await page.waitForTimeout(30);
  }
  if (state.game.phase === 'lobby') {
    await page.waitForTimeout(200);
    await shot('3-ready');
    await button('START').click();
  }
  return n;
};

await page.goto(`${BASE}/`);
// Every choice leads back.
for (const name of [/^With a group/]) {
  await page.getByRole('link', { name }).click();
  await page.getByRole('link', { name: 'BACK' }).click();
  await page.getByText('Pick a game').waitFor();
}
await page.getByRole('link', { name: /^Play alone/ }).waitFor();
await shot('0-first');
await page.getByRole('link', { name: /^Play alone/ }).click();
await shot('1-setup');
await page.getByRole('link', { name: 'BACK' }).click();
await page.getByRole('link', { name: /^Play alone/ }).click();
await button('START').click();
const checked = await check();

// Someone else comes by meanwhile.
const other = await (await browser.newContext({ viewport: { width: 390, height: 700 } })).newPage();
await other.goto(`${BASE}/join`);
await other.getByText('Someone is playing').waitFor();
await other.screenshot({ path: `${out}/${kind}-other.png` });
await other.goto(`${BASE}/solo`);
await other.getByRole('button', { name: 'START' }).click();
await other.getByText('playing on their own right now').waitFor();

let turns = 0;
for (let photo = 1; photo <= 5; photo++) {
  await until(`photo ${photo}`, (g) => g.photoNumber === photo && g.phase === 'reveal');
  if (photo === 1) {
    await page.waitForTimeout(500);
    await shot('4-reveal');
    if (tv) {
      await button('TV MODE').click();
      await page.waitForTimeout(300);
      await shot('4-reveal-tv');
    }
  }
  for (;;) {
    const g = await until('a turn or the answer', (x) => x.phase === 'answer' || x.turn?.status === 'typing');
    if (g.phase === 'answer') break;
    const { lap } = g;
    const solved = (key) => state.game.parts.find((p) => p.key === key).state === 'solved';
    await page.locator('form').waitFor();
    if (photo === 1 && lap === 2) {
      await page.reload();
      await until('the player back', () => state.you);
      await page.locator('form').waitFor();
    }
    if (!solved('city')) {
      await page
        .locator('.suggest input')
        .nth(1)
        .pressSequentially(['Pa', 'Ro', 'Ky', 'Li'][turns % 4]);
      await page.locator('.suggest li').first().click();
    }
    for (const [i, key] of ['year', 'month'].entries())
      if (!solved(key))
        await page
          .locator('form select')
          .nth(i)
          .selectOption({ index: 3 + ((turns * 2) % 9) });
    if (photo === 1) await shot(`5-try-${lap}`);
    await page.locator('button[type=submit]').click();
    await until('the result', (x) => x.phase === 'answer' || x.turn?.status === 'result');
    if (photo === 1) {
      await page.waitForTimeout(250);
      await shot(`6-result-${lap}`);
    }
    turns++;
    await until('the next try', (x) => x.phase === 'answer' || (x.lap !== lap && x.turn?.status === 'typing'));
  }
  if (photo === 1) {
    await page.waitForTimeout(200);
    await shot('7-answer');
  }
  await page.waitForTimeout(800);
  await button('NEXT').click();
}
const over = await until('the end', (g) => g.phase === 'winner');
await page.waitForTimeout(900);
await shot('8-end');
if (over.winner.memories.length !== 5) errors.push(`${over.winner.memories.length} photos in Memory Lane`);
if (tv) {
  await touch();
  await button('TV MODE OFF').click();
  await page.waitForTimeout(200);
  await shot('8-end-page');
}
await page.getByRole('button', { name: /Memory Lane/ }).click();
await page.getByText('DOWNLOAD').first().waitFor();
await button('BACK').click();
await page.waitForTimeout(800);
await button('PLAY AGAIN').click();
await check();
await until('a second game', (g) => g.phase === 'reveal' && g.photoNumber === 1 && g.players[0].score === 0);
await touch();
if (!tv) {
  await until('a turn', (g) => g.turn?.status === 'typing');
  await button('< BACK').click();
  await shot('9-leave');
  await button('LEAVE THE GAME? TAP AGAIN').click();
} else {
  await button('< BACK').click();
  await button('SURE? TAP AGAIN').click();
}
await until('the first page', (g) => g.phase === 'idle');
await page.getByText('Pick a game').waitFor();
// The game is free for someone else at once.
await other.getByRole('button', { name: 'START' }).click();
await other.waitForURL(/join/);
await page.goto(`${BASE}/solo`);
await page.getByRole('radio', { name: /^5 photos/ }).waitFor();
await shot('9-best');
await browser.close();
console.log(`${kind}: checked ${checked} photos, ${turns} tries, ${over.players[0].score} of ${over.target} points`);
console.log(errors.length ? errors.join('\n') : 'No errors.');
process.exit(errors.length ? 1 : 0);
