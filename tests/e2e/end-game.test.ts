/** Starting from scratch over real sockets: from the host's phone, and from the TV. */
import { afterEach, beforeEach, expect, test } from 'vitest';
import { RULES } from '../../shared/rules.ts';
import { Album, hurry, Night, Phone } from './night.ts';

const REAL = { ...RULES };
let night: Night, album: Album;
beforeEach(async () => {
  hurry({ turnSeconds: 5 });
  album = new Album(60);
  night = new Night(album.library);
  night.faces = true;
  await night.open();
  await night.setUp(3000);
  for (const name of ['Ana', 'Ben']) await night.add(name);
  await night.checkPhotos((n) => n > 0);
  await night.until('a lobby that can start', (g) => g.lobby!.canStart);
});
afterEach(async () => { await night.close(); Object.assign(RULES, REAL); });

const idle = () => night.until('the first screen', (g) => g.phase === 'idle');

test('the host ends a running game: nothing of it is left but the photo decisions, and a new one can be set up', async () => {
  night.host.send({ type: 'host', action: 'start' });
  await night.until('the guessing', (g) => g.phase === 'guessing');
  const before = new Map(album.said), code = night.host.game!.code, ben = night.players.get('Ben')!, old = ben.token;

  ben.send({ type: 'end-game' });
  await ben.until('a refusal', () => ben.refusals.includes('not-allowed'));
  expect(night.game.phase).toBe('guessing');

  night.host.send({ type: 'end-game' });
  await idle();
  expect(night.game).toMatchObject({ code: '', players: [], photo: null, target: RULES.defaultTarget });
  await ben.until('to be out', () => !ben.token && !ben.you);
  expect(album.said).toEqual(before);
  expect([...before.values()]).toContain('tossed');

  // Without the old host's token, as if someone else sets it up.
  night.players.clear();
  await night.setUp(1000);
  expect(night.game).toMatchObject({ target: 1000, players: [] });
  expect(night.game.code).not.toBe(code);
  ben.send({ type: 'hello', token: old });
  // Ben's face is free again too.
  const cam = new Phone(night, 'Cam', 'yellow');
  await cam.connect();
  cam.send({ type: 'join', code: night.game.code, name: 'Cam', hat: 'yellow', personId: 'lib-person-Ben' });
  await cam.until('Cam to be in', () => !!cam.you);
  expect(cam.you!.person!.name).toBe('Ben');
  night.players.set('Cam', cam);
  await night.until('Cam alone', (g) => g.players.length === 1 && g.players[0]!.score === 0);
  expect(ben.you).toBeNull();
  expect(night.wrong).toEqual([]);
});

test('the TV can end a game when the host’s phone is gone, and does nothing else', async () => {
  night.host.drop();
  night.tv.send({ type: 'host', action: 'start' });
  night.tv.send({ type: 'end-game' });
  await idle();
  // Once more, with no game left.
  night.tv.send({ type: 'end-game' });
  await night.setUp(2000);
  expect(night.game).toMatchObject({ phase: 'lobby', players: [] });
  expect(night.wrong).toEqual([]);
});

test('a phone that hasn’t joined can’t end the game', async () => {
  const guest = new Phone(night, 'Eve', 'green');
  await guest.connect();
  guest.send({ type: 'end-game' });
  await guest.until('a refusal', () => guest.refusals.includes('not-allowed'));
  expect(night.game.phase).toBe('lobby');
});
