/** Everything open to the home network over HTTP. The shapes are in shared/types.ts. */
import express, { type Express, type Response } from 'express';
import { RULES } from '../../shared/rules.ts';
import type { RoomInfo } from '../../shared/types.ts';
import type { Library, Places } from '../contracts.ts';
import { isOwnPage } from '../net/home.ts';
import type { Hub } from './hub.ts';
import type { Room } from './room.ts';

const text = (v: unknown, most = 100) => (typeof v === 'string' ? v.slice(0, most) : '');
const missing = (res: Response, message: string) => void res.status(404).json({ message });
const jpeg = (res: Response, picture: Buffer) =>
  void res.type('image/jpeg').set('cache-control', 'private, max-age=600').send(picture);

/** What a game page may ask before and during a game. Photos and people go by ids that say nothing about them. */
export function gameRoutes(app: Express, { hub, library, places }: { hub: Hub; library: Library; places: Places }) {
  app.get('/api/room/:code', (req, res) => {
    const { room } = hub;
    if (!room || room.code !== req.params.code.toUpperCase()) return missing(res, 'That isn’t this game’s code.');
    const { phase, players } = room.game.view();
    res.json({
      code: room.code,
      phase,
      players: players.map(({ name, hat, connected }) => ({ name, hat, connected })),
      full: players.length >= RULES.maxPlayers,
    } satisfies RoomInfo);
  });

  app.get('/api/people', async (_req, res) => void res.json({ people: await library.people() }));
  app.get('/api/people/:id/face', async (req, res) => {
    const face = await library.face(req.params.id).catch(() => null);
    return face ? jpeg(res, face) : missing(res, 'There is no picture of this person.');
  });

  app.post('/api/games', express.json({ limit: '32kb' }), (req, res) => {
    if (!isOwnPage(req.headers)) return void res.status(403).json({ message: 'Set up the game from its own page.' });
    const { target, hostToken, playerToken, oneScreen, solo } = (req.body ?? {}) as Record<string, unknown>;
    const alone = RULES.soloPhotos.find((n) => n === solo);
    if (solo !== undefined ? !alone : !RULES.targets.some((t) => t === target))
      return void res.status(400).json({ message: 'That game can’t be set up. Reload the page and try again.' });
    const room = hub.newGame({
      target: alone ? 0 : (target as number),
      solo: alone,
      hostToken: text(hostToken) || undefined,
      playerToken: text(playerToken) || undefined,
      oneScreen: oneScreen === true,
    });
    if (!room) return void res.status(409).json({ message: whyBusy(hub.room) });
    res.json({ code: room.code, hostToken: room.hostToken });
  });

  app.get('/api/suggest', (req, res) => {
    const { kind } = req.query;
    res.json({
      names:
        kind === 'country' || kind === 'state' || kind === 'city'
          ? places.suggest(kind, text(req.query.q), text(req.query.within))
          : [],
    });
  });

  app.get('/img/:id', async (req, res) => {
    const picture = await hub.room?.picture(req.params.id).catch(() => null);
    return picture ? jpeg(res, picture) : missing(res, 'There is no such photo.');
  });
  app.get('/img/:id/full', async (req, res) => {
    const photo = await hub.room?.fullPhoto(req.params.id).catch(() => null);
    if (!photo) return missing(res, 'There is no such photo.');
    if (req.query.save !== undefined) res.attachment(`${fileName(photo.title)}.${photo.ending}`);
    res.type(photo.type).set('cache-control', 'private, max-age=600').send(photo.data);
  });
}

/** Why nobody can set up another game right now. */
function whyBusy(room: Room | null): string {
  if (room?.solo) return 'Someone is playing on their own right now. Try again when they are done.';
  if (room?.oneScreen) return 'A game is going on, played on one screen. End it there first.';
  return 'A game is going on. Join it with its code, which every player can see.';
}

/** Only letters, numbers and a few marks that every computer takes in a file name. */
const fileName = (title: string) =>
  title
    .replace(/[^\p{L}\p{N}'’ -]+/gu, ' ')
    .replace(/ +/g, ' ')
    .trim();
