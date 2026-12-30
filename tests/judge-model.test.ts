import { afterEach, expect, test } from 'vitest';
import { createAppleModel } from '../server/judge/apple.ts';
import type { PlaceModel } from '../server/judge/types.ts';

// A stand-in for the Swift helper. What is typed says how it behaves: "slow yes" answers yes after 150 ms.
const fake = `
  console.log('{"ready":true}');
  require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
    const { id, typed } = JSON.parse(line);
    if (typed === 'crash') process.exit(1);
    if (typed === 'refuse') return console.log(JSON.stringify({ id, error: 'guardrailViolation' }));
    setTimeout(() => console.log(JSON.stringify({ id, same: typed.endsWith('yes') })), typed.startsWith('slow') ? 150 : 0);
  }).on('close', () => process.exit());
`;
let model: PlaceModel;
const run = (script: string) => (model = createAppleModel({ command: [process.execPath, '-e', script] }));
const same = (typed: string, ms = 2000) => model.same('town', typed, 'Rome, Italy', ms);
afterEach(() => model.close());

test('each answer goes to the question that asked for it', async () => {
  run(fake);
  expect(model.name).toBeNull();
  await model.ready();
  expect(model.name).toBe('Apple on-device model');
  expect(await Promise.all([same('slow yes'), same('no'), same('refuse')]))
    .toEqual([true, false, null]);
});

test('a late answer is dropped, not given to the next question', async () => {
  run(fake);
  await model.ready();
  expect(await same('slow yes', 50)).toBeNull();
  expect(await same('slow no')).toBe(false); // the late yes arrives while this one waits
});

test('it comes back after a crash', async () => {
  run(fake);
  await model.ready();
  expect(await same('crash')).toBeNull();
  expect(model.name).toBeNull();
  await expect.poll(() => same('yes')).toBe(true);
});

test('it gives up quietly when it cannot work', async () => {
  run(`console.log('{"ready":false,"why":"testing"}')`);
  await model.ready();
  expect(model.name).toBeNull();
  expect(await same('yes')).toBeNull();
});

test('it gives up after five deaths in a row', { timeout: 15_000 }, async () => {
  run('process.exit(1)');
  await model.ready();
  expect(await same('yes')).toBeNull();
});
