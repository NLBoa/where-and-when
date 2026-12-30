/**
 * Nights over real sockets where everything goes wrong at once: phones drop and come back, second tabs, players who
 * leave and join again, nonsense messages, restarts and new games. Every message is checked by night.ts, and in the end
 * whoever is left must be able to finish a game. SEED=7 plays one night again.
 */
import { afterEach, expect, test } from 'vitest';
import { RULES } from '../../shared/rules.ts';
import type { ToServer } from '../../shared/types.ts';
import { Album, hurry, NAMES, Night, pause, Phone, random, rightGuess } from './night.ts';

const REAL = { ...RULES };
afterEach(() => void Object.assign(RULES, REAL));

const NONSENSE = [
  { type: 'guess' },
  { type: 'guess', guess: { place: ['x'], city: {}, year: '2019', month: 99 } },
  { type: 'typing', guess: null },
  { type: 'host', action: 'win' },
  { type: 'hello', token: 'wrong' },
  { type: 'check', photoId: 'nothing', keep: true },
  { type: 'person', personId: 'nobody' },
  null,
  [],
] as unknown as ToServer[];

async function chaos(seed: number): Promise<string[]> {
  const roll = random(seed);
  const below = (n: number) => Math.floor(roll() * n);
  const of = <T>(list: readonly T[]) => list[below(list.length)]!;
  const wrong: string[] = [];
  const album = new Album(200);
  const night = new Night(album.library);
  night.faces = true;
  await night.open();
  const log: string[] = [];
  const say = (what: string) => void log.push(`${night.game.phase}: ${what}`);
  try {
    await night.setUp(of(RULES.targets));
    for (const name of NAMES.slice(0, 2 + below(7))) await night.add(name);
    await night.checkPhotos((n) => n % 7 !== 0);
    await night.until('a lobby that can start', (g) => g.lobby!.canStart);
    night.host.send({ type: 'host', action: 'start' });
    await night.until('the first photo', (g) => g.phase === 'reveal');

    for (let step = 0; step < 150; step++) {
      const phone = of([...night.players.values()]);
      const g = night.game;
      const up = g.turn?.status === 'typing' ? night.byId(g.turn.playerId) : undefined;
      const what = below(20);
      if (what < 8 && up?.on) up.guess(roll() < 0.4 ? rightGuess(night) : { city: 'Paris', year: 1990 + below(36), month: 1 + below(12) });
      else if (what < 11) {
        say(`${phone.name} ${phone.on ? 'drops' : 'returns'}`);
        if (phone.on) phone.drop();
        else if (phone.token) await phone.comeBack();
      } else if (what === 11 && phone.on && phone.token) {
        say(`${phone.name} opens a second tab, and closes one`);
        const tab = new Phone(night, phone.name, phone.hat);
        tab.token = phone.token;
        await tab.comeBack();
        of([tab, tab]).drop();
        await pause(20);
        if (!night.game.players.find((p) => p.id === phone.id)?.connected) wrong.push(`${phone.name} is away with a tab still open`);
      } else if (what === 12 && phone.on) phone.send(of(NONSENSE.filter((m) => (m as { type?: string } | null)?.type !== 'hello')));
      else if (what === 13) {
        const all = of([true, false, false]);
        if (all) {
          say('everyone drops');
          for (const p of night.players.values()) if (p.on) p.drop();
          await pause(of([1, 30, 80]));
        }
      } else if (what === 14 && phone.on && roll() < 0.3) {
        say(`${phone.name} leaves and joins again by name`);
        phone.send({ type: 'leave' });
        await phone.until('to be out', () => !phone.you);
        await pause(of([1, 60]));
        await phone.join();
        if (!phone.you) wrong.push(`${phone.name} can’t join again: ${phone.refusals.at(-1)}`);
      } else if (what === 15) for (const p of night.players.values()) if (p.on && p.you?.isHost) p.tap(of(['next', 'never-again']));
      if (what === 16 && roll() < 0.1) {
        say('restart');
        for (const p of night.players.values()) if (p.on && p.you?.isHost) p.send({ type: 'host', action: 'restart' });
      }
      await pause(of([0, 2, 10, 30]));
      if (night.game.phase === 'lobby' || night.game.phase === 'winner') break;
    }

    // Everyone comes back, and a whole game can still be played.
    for (const p of night.players.values()) if (!p.on) await p.comeBack();
    await night.until('everyone to be here', (g) => g.players.every((p) => p.connected));
    // The phones hear it a moment after the TV.
    await pause(50);
    const hosts = [...night.players.values()].filter((p) => p.you?.isHost);
    if (hosts.length !== 1) wrong.push(`${hosts.length} hosts: ${hosts.map((p) => p.name)}`);
    const host = hosts[0]!;
    if (host.name !== 'Ana') wrong.push(`${host.name} is host, not Ana who set it up`);
    if (night.game.phase !== 'lobby') {
      host.send({ type: 'host', action: night.game.phase === 'winner' ? 'play-again' : 'restart' });
      await night.until('the lobby', (g) => g.phase === 'lobby');
    }
    await night.checkPhotos();
    await night.until('to be able to start again', (g) => g.lobby!.canStart);
    host.send({ type: 'host', action: 'start' });
    await night.until('the next game', (g) => g.phase === 'reveal');
    await night.until('its winner', (g) => g.phase === 'winner', 40_000);
  } catch (e) {
    wrong.push(String(e));
  }
  await night.close();
  return [...wrong, ...night.wrong].map((w) => `seed ${seed}: ${w}\n    ${log.slice(-8).join('\n    ')}`);
}

test('a night where everything goes wrong still follows the rules and can be finished', async () => {
  hurry({ turnSeconds: 0.1, hostGraceMs: 60, maxPhotos: 5 });
  const from = Number(process.env.SEED ?? 1);
  const nights = Number(process.env.NIGHTS ?? (process.env.SEED ? 1 : 6));
  const wrong = await Promise.all(Array.from({ length: nights }, (_, i) => chaos(from + i)));
  expect(wrong.flat().slice(0, 8)).toEqual([]);
}, 90_000);
