/** Pictures of every sample screen: node scripts/shots.mjs <folder> [part of a name]. The game must be running. */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
const [out = 'test-results/shots', only = ''] = process.argv.slice(2);
const base = process.env.BASE ?? 'http://localhost:4790';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`${page.url()} ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`${page.url()} ${m.text()}`));
await page.goto(`${base}/demo`);
const links = await page.$$eval('a', (a) => a.map((x) => ({ name: x.textContent, href: x.getAttribute('href') })));
for (const { name, href } of links.filter((l) => l.name.includes(only))) {
  await page.setViewportSize(
    name.startsWith('tv')
      ? { width: 1920, height: 1080 }
      : name.startsWith('library')
        ? { width: 1200, height: 900 }
        : { width: 390, height: 763 },
  );
  await page.goto(base + href);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
  // Cubs still walking in would leave empty floes.
  await page.evaluate(() =>
    document.getAnimations().forEach((a) => a.effect.getComputedTiming().endTime !== Infinity && a.finish()),
  );
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${out}/${name}.png` });
  const wide = await page.evaluate(
    () =>
      document.documentElement.scrollWidth > innerWidth ||
      (location.pathname === '/join' && document.documentElement.scrollHeight > innerHeight + 1),
  );
  if (wide) errors.push(`${name} is bigger than its screen`);
}
await browser.close();
console.log(errors.length ? errors.join('\n') : `No errors in ${links.length} screens.`);
