/**
 * Pictures of the players' sample screens in computer windows: node scripts/wide-shots.mjs <folder> [part of a name]
 * [1033x826,1920x1080]. The game must be running. Lists what doesn't fit.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
const [out = 'test-results/wide', only = '', sizes = '1033x826,1440x790,1920x1080,900x700'] = process.argv.slice(2);
const base = process.env.BASE ?? 'http://localhost:4798';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const first = await browser.newPage();
const errors = [];
await first.goto(`${base}/demo`);
const links = (
  await first.$$eval('a', (a) => a.map((x) => ({ name: x.textContent, href: x.getAttribute('href') })))
).filter((l) => /^(phone-(?!tv)|host|setup)/.test(l.name) && l.name.includes(only));
const todo = sizes.split(',').flatMap((size) => links.map((l) => ({ size, ...l })));
const look = async (page, { size, name, href }) => {
  const [width, height] = size.split('x').map(Number);
  await page.setViewportSize({ width, height });
  await page.goto(base + href);
  await page
    .waitForFunction(() => document.querySelector('.phone') && [...document.images].every((i) => i.complete), null, {
      timeout: 4000,
    })
    .catch(() => {});
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/${name}-${size}.png` });
  const wrong = await page.evaluate(() => {
    const found = [];
    const root = document.documentElement;
    if (root.scrollWidth > innerWidth) found.push('scrolls sideways');
    if (root.scrollHeight > innerHeight + 1) found.push(`scrolls ${root.scrollHeight - innerHeight}px down`);
    const parts = [...document.querySelectorAll('.phone > *')]
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ el, r }) => r.width && getComputedStyle(el).zIndex !== '-1' && !el.matches('.enlarged'));
    for (const { el, r } of parts)
      if (r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.left < 0)
        found.push(`${el.className || el.tagName} is outside`);
    parts.forEach((a, i) =>
      parts.slice(i + 1).forEach((b) => {
        if (
          Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 2 &&
          Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 2
        )
          found.push(`${a.el.className || a.el.tagName} covers ${b.el.className || b.el.tagName}`);
      }),
    );
    return found;
  });
  if (wrong.length) errors.push(`${name} ${size}: ${wrong.join(', ')}`);
};
// A few pages side by side, so all of it takes well under a minute.
await Promise.all(
  Array.from({ length: 6 }, async () => {
    const page = await browser.newPage();
    page.on('pageerror', (e) => errors.push(`${page.url()} ${e.message}`));
    for (let next; (next = todo.shift());) await look(page, next);
  }),
);
await browser.close();
console.log(errors.length ? errors.join('\n') : `Everything fits in ${links.length} screens.`);
