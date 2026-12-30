/**
 * Plays with 8 players on the real screens, and looks for what only shows then: overlaps, cut text, wrong turn counts,
 * timeouts, the host's buttons tapped twice, dropped players, a tie.
 *   BASE=http://localhost:4796 node scripts/play-eight.mjs <folder>
 * Like play.mjs, it needs a server with no game going and the sample photos. It uses them up and removes some for good,
 * so delete that copy's data/ afterwards. It takes about 5 minutes.
 */
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { MONTHS, RULES } from '../shared/rules.ts';

const [out = 'test-results/play-eight'] = process.argv.slice(2);
const BASE = (process.env.BASE ?? 'http://localhost:4796').replace(/\/$/, '');
mkdirSync(out, { recursive: true });
/** 10 letters each, the longest allowed. */
const NAMES = [
  'Ana Alpaca',
  'Ben Bobcat',
  'Cam Condor',
  'Dee Donkey',
  'Eli Earwig',
  'Fay Ferret',
  'Gus Gibbon',
  'Ivy Iguana',
];
const [HOST, BEN, , DEE, ELI, , GUS, IVY] = NAMES;

// ---------- Checks, waiting, pictures ----------

const checks = [];
const errors = [];
const pages = {};
const latest = {};
const odd = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (who, name) => pages[who].screenshot({ path: `${out}/${name}.png` });
const say = (text) => console.log(`${new Date().toISOString().slice(14, 19)} ${text}`);
function check(name, ok, why = '') {
  checks.push({ name, ok: !!ok, why });
  say(`${ok ? 'ok     ' : 'FAILED '} ${name}${ok ? '' : `: ${why}`}`);
}
async function until(what, test, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) {
    const got = await test();
    if (got) return got;
  }
  const g = tv();
  throw new Error(
    `waited ${ms / 1000}s for ${what} (TV: ${g?.phase}, photo ${g?.photoNumber}, turn ${g?.turn?.status})`,
  );
}
const see = (locator, what, ms) => until(what, () => locator.first().isVisible(), ms);
const tv = () => latest.tv;
const nameOf = (id) => tv().players.find((p) => p.id === id)?.name;
const upNow = () => (tv().turn?.status === 'typing' ? nameOf(tv().turn.playerId) : null);

const browser = await chromium.launch();
async function open(who, path) {
  const page = await (
    await browser.newContext({ viewport: who === 'tv' ? { width: 1920, height: 1080 } : { width: 430, height: 763 } })
  ).newPage();
  page.setDefaultTimeout(10000);
  pages[who] = page;
  delete latest[who];
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  page.on(
    'websocket',
    (ws) =>
      ws.url().includes('/ws?role=') &&
      ws.on('framereceived', ({ payload }) => {
        const m = JSON.parse(String(payload));
        if (m.type === 'state') {
          latest[who] = m.game;
          latest[`${who} you`] = m.you;
        }
      }),
  );
  await page.goto(BASE + path);
  return page;
}
async function drop(who) {
  await pages[who].context().close();
  delete pages[who];
}

// ---------- Measuring ----------

/** Runs in the page. What overlaps, is cut off or is off the screen. */
function measure(isTv) {
  const found = [];
  const box = (e) => {
    const r = document.createRange();
    r.selectNodeContents(e);
    return r.getBoundingClientRect();
  };
  const text = (e) => e.innerText.replace(/\s+/g, ' ').slice(0, 70);
  const cut = (e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible';
  if (!isTv) {
    if (document.documentElement.scrollWidth > innerWidth) found.push('scrolls sideways');
    if (document.querySelector('form.turn') && document.documentElement.scrollHeight > innerHeight + 1)
      found.push(`Your turn is ${document.documentElement.scrollHeight - innerHeight}px too tall`);
    const foot = document.querySelector('.foot')?.getBoundingClientRect();
    for (const e of document.querySelectorAll(
      '.phone h1, .phone .say, .phone .note, .phone .field em, .phone .spread span, .phone .big',
    )) {
      const r = box(e);
      if (r.width && (r.right > innerWidth - 8 || r.left < 8)) found.push(`runs off the side: ${text(e)}`);
      if (foot && !e.closest('.foot') && r.bottom > foot.top + 4 && r.top < foot.bottom)
        found.push(`under the buttons: ${text(e)}`);
      else if (r.width && r.bottom > innerHeight) found.push(`below the edge: ${text(e)}`);
    }
    return found;
  }
  const things = [];
  const add = (what, owner, r) => r.width && things.push({ what, owner, r });
  document.querySelectorAll('.cub').forEach((c, i) => {
    const name = c.querySelector('.name');
    const who = name ? text(name) : `cub ${i}`;
    if (name) add(`name ${who}`, i, box(name));
    const bubble = c.querySelector('.bubble');
    if (bubble) {
      add(`bubble "${text(bubble)}"`, i, bubble.getBoundingClientRect());
      const lines = bubble.querySelector('.lines');
      const typing = bubble.querySelector('.typing') ?? lines;
      if (typing.scrollHeight > typing.clientHeight + 2) found.push(`cut: ${text(bubble)}`);
    }
    const cub = c.querySelector('.sway img');
    if (cub) add(`cub ${who}`, i, cub.getBoundingClientRect());
  });
  document
    .querySelectorAll('.stage > .panel')
    .forEach((p, i) => add(`panel "${text(p)}"`, `p${i}`, p.getBoundingClientRect()));
  document.querySelectorAll('.block-name').forEach((p, i) => add(`podium "${text(p)}"`, `b${i}`, box(p)));
  const hole = document.querySelector('.hole');
  if (hole) add('the photo', 'photo', hole.getBoundingClientRect());
  things.forEach((a, i) => {
    if (a.r.left < 0 || a.r.top < 0 || a.r.right > 1920 || a.r.bottom > 1080) found.push(`off the screen: ${a.what}`);
    for (const b of things.slice(i + 1)) {
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (a.owner !== b.owner && w > 3 && h > 3)
        found.push(`${a.what} overlaps ${b.what} by ${Math.round(w)}x${Math.round(h)}`);
    }
  });
  for (const e of document.querySelectorAll('.part b, .dock-result')) if (cut(e)) found.push(`cut: ${text(e)}`);
  for (const e of document.querySelectorAll('.part i, .part b, .dock-bar span')) {
    const p = (e.closest('.part') ?? e.closest('.panel')).getBoundingClientRect();
    const r = box(e);
    if (!cut(e) && r.right > p.right + 1) found.push(`runs out of its box: ${text(e)}`);
  }
  return found;
}
/** Every new kind of oddity gets one picture. */
async function look(who, when) {
  if (!pages[who]) return;
  for (const f of await pages[who].evaluate(measure, who === 'tv').catch(() => [])) {
    const key = `${who === 'tv' ? 'TV' : 'phone'}: ${f}`;
    if (odd.has(key)) continue;
    odd.set(key, `${when}, odd-${odd.size + 1}.png`);
    await shot(who, `odd-${odd.size}`).catch(() => {});
  }
}
const lookAll = (when) => Promise.all(Object.keys(pages).map((who) => look(who, when)));

/** Worked out here from the order, not taken from the server's own count. */
async function checkTurnCounts() {
  const g = tv();
  const up = g.turn;
  const wrong = [];
  if (up?.status !== 'typing') return;
  const now = (g.lap - 1) * g.order.length + g.order.indexOf(up.playerId);
  const coming = Array.from({ length: g.order.length * g.laps }, (_, s) => g.order[s % g.order.length])
    .slice(now + 1)
    .filter((id) => g.players.find((p) => p.id === id).connected);
  for (const p of g.players) {
    if (p.id === up.playerId || !pages[p.name] || !p.connected) continue;
    const n = coming.indexOf(p.id) + 1;
    const want = !n ? 'No more turns for you' : n === 1 ? "You're up next!" : `in ${n} turns.`;
    const said = await until(
      '',
      async () => {
        const t = await pages[p.name].locator('.phone').innerText();
        return tv().turn !== up && tv().turn?.playerId !== up.playerId ? 'moved on' : t.includes(want) && t;
      },
      1500,
    ).catch(() => null);
    if (!said)
      wrong.push(
        `${p.name}: wanted "${want}", got "${(await pages[p.name].locator('.phone .say').allInnerTexts()).join(' | ')}"`,
      );
  }
  turnCounts.looked++;
  turnCounts.wrong.push(...wrong.map((w) => `photo ${g.photoNumber} lap ${g.lap}, ${nameOf(up.playerId)} up, ${w}`));
}
const turnCounts = { looked: 0, wrong: [] };

// ---------- The answers, from the library ----------

const hash = (b) => createHash('sha256').update(b).digest('hex');
const get = async (path) => {
  const r = await fetch(BASE + path);
  if (!r.ok) throw new Error(`GET ${path} gave ${r.status}`);
  return r;
};
const picture = async (path) => hash(Buffer.from(await (await get(path)).arrayBuffer()));
const known = new Map();
const group = async (name) => {
  const all = [];
  for (let total = 1; all.length < total;) {
    const part = await (await get(`/api/library/photos?group=${name}&offset=${all.length}&limit=100`)).json();
    if (!part.photos.length) break;
    all.push(...part.photos);
    total = part.total;
  }
  return all;
};
async function readLibrary() {
  for (const p of await group('approved')) {
    const comma = p.place.lastIndexOf(', ');
    const [month, year] = p.date.split(' ');
    known.set(await picture(`/api/library/photos/${p.id}/picture`), {
      place: p.place.slice(comma + 2),
      city: p.place.slice(0, comma),
      year: Number(year),
      month: MONTHS.indexOf(month) + 1,
    });
  }
}
const tossed = async () => (await group('tossed')).length;

// ---------- Playing ----------

async function join(who, code) {
  await pages[who].getByLabel('Room code').fill(code);
  await pages[who].getByLabel('Your name').fill(who);
  const find = button(who, 'Find your face');
  if (await find.isVisible()) {
    await find.click();
    await button(who, 'I’M NOT IN THE PHOTOS').click();
  }
  await pages[who].locator('button[type=submit]').click();
}
const button = (who, name) => pages[who].getByRole('button', { name });
/** Taps the same spot again and again, as a finger does, whatever is under it by then. */
async function taps(who, name, times, gap = 130) {
  await sleep(800); // The host's buttons wait a moment on a new screen.
  const b = await button(who, name).boundingBox();
  for (let i = 0; i < times; i++) {
    if (i) await sleep(gap);
    await pages[who].mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  }
}
async function fill(who, guess) {
  const form = pages[who].locator('form.turn');
  for (const [key, value] of Object.entries(guess)) {
    if (tv().parts.find((p) => p.key === key).state === 'solved') continue;
    if (key === 'year' || key === 'month') {
      await form
        .locator('select')
        .nth(key === 'year' ? 0 : 1)
        .selectOption(String(value));
      continue;
    }
    const box = form.locator('.suggest input').nth(key === 'place' ? 0 : 1);
    await box.fill(value);
    await box.blur();
  }
}
const nextUp = () =>
  until(
    "someone's turn or the answer",
    async () => {
      if (tv().phase === 'answer') return { up: null };
      const up = upNow();
      return up && pages[up] && (await pages[up].locator('form.turn:not(.locked)').isVisible()) && { up };
    },
    20000,
  ).then((r) => r.up);
async function guess(who, what, name) {
  const last = tv().result?.id ?? 0;
  await fill(who, what);
  if (name) {
    await sleep(450);
    await lookAll(`${name}, typing`);
    await shot('tv', `tv-${name}-typing`);
    await shot(who, `phone-${name}-turn`);
  }
  await button(who, 'SEND GUESS').click();
  const r = await until(`the result of ${who}'s guess`, () => (tv().result?.id ?? 0) > last && tv().result, 9000);
  await sleep(r.kind === 'steal' ? 900 : 500);
  if (name) {
    await shot('tv', `tv-${name}-${r.kind}`);
    await shot(who, `phone-${name}-${r.kind}`);
  }
  if (r.kind !== 'steal') await lookAll(`${name ?? `photo ${tv().photoNumber}`}, result ${r.kind}`);
  return r;
}
async function startPhoto(n) {
  await until(
    `photo ${n}`,
    async () =>
      tv().phase === 'reveal' &&
      tv().photoNumber === n &&
      (await pages.tv.locator('.reveal-photo:not(.loading)').isVisible()),
  );
  const g = tv();
  const right = known.get(await picture(g.photo.url));
  if (!right) throw new Error(`nothing in the library looks like photo ${n}`);
  say(`photo ${n}: ${right.city}, ${right.place}, first ${nameOf(g.firstPlayerId)}`);
  return right;
}
const near = (month) => (month === 12 ? 11 : month + 1);
const wrongPlace = () => (tv().parts[0].label === 'STATE' ? 'North Carolina' : 'Bosnia and Herzegovina');

async function keepAll(who) {
  const page = pages[who];
  const asks = page.getByRole('heading', { name: 'OK to play with?' });
  const kicker = page.locator('.kicker');
  await until(`${who}'s photo check`, () =>
    page.locator('.phone h1', { hasNotText: /Join the game|Welcome|Finding|came|win/ }).isVisible(),
  );
  let count = 0;
  for (; await asks.isVisible(); count++) {
    const before = await kicker.innerText();
    await until(`${who}'s picture`, () => page.locator('.wood img').evaluate((i) => i.complete && i.naturalWidth > 0));
    // The host's last KEEP is tapped twice, and START comes up in the same place.
    const [now, all] = before.match(/\d+/g);
    if (who === HOST && now === all) {
      await until('enough good photos', () => tv().lobby.canStart);
      await taps(who, 'KEEP', 2);
      await sleep(600);
      check('The last KEEP tapped twice does not start the game', tv().phase === 'lobby', tv().phase);
    } else await button(who, 'KEEP').click();
    await until(
      `the photo after ${before} on ${who}'s phone`,
      async () => !(await asks.isVisible()) || (await kicker.innerText()) !== before,
    );
  }
  return count;
}

// ---------- The evening ----------

async function lobby() {
  await open('tv', '/tv');
  await until('the first state', tv);
  if (tv().phase !== 'idle') throw new Error('a game is already going. Restart the server first');
  const host = await open(HOST, '/host');
  await host.getByRole('radio', { name: /3,000/ }).click();
  await button(HOST, 'OPEN THE LOBBY').click();
  await host.waitForURL(/\/join\?code=/);
  await until('the code', () => tv().code);
  await open('Ninth', '/join');
  for (const [i, who] of NAMES.entries()) {
    if (i) await open(who, '/join');
    await see(pages[who].getByLabel('Your name'), `${who}'s join page`);
    if (i === 7) await shot(who, 'phone-join-last-hat');
    await join(who, tv().code);
    await until(`${who} to be in`, () => tv().players.length === i + 1);
  }
  check(
    'Names of 10 letters are kept whole',
    tv().players.every((p, i) => p.name === NAMES[i]),
    tv()
      .players.map((p) => p.name)
      .join(),
  );
  check(
    'A ninth player is told the game is full',
    await see(pages.Ninth.getByText('The game is full'), 'the full page', 3000).catch(() => false),
    'no such page',
  );
  await shot('Ninth', 'phone-full');
  await drop('Ninth');
  await sleep(4500);
  await lookAll('lobby, checking');
  await shot('tv', 'tv-lobby-checking');
  await shot(BEN, 'phone-check');
}
async function checkPhotos(name) {
  const counts = await Promise.all(NAMES.map(keepAll));
  say(
    `${name}: photos checked ${counts.join(', ')}; TV says "${(await pages.tv.locator('.lobby-dock').innerText()).replace(/\s+/g, ' ')}"`,
  );
  await until('START to work', () => button(HOST, 'START THE GAME').isEnabled(), 20000);
  await sleep(300);
  await lookAll(`${name} ready`);
  await shot('tv', `tv-${name}-ready`);
  await shot(HOST, `phone-${name}-ready-host`);
  await shot(IVY, `phone-${name}-ready`);
}

/** Close, time running out on half a guess, a wrong long city, a steal, then NEXT tapped twice. */
async function photoOne() {
  const right = await startPhoto(1);
  await lookAll('reveal');
  await shot('tv', 'tv-reveal');
  await shot(HOST, 'phone-reveal-first');
  await shot(BEN, 'phone-reveal');
  await nextUp();
  await checkTurnCounts();
  await guess(HOST, { place: right.place, year: right.year - 1, month: near(right.month) }, 'close');
  check('Ben is up second', (await nextUp()) === BEN);
  await pages[BEN].locator('.suggest input').nth(1).pressSequentially('San Mig', { delay: 40 });
  await until('the half guess on the TV', () => tv().players[1].typing?.includes('San Mig'));
  await sleep(400);
  await shot('tv', 'tv-half-typed');
  await shot(BEN, 'phone-half-typed');
  await lookAll('half typed');
  await see(pages[BEN].getByText("Time's up!"), 'the clock to run out', (RULES.turnSeconds + 3) * 1000);
  await shot('tv', 'tv-grace');
  await shot(BEN, 'phone-grace');
  const from = Date.now();
  await until(
    'the half guess to be judged',
    () => tv().turn?.status === 'result' && tv().result.playerId === tv().players[1].id,
    6000,
  );
  check('A half guess is judged when time runs out', tv().result.kind === 'wrong', tv().result.kind);
  say(`the turn passed ${Date.now() - from} ms after the phone said time's up`);
  await sleep(300);
  await shot('tv', 'tv-timeout');
  await shot(BEN, 'phone-timeout');
  await shot(HOST, 'phone-timeout-host');
  await lookAll('timeout');
  const cam = await nextUp();
  await sleep(300);
  await shot('tv', 'tv-after-timeout');
  await guess(cam, { city: 'Llanfairpwllgwyngyllgogerychwyrndrobwll', year: 1951 }, 'long-wrong');
  await nextUp();
  const r = await guess(DEE, right, 'steal');
  check('Dee steals', r.kind === 'steal', r.kind);
  await shot(HOST, 'phone-stolen-from');
  await sleep(1800);
  await shot('tv', 'tv-steal-end');
  await until('the answer', () => tv().phase === 'answer');
  await sleep(400);
  await lookAll('answer');
  await shot('tv', 'tv-answer');
  await shot(HOST, 'phone-answer-host');
  await shot(DEE, 'phone-answer');
  await taps(HOST, 'NEXT', 2);
  await sleep(900);
  check(
    'NEXT tapped twice shows photo 2 and nothing more',
    tv().phase === 'reveal' && tv().photoNumber === 2,
    `${tv().phase}, photo ${tv().photoNumber}`,
  );
}
/** Nobody gets it in two laps, while two players drop off and come back. */
async function twoLaps() {
  await startPhoto(tv().photoNumber);
  let turn = 0;
  for (let up; (up = await nextUpWith(turn)); turn++) {
    if (turn > 17) throw new Error('more than 16 turns');
    await checkTurnCounts();
    if (turn === 1) {
      await drop(GUS);
      await until('Gus to be gone', () => !tv().players[6].connected);
      await checkTurnCounts();
      await open('Ninth', '/join');
      await see(pages.Ninth.getByLabel('Room code'), 'the join page');
      await join('Ninth', tv().code);
      check(
        'With a dropped player, a ninth still gets no seat',
        await see(pages.Ninth.getByText(/game is full/i), 'a refusal', 3000).catch(() => false),
        'nothing was said',
      );
      await look('Ninth', 'refused');
      await shot('Ninth', 'phone-ninth-refused');
      await drop('Ninth');
      await sleep(700);
      await shot('tv', 'tv-dropped');
      await look('tv', 'dropped');
    }
    if (turn === 5) {
      await open(GUS, '/join');
      await see(pages[GUS].getByLabel('Room code'), 'the join page');
      await join(GUS, tv().code);
      check(
        'Gus gets the seat back',
        await see(pages[GUS].getByRole('list', { name: 'Points' }), 'Gus back', 4000).catch(() => false),
      );
      await shot(GUS, 'phone-rejoined');
      await checkTurnCounts();
    }
    if (up === IVY && !ivyDropped) {
      ivyDropped = true;
      await fill(up, { place: 'Fin' });
      await drop(IVY);
      await sleep(1500);
      await shot('tv', 'tv-dropped-while-up');
      await look('tv', 'dropped while up');
      await until("Ivy's turn to pass", () => upNow() !== IVY, 8000);
      await open(IVY, '/join');
      await see(pages[IVY].getByLabel('Room code'), 'the join page');
      await join(IVY, tv().code);
      await see(pages[IVY].getByRole('list', { name: 'Points' }), 'Ivy back');
      await checkTurnCounts();
      continue;
    }
    await guess(
      up,
      { place: wrongPlace(), city: 'Santa Cruz de la Sierra', year: 1999, month: 9 },
      turn === 0 ? 'wrong' : undefined,
    );
  }
  say(`the photo ended after ${turn} turns`);
  await sleep(400);
  await lookAll('not solved');
  await shot('tv', 'tv-answer-unsolved');
  await shot(BEN, 'phone-answer-unsolved');
  const before = await tossed();
  const n = tv().photoNumber;
  const gone = tv().photo.id;
  await taps(HOST, 'NEVER SHOW AGAIN', 3, 250);
  await until('the next photo', () => tv().photo?.id !== gone, 3000);
  await sleep(600);
  check(
    'On the answer, three taps remove one photo',
    (await tossed()) === before + 1 && tv().phase === 'reveal' && tv().photoNumber === n,
    `${(await tossed()) - before} removed, ${tv().phase}, photo ${tv().photoNumber}`,
  );
}
let ivyDropped = false;
const nextUpWith = async (turn) => {
  const up = await nextUp();
  if (up && turn === 8) {
    await sleep(300);
    await lookAll('lap 2');
    await shot('tv', 'tv-lap-2');
    await shot(BEN, 'phone-lap-2');
  }
  return up;
};

/** The first player gets everything at once. */
async function perfect(name) {
  const right = await startPhoto(tv().photoNumber);
  const up = await nextUp();
  const r = await guess(up, right, name);
  check(`${up} scores 1,000 with a perfect guess`, r.gained === 1000, `${r.kind} ${r.gained}`);
  await until('the answer', () => tv().phase === 'answer');
  return up;
}
async function next() {
  const n = tv().photoNumber;
  await sleep(300);
  await taps(HOST, 'NEXT', 1);
  await until('the next photo', () => tv().phase === 'winner' || tv().photoNumber === n + 1);
}
/** The host can't skip a question. When a player types everything but doesn't send it, it counts all the same. */
async function neverSent() {
  const right = await startPhoto(tv().photoNumber);
  const up = await nextUp();
  for (const name of ['NEXT', 'SKIP', 'NEVER SHOW AGAIN'])
    check(`No ${name} button during a question`, !(await button(HOST, name).count()));
  await fill(up, right);
  await sleep(300);
  await see(
    pages[up].getByText('What you typed is your guess.'),
    'the clock to run out',
    (RULES.turnSeconds + 3) * 1000,
  );
  await shot(up, 'phone-never-sent');
  await until('the result', () => tv().turn?.status === 'result', 6000);
  check('A guess that was never sent scores', tv().result.gained === 1000, `${tv().result.kind} ${tv().result.gained}`);
  await until('the answer', () => tv().phase === 'answer');
  await next();
}
/** Everyone gets a little and Dee gets the rest, until somebody has 3,000. */
async function toTheEnd() {
  while (tv().phase !== 'winner') {
    const n = tv().photoNumber;
    const right = await startPhoto(n);
    for (let up, turn = 0; (up = await nextUp()); turn++) {
      await checkTurnCounts();
      const g =
        turn === 0 && up !== DEE
          ? { place: wrongPlace() }
          : turn === 1 && up !== DEE
            ? { place: right.place, month: near(right.month) }
            : up === DEE
              ? right
              : {
                  place: right.place,
                  city: 'Santa Cruz de la Sierra',
                  ...(turn % 2 ? { year: right.year + (n % 2 ? 1 : 0) } : { year: 1960 }),
                };
      await guess(up, g);
    }
    await sleep(300);
    await lookAll(`answer ${n}`);
    await shot('tv', `tv-answer-${n}`);
    say(
      `after photo ${n}: ${tv()
        .players.map((p) => p.score)
        .join(', ')}`,
    );
    await next();
  }
}
async function winner(name) {
  await see(pages.tv.locator('.panel', { hasText: /wins!|tie!/ }), 'the winner');
  await sleep(700);
  say(
    `${name}: ${tv()
      .players.map((p) => p.score)
      .join(', ')}; ${(await pages.tv.locator('.panel').first().innerText()).replace(/\s+/g, ' ')}`,
  );
  await lookAll(name);
  await shot('tv', `tv-${name}`);
  for (const who of [HOST, BEN, DEE, ELI]) await shot(who, `phone-${name}-${who.slice(0, 3)}`);
}
async function again(name) {
  await taps(HOST, 'PLAY AGAIN', 2);
  await until('the lobby', () => tv().phase === 'lobby');
  await sleep(4500);
  check(
    `${name}: the same 8 with 0 points`,
    tv()
      .players.map((p) => `${p.name}${p.score}`)
      .join() === NAMES.map((n) => `${n}0`).join(),
  );
  if (tv().phase === 'lobby')
    say(
      `${name}: TV says "${(await pages.tv.locator('.lobby-dock').innerText()).replace(/\s+/g, ' ')}", checks ${tv()
        .players.map((p) => p.check?.total)
        .join()}`,
    );
  check('PLAY AGAIN tapped twice does not start the game', tv().phase === 'lobby', tv().phase);
  await lookAll(name);
  await shot('tv', `tv-${name}`);
  await shot(HOST, `phone-${name}`);
  await checkPhotos(name);
  await readLibrary();
  await taps(HOST, 'START THE GAME', 2);
  await until('the game', () => tv().phase === 'reveal');
}
try {
  await lobby();
  await checkPhotos('lobby');
  await readLibrary();
  await taps(HOST, 'START THE GAME', 2);
  await photoOne();
  await twoLaps();
  await perfect('perfect');
  await next();
  await neverSent();
  await toTheEnd();
  await winner('winner');
  await again('again');
  // Whoever goes first gets it all, so after 15 photos seven players have 2,000.
  while (tv().phase !== 'winner') {
    await perfect();
    await next();
  }
  await winner('tie');
  check('All of it played through', true);
} catch (e) {
  check('All of it played through', false, e.stack);
  for (const who of Object.keys(pages)) await shot(who, `failed-${who.slice(0, 3)}`).catch(() => {});
}
check(
  `Turn counts are right on every phone, ${turnCounts.looked} turns`,
  turnCounts.looked && !turnCounts.wrong.length,
  turnCounts.wrong.join('\n  '),
);
check('No page errors', !errors.length, [...new Set(errors)].join('\n  '));
await browser.close();
console.log(
  `\nMeasured on the screens (look at each picture):\n${[...odd].map(([what, where]) => `  ${what} (${where})`).join('\n') || '  nothing odd'}`,
);
console.log(`Pictures are in ${out}`);
process.exit(checks.every((c) => c.ok) ? 0 : 1);
