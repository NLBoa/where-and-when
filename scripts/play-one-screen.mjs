/**
 * Plays a real game where everyone shares one screen, once with a mouse and once on a tablet:
 *   BASE=http://localhost:4797 node scripts/play-one-screen.mjs <folder> [mouse|tablet]
 * A server whose RULES.maxPhotos is 2 also gets to the end of the game and Memory Lane. It approves photos, so point it
 * at the sample library, on a server with no game going.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const [out = 'test-results/one-screen', only] = process.argv.slice(2);
const BASE = (process.env.BASE ?? 'http://localhost:4797').replace(/\/$/, '');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const NAMES = ['Ana', 'Ben', 'Cam'];

async function play(how, options) {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(15000);
  let state;
  page.on('pageerror', (e) => errors.push(`${how}: ${e.message}`));
  page.on('websocket', (ws) =>
    ws.on('framereceived', ({ payload }) => {
      const m = JSON.parse(String(payload));
      if (m.type === 'state') state = m;
      if (m.type === 'problem') errors.push(`${how}: refused, ${m.message}`);
    }),
  );
  const until = async (what, test, ms = 15000) => {
    for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(50))
      if (state && test(state.game, state)) return state.game;
    await page.screenshot({ path: `${out}/${how}-stuck.png` });
    throw new Error(`${how}: waited for ${what}, phase ${state?.game.phase}, turn ${state?.game.turn?.status}`);
  };
  const shot = (name) => page.screenshot({ path: `${out}/${how}-${name}.png` });
  const button = (name) => page.getByRole('button', { name, exact: true });

  await page.goto(`${BASE}/tv`);
  await button('One device for everyone Share this screen').click();
  await shot('1-points');
  await button('1,000').click();
  for (const name of NAMES) {
    await button('ADD PLAYER').click();
    await page.getByLabel('Your name').fill(name);
    if (name === 'Ben') await shot('2-add');
    await button('NEXT').click();
    if (name === 'Cam') await button('I’M NOT IN THE PHOTOS').click();
    else {
      await page.locator('.face:not(.loading)', { hasText: name }).first().waitFor();
      if (name === 'Ana') await shot('3-face');
      await page.locator('.face', { hasText: name }).first().click();
    }
    await button('ADD').click();
    await until(`${name} on the ice`, (g) => g.players.some((p) => p.name === name));
  }
  await shot('4-lobby');
  while (state.screen.checkPhoto) {
    await button(`PHOTOS ${state.screen.check.done}/${state.screen.check.total}`).click();
    await button('LOOK').click();
    for (let id; (id = state.screen.checkPhoto?.id);) {
      await page.waitForFunction(() => {
        const i = document.querySelector('.sheet .wood img');
        return !i || (i.complete && i.naturalWidth);
      });
      if (state.screen.check.done === 1) await shot('5-check');
      await button('KEEP').click();
      await until('the next photo to check', (_, s) => s.screen.checkPhoto?.id !== id);
    }
  }
  await button('START').click();
  let turns = 0;
  for (const photo of [1, 2]) {
    await until(`photo ${photo}`, (g) => g.photoNumber === photo && g.phase !== 'answer');
    for (;;) {
      const g = await until('a turn or the answer', (x) => x.phase === 'answer' || x.turn?.status === 'typing');
      if (g.phase === 'answer') break;
      const { playerId } = g.turn;
      const name = g.players.find((p) => p.id === playerId).name;
      const moment = `${g.lap}${playerId}`;
      const send = page.locator('button[type=submit]');
      await page
        .getByText(new RegExp(`${name} is up|You're up, ${name}!`))
        .first()
        .waitFor();
      const boxes = page.locator('.suggest input');
      const city = boxes.nth(1);
      if (how === 'mouse' && !turns && !(await boxes.first().evaluate((e) => e === document.activeElement)))
        errors.push('The first box is not ready to type in');
      if (!(await city.evaluate((e) => e.readOnly))) {
        await city.fill('');
        await city.pressSequentially(['Pa', 'Ro', 'Ky', 'Li', 'Lo', 'Be'][turns % 6]);
        await page.locator('.suggest li').first().waitFor();
      }
      if (turns === 0 || turns === 4) await shot(`6-turn-${turns}`);
      if (await page.locator('.suggest li').count()) await page.locator('.suggest li').first().click();
      if (turns === 1) {
        await page.reload();
        await until('the screen to run the game again', (x, s) => s.screen && x.turn?.playerId === playerId);
        await page
          .locator('.field select')
          .last()
          .selectOption({ index: 3 })
          .catch(() => {});
      }
      if (await send.isDisabled())
        await page.locator('.field select:not(:disabled)').first().selectOption({ index: 6 });
      await send.click();
      await until(
        'the result',
        (x) =>
          x.phase === 'answer' || x.turn?.status === 'result' || (x.turn && `${x.lap}${x.turn.playerId}` !== moment),
      );
      if (turns === 0) {
        await page.waitForTimeout(300);
        await shot('7-result');
      }
      turns++;
    }
    await page.waitForTimeout(200);
    await shot(`8-answer-${photo}`);
    await button('NEXT').click();
  }
  const after = await until('the next photo or the end', (g) => g.phase === 'reveal' || g.phase === 'winner');
  if (after.phase === 'winner') {
    await shot('9-winner');
    await button('SAVE PHOTOS').click();
    await page.locator('.lane figure img').first().waitFor();
    await page.waitForTimeout(400);
    await shot('10-memory-lane');
    if (how === 'mouse') {
      const [file] = await Promise.all([page.waitForEvent('download'), page.getByText('DOWNLOAD').first().click()]);
      console.log(`mouse: saved ${file.suggestedFilename()}`);
    }
    await page.locator('.lane figure button').first().click();
    await page.waitForTimeout(400);
    await shot('11-photo');
    await button('CLOSE').click();
    await button('BACK').click();
    await until('the look back', () => true);
    await page.getByText('Memory Lane', { exact: true }).waitFor({ timeout: 25000 });
    await shot('12-look-back');
    await button('SAME PLAYERS').click();
    await until('the lobby', (g) => g.phase === 'lobby' && g.players.length === 3);
  } else await until('photo 3 on screen', (g) => g.phase === 'guessing');
  await page.mouse.move(200, 200);
  await page.mouse.move(220, 220);
  if (how === 'tablet') await page.evaluate(() => dispatchEvent(new PointerEvent('pointermove')));
  if (how === 'mouse' && after.phase !== 'winner') {
    await button('END GAME').click();
    await shot('9-end');
    await button('RESTART').click();
    await until(
      'the lobby with the same players',
      (g) => g.phase === 'lobby' && g.players.length === 3 && g.players.every((p) => p.score === 0),
    );
    await button('START').click();
    await until('a second game', (g) => g.phase === 'reveal');
  }
  console.log(`${how}: ${turns} turns on 2 photos`);
  const end = await browser.newPage();
  await end.goto(`${BASE}/tv`);
  await end.evaluate(
    () =>
      new Promise((done) => {
        const ws = new WebSocket(`ws://${location.host}/ws?role=tv`);
        ws.onopen = () => {
          ws.send('{"type":"end-game"}');
          setTimeout(done, 200);
        };
      }),
  );
  await until('the first screen', (g) => g.phase === 'idle');
}
if (only !== 'tablet') await play('mouse', { viewport: { width: 1440, height: 900 } });
if (only !== 'mouse') await play('tablet', { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });
await browser.close();
console.log(errors.length ? errors.join('\n') : 'No errors.');
process.exit(errors.length ? 1 : 0);
