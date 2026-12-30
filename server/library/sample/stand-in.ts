/** A pretend Immich, for playing with sample photos and for tests. */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import { VIEW_ONLY_PERMISSIONS } from '../../immich/client.ts';
import { FAMILY, HIDDEN_PERSON, sampleAlbum, type SamplePhoto, type Who } from './album.ts';
import { layout, paint, portrait } from './painter.ts';

/** What somebody has done to a photo in the pretend Immich since. */
export interface Change {
  checksum?: string;
  thumbhash?: string;
  isEdited?: boolean;
  isTrashed?: boolean;
  visibility?: 'timeline' | 'archive' | 'locked';
  /** Deleted for good. */
  gone?: boolean;
  /** The photo lies in an external library, and when its file was last changed. */
  libraryId?: string;
  fileModifiedAt?: string;
  /** Another picture for this file. */
  picture?: Redo;
  /**
   * The picture made by an edit. As in Immich, it is only sent to someone who asks for it, and until it is made the
   * other one is sent.
   */
  edited?: Redo;
}
type Redo = (picture: Buffer) => Promise<Buffer>;
export const mirrored: Redo = (picture) => sharp(picture).flop().jpeg().toBuffer();
export const savedAgain: Redo = (picture) => sharp(picture).jpeg({ quality: 60 }).toBuffer();

export interface StandInOptions {
  cacheDir: string;
  /** The address it answers on. Only this computer by default. */
  host?: string;
  key?: string;
  version?: [number, number, number];
  permissions?: string[];
  album?: SamplePhoto[];
  changes?: Map<string, Change>;
  /** Waits this long before each page of photo details, so a test can watch the progress. */
  slowMs?: number;
  /** While true, every connection is dropped, as if Immich went offline. */
  broken?: () => boolean;
}

export interface StandIn {
  url: string;
  key: string;
  /** Every request received, so tests can prove the game only ever looked. */
  requests: { method: string; path: string; body: string; withKey: boolean }[];
  options: StandInOptions;
  close(): Promise<void>;
}

/** One request, and the ways to answer it. */
interface Call {
  url: URL;
  body: string;
  /** The id in the path, or an empty text for a path without one. */
  id: string;
  json(status: number, value: unknown): void;
  image(data: Buffer): void;
}
interface Route {
  method: 'GET' | 'POST';
  path: RegExp;
  /** Without this permission on the key, Immich answers 403. */
  needs?: string;
  answer(call: Call): unknown;
}

/** A pretend Immich that answers the same requests as version 4, for sample mode and tests. */
export async function startStandIn(options: StandInOptions): Promise<StandIn> {
  const album = options.album ?? sampleAlbum();
  const changes = (options.changes ??= new Map<string, Change>());
  const key = options.key ?? 'sample-key';
  const requests: StandIn['requests'] = [];
  const routes = routesFor(options, album, changes);

  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://stand-in');
    if (options.broken?.()) return void req.socket.destroy();
    const body = await read(req);
    requests.push({ method: req.method!, path: req.url!, body, withKey: req.headers['x-api-key'] !== undefined });
    const json = (status: number, value: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    const image = (data: Buffer) => {
      res.writeHead(200, { 'content-type': 'image/jpeg' });
      res.end(data);
    };
    try {
      // The version is the only thing Immich tells anyone, key or not.
      if (url.pathname === '/api/server/version') {
        const [major, minor, patch] = options.version ?? [4, 0, 1];
        return json(200, { major, minor, patch, prerelease: null, featureLevel: 1 });
      }
      if (req.headers['x-api-key'] !== key) return json(401, { message: 'Invalid API key' });
      const route = routes.find((r) => r.method === req.method && r.path.test(url.pathname));
      if (!route) return json(403, { message: 'The stand-in only answers the requests the game needs' });
      const permissions = options.permissions ?? VIEW_ONLY_PERMISSIONS;
      if (route.needs && !permissions.includes(route.needs) && !permissions.includes('all')) return json(403, {});
      await route.answer({ url, body, id: route.path.exec(url.pathname)?.[1] ?? '', json, image });
    } catch (error) {
      return json(500, { message: String(error) });
    }
  });
  await new Promise<void>((done) => server.listen(0, options.host ?? '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    key,
    requests,
    options,
    close: () =>
      new Promise((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
}

/** Everything the game may ask Immich, except the version. */
function routesFor(options: StandInOptions, album: SamplePhoto[], changes: Map<string, Change>): Route[] {
  const byId = new Map(album.map((p) => [p.id, p]));
  const photoOf = (id: string) => (changes.get(id)?.gone ? undefined : byId.get(id));

  /** The picture as it is now. As in Immich, an edit only shows to someone who asks for it. */
  async function pictureOf(photo: SamplePhoto, url: URL): Promise<Buffer> {
    const { edited, picture } = changes.get(photo.id) ?? {};
    const redo = (url.searchParams.get('edited') === 'true' ? edited : undefined) ?? picture;
    const painted = await paint(photo, options.cacheDir);
    return redo ? redo(painted) : painted;
  }

  return [
    {
      method: 'GET',
      path: /^\/api\/api-keys\/me$/,
      answer: ({ json }) =>
        json(200, {
          id: FAMILY.ana.id,
          name: 'Sample',
          permissions: options.permissions ?? VIEW_ONLY_PERMISSIONS,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        }),
    },
    {
      method: 'GET',
      path: /^\/api\/people$/,
      needs: 'person.read',
      answer({ url, json }) {
        const everyone = [...Object.values(FAMILY).map((p) => ({ ...p, isHidden: false })), HIDDEN_PERSON];
        const size = Number(url.searchParams.get('size') ?? 500);
        const page = Number(url.searchParams.get('page') ?? 1);
        json(200, {
          total: everyone.length,
          hidden: 1,
          people: everyone.slice((page - 1) * size, page * size),
          hasNextPage: page * size < everyone.length,
        });
      },
    },
    {
      method: 'GET',
      path: /^\/api\/people\/([0-9a-f-]+)\/thumbnail$/,
      async answer({ id, json, image }) {
        const who = (Object.keys(FAMILY) as Who[]).find((w) => FAMILY[w].id === id);
        return who && who !== 'stranger' ? image(await portrait(who)) : json(404, {});
      },
    },
    {
      method: 'POST',
      path: /^\/api\/search\/metadata$/,
      needs: 'asset.read',
      async answer({ body, json }) {
        if (options.slowMs) await new Promise((done) => setTimeout(done, options.slowMs));
        const q = JSON.parse(body) as { filter?: Filter; size?: number; cursor?: string };
        // Immich refuses the filters of older versions next to the new one.
        const old = Object.keys(q).filter((k) => !SEARCH_FIELDS.includes(k));
        if (q.filter && old.length) return json(400, { message: `Cannot combine filter with ${old.join(', ')}` });
        const items = album.filter((p) => photoOf(p.id) && matches(p, changes.get(p.id), q.filter));
        const from = q.cursor ? Number(Buffer.from(q.cursor, 'base64url').toString()) : 0;
        // Deliberately smaller than asked for, so following the cursor is always exercised.
        const size = Math.min(q.size ?? 250, 100);
        const next = from + size < items.length ? Buffer.from(String(from + size)).toString('base64url') : null;
        json(200, {
          assets: {
            count: size,
            nextPage: null,
            nextCursor: next,
            items: items.slice(from, from + size).map((p) => asAsset(p, changes.get(p.id))),
          },
        });
      },
    },
    {
      method: 'GET',
      path: /^\/api\/faces$/,
      needs: 'face.read',
      answer({ url, json }) {
        const photo = photoOf(url.searchParams.get('id') ?? '');
        return photo ? json(200, facesIn(photo, changes.get(photo.id))) : json(404, {});
      },
    },
    {
      method: 'GET',
      path: /^\/api\/assets\/([0-9a-f-]+)\/thumbnail$/,
      needs: 'asset.view',
      async answer({ url, id, json, image }) {
        const photo = photoOf(id);
        if (url.searchParams.get('size') !== 'preview') return json(403, { message: 'The game only needs previews' });
        return photo ? image(await pictureOf(photo, url)) : json(404, {});
      },
    },
    {
      method: 'GET',
      path: /^\/api\/assets\/([0-9a-f-]+)\/original$/,
      needs: 'asset.download',
      async answer({ url, id, json, image }) {
        const photo = photoOf(id);
        if (!photo) return json(404, {});
        // Twice as big as the preview, and with something about the photo inside, as a camera would.
        const picture = await pictureOf(photo, url);
        const { width } = await sharp(picture).metadata();
        const original = sharp(picture)
          .resize(width! * 2)
          .withExif({ IFD0: { ImageDescription: `${photo.taken.slice(0, 7)} ${photo.city}` } });
        image(await original.jpeg().toBuffer());
      },
    },
  ];
}

const SEARCH_FIELDS = ['filter', 'size', 'cursor', 'withExif', 'withPeople', 'orderBy', 'withStacked'];

/** Immich gives the places of faces in the edited picture. */
function facesIn(photo: SamplePhoto, { edited, picture }: Change = {}) {
  const { width, height, faces } = layout(photo);
  const isMirrored = (edited ?? picture) === mirrored;
  return faces.map((f, i) => ({
    id: `33333333-0000-4000-8000-${String(i).padStart(12, '0')}`,
    imageWidth: width,
    imageHeight: height,
    boundingBoxX1: isMirrored ? width - f.x2 : f.x1,
    boundingBoxY1: f.y1,
    boundingBoxX2: isMirrored ? width - f.x1 : f.x2,
    boundingBoxY2: f.y2,
    person: { ...FAMILY[f.who], isHidden: false },
  }));
}

type Filter = Record<string, Record<string, unknown>>;

/** As in Immich, photos in the trash are found too unless they are left out by name. */
function matches(p: SamplePhoto, now: Change = {}, filter: Filter = {}): boolean {
  return Object.entries(filter).every(([field, rule]) => {
    if (field === 'type') return rule.eq === (p.type ?? 'IMAGE');
    if (field === 'visibility') return rule.eq === (now.visibility ?? 'timeline');
    throw new Error(`The stand-in does not know the filter "${field}"`);
  });
}

/** A photo as Immich describes it. The names marked SECRET must never turn up in the game, and tests look for them. */
function asAsset(p: SamplePhoto, now: Change = {}) {
  const plan = layout(p);
  return {
    id: p.id,
    type: p.type ?? 'IMAGE',
    visibility: now.visibility ?? 'timeline',
    isTrashed: now.isTrashed ?? false,
    libraryId: now.libraryId ?? null,
    isArchived: false,
    isOffline: false,
    isEdited: now.isEdited ?? false,
    isFavorite: p.favorite,
    hasMetadata: true,
    checksum: now.checksum ?? `sum-${p.id}`,
    duplicateId: p.duplicateId,
    duration: null,
    thumbhash: now.thumbhash ?? `hash-${p.id}`,
    ownerId: FAMILY.ana.id,
    originalFileName: `SECRET_${p.city}_${p.seed}.jpg`,
    originalPath: `/secret/path/${p.id}.jpg`,
    width: plan.width,
    height: plan.height,
    localDateTime: p.taken,
    fileCreatedAt: p.taken,
    fileModifiedAt: now.fileModifiedAt ?? p.taken,
    createdAt: p.taken,
    updatedAt: p.taken,
    exifInfo: {
      city: p.city,
      state: p.state,
      country: p.country,
      model: p.camera,
      make: null,
      latitude: p.lat,
      longitude: p.lon,
      dateTimeOriginal: p.undated ? null : p.taken,
    },
    people: p.who.map((w) => ({ ...FAMILY[w], isHidden: false, birthDate: null, thumbnailPath: '' })),
  };
}

async function read(req: IncomingMessage): Promise<string> {
  const parts: Buffer[] = [];
  for await (const part of req) parts.push(part as Buffer);
  return Buffer.concat(parts).toString('utf8');
}
