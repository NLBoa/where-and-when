/**
 * Plays a real game with only the players' own devices and no TV page: a host who also turns on TV mode, and one phone.
 *   BASE=http://localhost:4797 node scripts/play-own-devices.mjs <folder> [phone|laptop]
 * `phone` or `laptop` is what the host plays on. A server whose RULES.maxPhotos is 2 also gets to the end of the game.
 * It approves photos, so point it at the sample library, on a server with no game going.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const [out = 'test-results/own-devices', kind = 'phone'] = process.argv.slice(2);
const BASE = (process.env.BASE ?? 'http://localhost:4797').replace(/\/$/, '');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const state = {};
const phone = { viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true };
const pages = {};
for (const [who, options] of [
  ['Ana', kind === 'laptop' ? { viewport: { width: 1440, height: 900 } } : phone],
  ['Ben', phone],
]) {
  const page = (pages[who] = await (await browser.newContext(options)).newPage());
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  page.on('websocket', (ws) =>
    ws.on('framereceived', ({ payload }) => {
      const m = JSON.parse(String(payload));
      if (m.type === 'state') state[who] = m;
      if (m.type === 'problem') errors.push(`${who}: refused, ${m.message}`);
    }),
  );
}
const { Ana, Ben } = pages;
const both = Object.entries(pages);
const until = async (what, test, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end; await Ana.waitForTimeout(50))
    if (state.Ana && test(state.Ana.game, state.Ana)) return state.Ana.game;
  for (const [who, page] of both) await page.screenshot({ path: `${out}/${kind}-stuck-${who}.png` });
  throw new Error(
    `waited for ${what}, phase ${state.Ana?.game.phase}, turn ${state.Ana?.game.turn?.status}, lobby ${JSON.stringify(state.Ana?.game.lobby)}, ${JSON.stringify(state.Ana?.game.players.map((p) => p.check))}`,
  );
};
const shot = (name) =>
  Promise.all(both.map(([who, page]) => page.screenshot({ path: `${out}/${kind}-${name}-${who}.png` })));
const button = (page, name) => page.getByRole('button', { name, exact: true });
const join = async (page, who) => {
  await page.getByLabel('Your name').fill(who);
  await page.getByRole('button', { name: 'Find your face' }).click();
  await page.locator('.face:not(.loading)', { hasText: who }).first().click();
  await page.locator('button[type=submit]').click();
};
const check = async (page, who) => {
  // The first photo takes a moment to come on a slow computer, so having none doesn't mean being done.
  const finished = () => state[who].game.players.find((p) => p.name === who)?.check?.finished;
  for (const end = Date.now() + 60000; !finished() && Date.now() < end;) {
    if (!state[who].you?.checkPhoto) {
      await page.waitForTimeout(50);
      continue;
    }
    const { id } = state[who].you.checkPhoto;
    await page.waitForFunction(() => {
      const i = document.querySelector('.wood img');
      return !i || (i.complete && i.naturalWidth);
    });
    await button(page, 'KEEP')
      .click()
      .catch(() => {});
    for (const end = Date.now() + 5000; Date.now() < end && state[who].you?.checkPhoto?.id === id;)
      await page.waitForTimeout(30);
  }
};

await Ana.goto(`${BASE}/`);
const setUp = async () => {
  await Ana.getByRole('link', { name: /^With a group/ }).click();
  await button(Ana, 'OPEN THE LOBBY').click();
};
await setUp();
// A misclick: back out before joining, and the game is gone for everyone.
await button(Ana, '< BACK').click();
await Ana.getByText('Pick a game').waitFor();
await setUp();
await join(Ana, 'Ana');
// With no photos left to check, the way in is on the lobby page itself.
const invite = Ana.getByRole('button', { name: /^INVITE/ });
await invite.or(Ana.locator('.invite')).first().waitFor();
const checking = await invite.isVisible();
if (checking) await invite.click();
await Ana.locator('.invite .join-qr[src]').waitFor();
// Ben types what the host's screen says, as somebody would.
const code = await Ana.locator('.invite b').innerText();
await Ben.goto(`${BASE}/`);
await Ben.getByLabel('Room code').fill(code);
await shot('1-invite');
if (checking) await button(Ana, 'BACK').click();
await join(Ben, 'Ben');
await until('two players', (g) => g.players.length === 2);
// When too few were kept, more photos come after both are done.
for (const end = Date.now() + 60000; !state.Ana.game.lobby?.canStart && Date.now() < end; await Ana.waitForTimeout(50))
  await Promise.all([check(Ana, 'Ana'), check(Ben, 'Ben')]);
await until('a lobby that can start', (g) => g.lobby?.canStart);
await shot('2-lobby');
await button(Ana, 'TV MODE').click();
await Ana.locator('.seat-dock').waitFor();
await shot('3-lobby-tv');
if (kind === 'phone') await Ana.setViewportSize({ width: 844, height: 340 });
await button(Ana, 'START').click();
let turns = 0;
const guess = async (page, name) => {
  const send = page.locator('button[type=submit]');
  const city = page.locator('.suggest input').nth(1);
  if (!(await city.evaluate((e) => e.readOnly))) {
    await city.pressSequentially(['Pa', 'Ro', 'Ky', 'Li'][turns % 4]);
    await page.locator('.suggest li').first().waitFor();
    await page.waitForTimeout(300);
    if (turns < 2) await shot(`5-turn-${name}`);
    await page.locator('.suggest li').first().click();
  } else await page.locator('.field select:not(:disabled)').first().selectOption({ index: 6 });
  await send.click();
};
for (const photo of [1, 2]) {
  await until(`photo ${photo}`, (g) => g.photoNumber === photo && g.phase === 'reveal');
  await Ana.waitForTimeout(500);
  if (photo === 1) await shot('4-reveal');
  for (;;) {
    const g = await until('a turn or the answer', (x) => x.phase === 'answer' || x.turn?.status === 'typing');
    if (g.phase === 'answer') break;
    const up = g.players.find((p) => p.id === g.turn.playerId).name;
    const moment = `${g.lap}${up}`;
    if (up === 'Ben' && (await Ana.locator('form').count())) errors.push('The host can type in Ben’s turn');
    await pages[up].locator('form').waitFor();
    if (turns === 2) {
      await Ana.reload();
      await until('the host back', (_, s) => s.you);
      await Ana.locator('.stage, .one-turn').first().waitFor();
    }
    await guess(pages[up], up);
    await until(
      'the result',
      (x) =>
        x.phase === 'answer' ||
        x.turn?.status === 'result' ||
        (x.turn && `${x.lap}${x.players.find((p) => p.id === x.turn.playerId).name}` !== moment),
    );
    if (turns === 1) {
      await Ana.waitForTimeout(200);
      await shot('6-result');
    }
    turns++;
  }
  await Ana.waitForTimeout(200);
  if (photo === 2) {
    // The switch hides until the screen is touched.
    await Ana.evaluate(() => dispatchEvent(new PointerEvent('pointermove')));
    await button(Ana, 'TV MODE OFF').click();
    if (kind === 'phone') await Ana.setViewportSize(phone.viewport);
    await Ana.waitForTimeout(200);
  }
  await shot(`7-answer-${photo}`);
  await Ana.waitForTimeout(800);
  await button(Ana, 'NEXT').click();
}
const after = await until('the next photo or the end', (g) => g.phase === 'reveal' || g.phase === 'winner');
if (after.phase === 'winner') {
  await Ana.waitForTimeout(900);
  await shot('8-winner');
  await Ben.getByRole('button', { name: /Memory Lane/ }).click();
  const [file] = await Promise.all([Ben.waitForEvent('download'), Ben.getByText('DOWNLOAD').first().click()]).catch(
    (e) => {
      errors.push(`No download: ${e.message}`);
      return [];
    },
  );
  if (file) console.log(`Ben saved ${file.suggestedFilename()}`);
  await button(Ana, 'PLAY AGAIN').click();
  await until('the lobby', (g) => g.phase === 'lobby' && g.players.length === 2);
  await check(Ana, 'Ana');
}
await button(Ana, after.phase === 'winner' ? '< BACK' : 'END GAME').click();
await button(Ana, 'SURE? TAP AGAIN').click();
await until('the first page', (g) => g.phase === 'idle');
await browser.close();
console.log(`${kind}: ${turns} turns on 2 photos`);
console.log(errors.length ? errors.join('\n') : 'No errors.');
process.exit(errors.length ? 1 : 0);
