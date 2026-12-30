/**
 * Plays a real game on the real screens and looks for leaked answers:
 *   BASE=http://localhost:4797 node scripts/play.mjs <folder> [--photos N]
 * Start it on a server with no game going, on the same machine (it looks the answers up in the library).
 * It approves photos and tosses one for good, so point it at the sample library.
 */
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { MONTHS } from '../shared/rules.ts';

const args = process.argv.slice(2);
const at = args.indexOf('--photos');
const limit = at < 0 ? 2 : Number(args.splice(at, 2)[1]);
const [out = 'test-results/play'] = args;
const BASE = (process.env.BASE ?? 'http://localhost:4797').replace(/\/$/, '');
if (!(limit >= 1)) throw new Error('--photos needs a number, 1 or more');
mkdirSync(out, { recursive: true });

// ---------- Checks, waiting, pictures ----------

const checks = [];
const errors = [];
const frames = [];
const images = [];
const pages = {};
const latest = {};
const shot = (who, name) => pages[who].screenshot({ path: `${out}/${name}.png` });
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40);
async function check(name, ok, why = '') {
  checks.push({ name, ok: !!ok, why });
  if (!ok) for (const who of Object.keys(pages)) await shot(who, `failed-${slug(name)}-${who}`).catch(() => {});
}
async function until(what, test, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) {
    const got = await test();
    if (got) return got;
  }
  const g = latest.tv;
  throw new Error(
    `waited ${ms / 1000}s for ${what} (TV: ${g ? `${g.phase}, photo ${g.photoNumber}, turn ${g.turn?.status ?? 'none'}` : 'no state yet'})`,
  );
}
const see = (locator, what, ms) => until(what, () => locator.first().isVisible(), ms);

// ---------- Pages, with everything they receive ----------

const browser = await chromium.launch();
async function open(who, path) {
  const viewport = who === 'tv' ? { width: 1920, height: 1080 } : { width: 430, height: 763 };
  const page = await (await browser.newContext({ viewport })).newPage();
  page.setDefaultTimeout(15000);
  pages[who] = page;
  delete latest[who];
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  // A face without a picture is a 404 on purpose.
  page.on(
    'console',
    (m) =>
      m.type() === 'error' &&
      !m.location().url.endsWith('/face') &&
      errors.push(`${who}: ${m.text()} ${m.location().url}`),
  );
  page.on('response', (r) => {
    if (new URL(r.url()).pathname.startsWith('/img/'))
      images.push({ who, id: r.url().split('/').at(-1), status: r.status(), headers: r.headers() });
  });
  page.on(
    'websocket',
    (ws) =>
      ws.url().includes('/ws?role=') &&
      ws.on('framereceived', ({ payload }) => {
        const message = JSON.parse(String(payload));
        if (message.type === 'state') latest[who] = message.game;
        frames.push({ who, message, game: latest[who] });
      }),
  );
  await page.goto(BASE + path);
  return page;
}
const tv = () => latest.tv;
const cubsSeated = () =>
  until('the cubs to finish waddling in', () =>
    pages.tv.evaluate(() =>
      document
        .getAnimations()
        .every(
          (a) =>
            a.playState === 'finished' ||
            a.effect.getComputedTiming().endTime === Infinity ||
            !a.effect.target?.closest('.cub'),
        ),
    ),
  );
const button = (who, name) => pages[who].getByRole('button', { name });
async function join(who, code) {
  const page = pages[who];
  if (code) await page.getByLabel('Room code').fill(code);
  await page.getByLabel('Your name').fill(who);
  const find = page.getByRole('button', { name: 'Find your face' });
  if (await find.isVisible()) {
    await find.click();
    await pickFace(who, who === 'Cam' ? 'Ana' : who);
  }
  await page.locator('button[type=submit]').click();
}
/** Searches with the first two letters, as somebody would. */
async function pickFace(who, name) {
  const page = pages[who];
  await page.getByLabel('Search by name').fill(name.slice(0, 2).toLowerCase());
  await page.locator('.face:not(.loading)', { hasText: name }).first().waitFor();
  if (who === 'Ben') await shot(who, 'phone-who');
  await page.locator('.face', { hasText: name }).first().click();
}

// ---------- The answers, from the library ----------

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
async function get(path) {
  const res = await fetch(BASE + path, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`GET ${path} gave ${res.status}`);
  return res;
}
const picture = async (path) => Buffer.from(await (await get(path)).arrayBuffer());
const known = new Map();
const libraryIds = new Set();
const answers = new Map();
const played = new Set();
async function readLibrary() {
  const all = [];
  for (let total = 1; all.length < total;) {
    const part = await (await get(`/api/library/photos?group=approved&offset=${all.length}&limit=100`)).json();
    if (!part.photos.length) break;
    all.push(...part.photos);
    total = part.total;
  }
  const todo = [...all];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let p; (p = todo.pop());) {
        const comma = p.place.lastIndexOf(', ');
        const [month, year] = p.date.split(' ');
        libraryIds.add(p.id);
        const key = hash(await picture(`/api/library/photos/${p.id}/picture`));
        known.set(key, [
          ...(known.get(key) ?? []),
          { place: p.place.slice(comma + 2), city: p.place.slice(0, comma), year, month, people: p.people },
        ]);
      }
    }),
  );
}
async function answerFor(photo) {
  const bytes = await picture(photo.url);
  const key = hash(bytes);
  const found = [...new Map((known.get(key) ?? []).map((a) => [JSON.stringify(a), a])).values()];
  if (found.length !== 1)
    throw new Error(`${found.length} approved library photos have the same bytes as ${photo.url}`);
  answers.set(photo.id, found[0]);
  played.add(key);
  if (libraryIds.has(photo.id)) await check('Photo ids are random', false, 'the TV got the library id');
  if (bytes.includes('Exif\0\0') || bytes.includes('http://ns.adobe.com/xap/'))
    await check('Pictures hold no metadata', false, photo.url);
  return found[0];
}

// ---------- Guessing ----------

/**
 * Odd photos fill in the boxes from the back, and the city brings the country along: correct, close, steal. Even
 * photos: wrong, correct, close, steal.
 */
function plan(photo, turn, right, label) {
  const { place, city } = right;
  const year = Number(right.year);
  const month = MONTHS.indexOf(right.month) + 1;
  const nearMonth = month === 12 ? 11 : month + 1;
  const all = { place, city, year, month };
  const wrongPlace = (label === 'STATE' ? ['Ohio', 'Texas'] : ['Peru', 'Kenya']).find((p) => p !== place);
  const steps =
    photo % 2
      ? [
          ['correct', { month }],
          ['close', { place: wrongPlace, year: year - 1 }],
          ['steal', { city, year }],
        ]
      : [
          ['wrong', { place: wrongPlace }],
          ['correct', { place, city }],
          ['close', { month: nearMonth }],
          ['steal', all],
        ];
  const [kind, guess] = steps[turn - 1] ?? [null, all];
  return { kind, guess };
}
let triedSuggestions = false;
async function fill(who, guess) {
  const form = pages[who].locator('form.turn');
  const boxes = {
    place: form.locator('.suggest input').nth(0),
    city: form.locator('.suggest input').nth(1),
    year: form.locator('select').nth(0),
    month: form.locator('select').nth(1),
  };
  for (const [key, value] of Object.entries(guess)) {
    if (tv().parts.find((p) => p.key === key).state === 'solved') continue;
    if (key === 'year' || key === 'month') {
      await boxes[key].selectOption(String(value));
      continue;
    }
    if (!triedSuggestions) {
      triedSuggestions = true;
      await boxes[key].fill(value.slice(0, 3));
      const some = await see(form.getByRole('option'), 'suggestions', 4000).catch(() => false);
      await check('Typing three letters brings suggestions', some, `nothing for the first three letters of the ${key}`);
    }
    await boxes[key].fill(value);
    await boxes[key].blur(); // Closes the suggestions, which would cover the next box.
  }
}
/** Whoever's phone says so, or null once the answer is on. */
const whoIsUp = () =>
  until("someone's phone to say they're up, or the answer", async () => {
    if (tv().phase === 'answer') return { up: null };
    for (const who of ['Ana', 'Ben', 'Cam'])
      if (await pages[who].locator('form.turn:not(.locked) h1', { hasText: "You're up" }).isVisible())
        return { up: who };
  }).then((r) => r.up);

async function dropCam() {
  const before = tv().players.find((p) => p.name === 'Cam');
  await pages.Cam.context().close();
  delete pages.Cam;
  const gone = await see(
    pages.tv.locator('.cub.away', { hasText: 'Cam' }).getByText('dropped off'),
    'Cam to be dropped on the TV',
    6000,
  ).catch((e) => e);
  await check('The TV shows Cam as dropped off', gone === true, gone.message);
  await shot('tv', 'tv-dropped');
  await open('Cam', '/join');
  await see(pages.Cam.getByLabel('Room code'), 'the join page for the new Cam');
  await join('Cam', tv().code);
  await see(pages.Cam.getByRole('list', { name: 'Points' }), 'Cam to be back in the game', 6000);
  const now = tv().players.filter((p) => p.name === 'Cam');
  const shown = await pages.Cam.locator('.players .me b').innerText();
  await check(
    'Cam gets the seat and score back',
    now.length === 1 &&
      now[0].id === before.id &&
      now[0].score === before.score &&
      shown === before.score.toLocaleString('en-US'),
    `had ${before.score}, the phone shows ${shown}`,
  );
  if (!before.score) await check('Cam had points to get back', false, 'the score was 0, so this proves little');
}
async function reloadBen() {
  await pages.Ben.reload();
  const back = await see(
    pages.Ben.getByRole('list', { name: 'Points' }),
    'Ben to come back after a reload',
    6000,
  ).catch((e) => e);
  await check('Ben is back after a reload without joining', back === true, back.message);
}

const seen = new Set();
async function playPhoto(n) {
  await until(
    `photo ${n} on the TV`,
    async () =>
      tv().phase === 'reveal' &&
      tv().photoNumber === n &&
      (await pages.tv.locator('.reveal-photo:not(.loading)').isVisible()),
  );
  await shot('tv', `tv-${n}-reveal`);
  const right = await answerFor(tv().photo);
  const { order, inPhoto, players } = tv();
  const named = (ids) =>
    ids
      .map((id) => players.find((p) => p.id === id).name)
      .sort()
      .join();
  await check(
    `Photo ${n}: whoever is in it goes last`,
    named(inPhoto) === ['Ana', 'Ben', 'Cam'].filter((x) => right.people.includes(x)).join() &&
      order.slice(order.length - inPhoto.length).every((id) => inPhoto.includes(id)),
    `in it: ${named(inPhoto) || 'nobody'}, the library says ${right.people.join() || 'nobody'}`,
  );
  console.log(
    `Photo ${n}: in it ${named(inPhoto) || 'nobody'}, order ${order.map((id) => players.find((p) => p.id === id).name).join()}`,
  );
  let dropped = n !== 2;
  let reloaded = n !== 2;
  for (let turn = 1, up; (up = await whoIsUp()); turn++) {
    if (turn > 8) throw new Error(`photo ${n} is still going after 8 turns`);
    if (!dropped && up !== 'Cam') {
      dropped = true;
      await dropCam();
    } else if (!reloaded && up !== 'Ben') {
      reloaded = true;
      await reloadBen();
    }
    const { kind, guess } = plan(n, turn, right, tv().parts[0].label);
    const last = tv().result?.id ?? 0;
    await fill(up, guess);
    if (turn === 1) {
      await pages.tv.waitForTimeout(400); // Typing reaches the TV a moment later.
      await shot('tv', `tv-${n}-guessing`);
      await shot(up, `phone-${n}-turn`);
      await shot(up === 'Ben' ? 'Ana' : 'Ben', `phone-${n}-waiting`);
    }
    await button(up, 'SEND GUESS').click();
    const result = await until(`the result of ${up}'s guess`, () => tv().result?.id > last && tv().result, 9000).catch(
      async (e) => {
        throw new Error(
          `${e.message}. ${up}'s phone says: ${(await pages[up].getByRole('alert').allInnerTexts()).join(' ') || 'nothing wrong'}`,
        );
      },
    );
    if (kind) await check(`Photo ${n}, turn ${turn} (${up}) is ${kind}`, result.kind === kind, `it was ${result.kind}`);
    if (!seen.has(result.kind)) {
      seen.add(result.kind);
      await pages.tv.waitForTimeout(result.kind === 'steal' ? 1000 : 600);
      await shot('tv', `tv-result-${result.kind}`);
    }
  }
  const title = `${right.city}, ${right.place} · ${right.month} ${right.year}`;
  const parts = pages.tv.locator('.panel .title', { hasText: right.city });
  await see(parts, 'the answer on the TV', 5000);
  const said = (await parts.first().innerText()).replace(/\s+/g, ' ');
  await check(
    `Photo ${n}: the TV shows the answer`,
    [right.city, right.place, right.month, right.year].every((x) => said.includes(x)),
    `"${said}" instead of "${title}"`,
  );
  await shot('tv', `tv-${n}-answer`);
  await shot('Ben', `phone-${n}-answer`);
}

// ---------- Leaks ----------

const has = (text, word, flags = 'u') =>
  new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, flags).test(text);
const mentions = (text, right, key) => has(text, right[key], key === 'month' ? 'u' : 'iu');
const UUID = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;
/** Every text and number in a message, except what players typed and the values of the four parts. */
function* values(x, path = '') {
  if (x && typeof x === 'object') {
    for (const [k, v] of Object.entries(x))
      if (!/^(typing|boxes|lastGuess)$/.test(k) && !/\.parts\.\d+\.value$/.test(`${path}.${k}`))
        yield* values(v, `${path}.${k}`);
  } else if (typeof x === 'string') yield [path, x.replace(UUID, '')];
  else if (typeof x === 'number' && !/\.(width|height|score|target|gained|lost|stole|points)$/.test(path))
    yield [path, String(x)];
}
/** A year's hint names the ends of its decade, and either may be the year. */
const isDecade = (path, text) => /\.parts\.\d+\.hint$/.test(path) && /^(\d{3}0-\d{3}9|since \d{3}0)$/.test(text);
function findLeaks() {
  const leaks = new Set();
  let looked = 0;
  for (const { who, message, game } of frames) {
    const right = answers.get(game?.photo?.id);
    if (!right || !['reveal', 'guessing'].includes(game.phase)) continue;
    looked++;
    const solved = game.parts
      .filter((p) => p.state === 'solved')
      .map((p) => p.value)
      .join(' ');
    for (const { key, state, value } of game.parts) {
      if (state === 'solved') continue;
      if (state === 'open' && value !== null)
        leaks.add(`${who}: photo ${game.photoNumber}, open ${key} came with a value`);
      if (mentions(solved, right, key)) continue; // New York, New York.
      for (const [path, text] of values(message))
        if (!(key === 'year' && isDecade(path, text)) && mentions(text, right, key))
          leaks.add(`${who}: photo ${game.photoNumber}, unsolved ${key} in ${message.type}${path}`);
    }
  }
  for (const { who, id, headers } of images) {
    const right = answers.get(id);
    if (right)
      for (const [name, value] of Object.entries(headers))
        if (!/^(date|content-length)$/.test(name))
          for (const key of ['place', 'city', 'year', 'month'])
            if (mentions(decodeURIComponent(value.replace(/%(?![0-9a-f]{2})/gi, '')), right, key))
              leaks.add(`${who}: ${key} in the ${name} header of a picture`);
  }
  return { leaks: [...leaks], looked };
}

// ---------- The evening ----------

let tossed = null;
async function keepAll(who) {
  const page = pages[who];
  const asks = page.getByRole('heading', { name: 'OK to play with?' });
  const kicker = page.locator('.kicker');
  await until(`${who}'s photo check`, () =>
    page.locator('.phone h1', { hasNotText: /Join the game|Finding/ }).isVisible(),
  );
  let count = 0;
  for (; await asks.isVisible(); count++) {
    const img = page.locator('.wood img');
    const before = await kicker.innerText();
    await until(`${who}'s picture to load (${before})`, () => img.evaluate((i) => i.complete && i.naturalWidth > 0));
    const toss = who === 'Ben' && !tossed;
    if (toss) {
      tossed = hash(await picture(await img.getAttribute('src')));
      await shot(who, 'phone-check');
    }
    await button(who, toss ? 'TOSS' : 'KEEP').click();
    await until(
      `the photo after "${before}" on ${who}'s phone`,
      async () => !(await asks.isVisible()) || (await kicker.innerText()) !== before,
    );
  }
  return count;
}
async function evening() {
  await open('tv', '/tv');
  await until('the first state on the TV', tv);
  if (tv().phase !== 'idle') throw new Error(`a game is already going (${tv().phase}). Restart the server first`);
  await see(pages.tv.locator('.join-qr[src]'), 'the code on the idle TV');
  await shot('tv', 'tv-idle');

  const ana = await open('Ana', '/host');
  await ana.getByRole('radio', { name: /1,000/ }).click();
  await shot('Ana', 'host-points');
  await button('Ana', 'OPEN THE LOBBY').click();
  await ana.waitForURL(/\/join\?code=/).catch(async () => {
    throw new Error(`the lobby did not open: ${(await ana.getByRole('alert').allInnerTexts()).join(' ')}`);
  });
  await join('Ana');

  await see(pages.tv.locator('.join-code'), 'the room code on the TV');
  const code = (await pages.tv.locator('.join-code').innerText()).trim();
  const ben = await open('Ben', '/join');
  await see(ben.getByLabel('Room code'), "Ben's join page");
  await join('Ben', code === 'ZZZZ' ? 'YYYY' : 'ZZZZ');
  const refused = await see(ben.getByRole('alert'), 'an error for the wrong code', 5000).catch((e) => e);
  await check(
    'A wrong code shows an error and keeps the name',
    refused === true && (await ben.getByLabel('Your name').inputValue()) === 'Ben',
    refused.message ?? 'the name is gone',
  );
  await shot('Ben', 'phone-join-wrong-code');
  await join('Ben', code);
  await until('Ben to be in', () => tv().players.length === 2);
  await open('Cam', '/join');
  await see(pages.Cam.getByLabel('Room code'), "Cam's join page");
  await shot('Cam', 'phone-join');
  await join('Cam', code);
  // Cam picked Ana's face by mistake, is asked, and picks again.
  await see(pages.Cam.getByText('Ana already picked Ana’s face.'), 'the question about picking the same face');
  await shot('Cam', 'phone-same-face');
  await button('Cam', 'PICK AGAIN').click();
  await pickFace('Cam', 'Cam');
  await pages.Cam.locator('button[type=submit]').click();
  await until('all three to be in', () => tv().players.length === 3);
  await see(pages.Cam.getByRole('button', { name: 'You: Cam' }), "Cam's own name in the lobby");
  await cubsSeated();
  await shot('tv', 'tv-lobby');

  const counts = await Promise.all(['Ana', 'Ben', 'Cam'].map(keepAll));
  console.log(`Photos checked by Ana, Ben and Cam: ${counts.join(', ')}`);
  await readLibrary();
  await until('START THE GAME to work', () => button('Ana', 'START THE GAME').isEnabled(), 20000).catch(async (e) => {
    throw new Error(`${e.message}. The TV says: ${await pages.tv.locator('.lobby-dock').innerText()}`);
  });
  await shot('tv', 'tv-lobby-ready');
  await shot('Ana', 'phone-ready');
  await button('Ana', 'START THE GAME').click();

  for (let n = 1; n <= limit; n++) {
    await playPhoto(n);
    if (n === 1) await button('Ana', 'NEXT').click();
    await until(
      'the next photo or the winner',
      () => tv().phase === 'winner' || (tv().phase === 'reveal' && tv().photoNumber === n + 1),
    );
    if (tv().phase === 'winner') return finish();
  }
  console.log(`Stopped after ${limit} photo(s), before a winner. The game is still open on the server.`);
}
/** The photos of this game, on a phone to keep and on the TV to look back at. */
async function memoryLane() {
  const { memories } = tv().winner;
  const page = pages.Ben;
  await check(
    'Memory Lane has the photos of this game',
    memories.length > 0 && memories.every((m) => m.title),
    `${memories.length} photos`,
  );
  await page.locator('.lane-door').click();
  await see(page.locator('.lane figure'), 'Memory Lane on a phone');
  await shot('Ben', 'phone-memory-lane');
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('.lane a.keep').first().click()]);
  await check(
    'A photo downloads, named after its answer',
    /\d{4}\.\w+$/.test(file.suggestedFilename()) && !(await file.failure()),
    file.suggestedFilename(),
  );
  await page.locator('.lane .wood').first().click();
  await see(page.locator('.viewer'), 'the photo opened');
  await shot('Ben', 'phone-memory-open');
  await page.locator('.viewer .quiet').click();
  await button('Ben', 'BACK').click();
  await see(pages.tv.locator('.look-back'), 'the look back on the TV', 30000);
  await pages.tv.waitForTimeout(500);
  await shot('tv', 'tv-memory-lane');
}
async function finish() {
  const best = Math.max(...tv().players.map((p) => p.score));
  const names = tv()
    .players.filter((p) => p.score === best)
    .map((p) => p.name);
  const headline = pages.tv.locator('.panel', { hasText: /wins!|tie!/ });
  await see(headline, 'the winner on the TV');
  const said = await headline.first().innerText();
  await check(
    'The TV names the winner',
    names.every((x) => said.includes(x)),
    `it says "${said}", but ${names.join(' and ')} had the most`,
  );
  await pages.tv.waitForTimeout(800);
  await shot('tv', 'tv-winner');
  for (const who of ['Ana', 'Ben', 'Cam']) await shot(who, `phone-winner-${who}`);
  await memoryLane();
  await button('Ana', 'PLAY AGAIN').click();
  await until(
    'the lobby after PLAY AGAIN',
    async () => tv().phase === 'lobby' && (await pages.tv.locator('.join-code').isVisible()),
  );
  const now = tv()
    .players.map((p) => `${p.name} ${p.score}${p.connected ? '' : ' dropped'}`)
    .join(', ');
  await check('PLAY AGAIN brings back the same players', now === 'Ana 0, Ben 0, Cam 0', now);
  await cubsSeated();
  await shot('tv', 'tv-lobby-again');
}

try {
  await evening();
  await check('The game played through', true);
} catch (e) {
  await check('The game played through', false, e.message);
}
if (tossed) await check('The tossed photo never came up', !played.has(tossed), 'it was on the TV');
const { leaks, looked } = findLeaks();
await check(
  `No answer in ${looked} messages before it was solved`,
  looked && !leaks.length,
  leaks.join('; ') || 'no messages to look at',
);
const bad = images.filter((i) => i.status >= 400);
await check(
  `All ${images.length} pictures loaded`,
  images.length && !bad.length,
  bad.map((i) => `${i.who} ${i.status}`).join(', ') || 'none were asked for',
);
await check('No page or console errors', !errors.length, `${errors.length}, listed below`);
await browser.close();

for (const { name, ok, why } of checks) console.log(ok ? `ok      ${name}` : `FAILED  ${name}: ${why}`);
if (images[0]) console.log(`Picture headers: ${JSON.stringify(images[0].headers)}`);
if (errors.length) console.log(`Errors:\n${[...new Set(errors)].join('\n')}`);
console.log(`Pictures are in ${out}`);
process.exit(checks.every((c) => c.ok) ? 0 : 1);
