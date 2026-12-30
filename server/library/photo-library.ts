/** The photo pool: sorts what Immich has, keeps what people decided, and gives out photos to check and to play. */
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { MONTHS, RULES } from '../../shared/rules.ts';
import type {
  LibraryPhoto,
  LibraryStatus,
  MatchCount,
  PersonTile,
  PhotoFilter,
  PhotoGroup,
} from '../../shared/types.ts';
import type { FullPhoto, Library, PlayPhoto } from '../contracts.ts';
import { fieldOf, ImmichError, type ImmichClient } from '../immich/client.ts';
import { fingerprint, lookDistance, looksOf, SAME_LOOK } from '../photos/quality.ts';
import type { FaceBox, Sorter } from '../photos/sorter.ts';
import { copyDetails } from './copy.ts';
import { cardsOf, fits, moments, readPhotos, spread, type Card, type Photo } from './pool.ts';
import { savingProblem, Store } from './store.ts';

export interface Setup {
  /** Its database and its copies of pictures go here. */
  dir: string;
  client: ImmichClient;
  sorter: Sorter;
  source: 'sample' | 'immich';
  address: string | null;
}

const ID = /^[0-9a-f-]{36}$/i;
/** Photos looked at side by side. */
const TOGETHER = 4;
/** Trouble with one photo this many times, and the others go on without it until the next start. */
const ENOUGH = 3;

/**
 * Reads from Immich through `client`, looks at photos with `sorter`, and answers everything else from its own database.
 */
export class PhotoLibrary implements Library {
  private readonly store: Store;
  private readonly setup: Setup;
  private state: LibraryStatus['sorting']['state'] = 'idle';
  private connection: LibraryStatus['connection'] = 'connected';
  private version: string | null = null;
  private message: string | null = null;
  /** Goes up to end the run under way. */
  private turn = 0;
  private running: Promise<void> | null = null;
  private readonly skipped = new Set<string>();
  /** The first wait after trouble with Immich, in milliseconds. */
  patience = 3000;

  private pool: { groups: Photo[][]; byId: Map<string, Photo>; at: number; took: number } | null = null;
  private stale = true;
  private cards: Card[] | null = null;
  /** Which version of a photo people were last shown. */
  private readonly shown = new Map<string, string>();
  private readonly fetching = new Map<string, Promise<Buffer>>();

  constructor(setup: Setup) {
    this.setup = setup;
    this.store = new Store(setup.dir);
    if (this.store.meta('paused')) this.state = 'paused';
  }

  // ---- Copying from Immich and looking at photos ----

  /** Goes on where it stopped, unless somebody paused it. */
  resume(): void {
    if (this.state !== 'paused') this.sorting('start');
  }

  sorting(action: 'start' | 'pause'): void {
    if (action === 'pause') {
      this.turn++;
      this.state = 'paused';
      this.store.setMeta('paused', '1');
      return;
    }
    if (this.state === 'running') return;
    this.store.run("DELETE FROM meta WHERE key = 'paused'");
    this.state = 'running';
    const turn = ++this.turn;
    // One that was just paused finishes its last photos first.
    this.running = Promise.resolve(this.running)
      .then(() => this.work(() => turn !== this.turn))
      .catch((error: unknown) => {
        if (turn !== this.turn) return;
        this.state = 'idle';
        this.trouble(error);
      });
  }

  /** Settles when the run under way has ended. */
  async settled(): Promise<void> {
    await this.running;
  }

  /**
   * One run: copies the details from Immich, and then looks at every photo that is new or changed. `over` says when to
   * stop.
   */
  private async work(over: () => boolean): Promise<void> {
    const { client, sorter } = this.setup;
    this.skipped.clear();
    await this.insist(over, async () => {
      this.version = (await client.check()).version;
      await copyDetails(client, this.store, over);
    });
    if (over()) return;
    this.stale = true;
    await this.tidyUp();
    await sorter.prepare();

    const tries = new Map<string, number>();
    while (!over()) {
      const batch = this.unsorted(60);
      if (!batch.length) break;
      await this.insist(over, async () => {
        let trouble: unknown = null;
        await eachOf(batch, TOGETHER, async (photo) => {
          if (over() || trouble || this.skipped.has(photo.id)) return;
          try {
            await this.sort(photo);
          } catch (error) {
            if (!(error instanceof ImmichError)) {
              // Nothing is wrong with this photo when the disk is full, and the others would go the same way.
              if (savingProblem(error)) trouble ??= error;
              else this.skipped.add(photo.id);
              return;
            }
            const bad =
              error.problem === 'refused' ? (tries.get(photo.id) ?? 0) + (error.status < 500 ? ENOUGH : 1) : 0;
            tries.set(photo.id, bad);
            if (bad >= ENOUGH) this.skipped.add(photo.id);
            else trouble ??= error;
          }
        });
        if (trouble) throw trouble;
      });
    }
    if (!over()) this.state = 'done';
  }

  /** A NAS that restarts comes back by itself, so keep trying. A key that no longer works doesn't. */
  private async insist(over: () => boolean, work: () => Promise<void>): Promise<void> {
    for (let wait = this.patience; !over(); wait = Math.min(60_000, wait * 2)) {
      try {
        await work();
        this.connection = 'connected';
        this.message = null;
        return;
      } catch (error) {
        if (over()) return;
        if (!(error instanceof ImmichError) || !['unreachable', 'refused'].includes(error.problem)) throw error;
        this.trouble(error);
        for (let waited = 0; waited < wait && !over(); waited += 100)
          await new Promise((done) => setTimeout(done, 100));
      }
    }
  }

  /** Says on the library page what went wrong. */
  private trouble(error: unknown): void {
    if (error instanceof ImmichError) {
      this.connection = fieldOf(error.problem) === 'key' ? 'bad-key' : 'offline';
      this.message = error.message;
    } else {
      this.message =
        savingProblem(error) ?? 'Sorting stopped because of a problem on the computer the game runs on.';
      console.error('Photo sorting stopped:', error instanceof Error ? error.message : 'unknown problem');
    }
  }

  /** The photos that still have to be sorted. */
  private readonly left = `FROM photos p LEFT JOIN checks c ON c.photo_id = p.id AND c.version = p.version WHERE (c.photo_id IS NULL OR c.sorter < ?) AND p.id NOT IN (SELECT value FROM json_each(?))`;

  /** New and changed photos, a few from each place at a time, so there is a good mix early on. */
  private unsorted(count: number): Unsorted[] {
    return this.store.all<Unsorted>(
      `SELECT * FROM (SELECT p.id, p.version, p.taken, p.trusted, p.lat, row_number() OVER (PARTITION BY p.city, p.country ORDER BY p.favorite DESC, p.id) AS turn ${this.left}) ORDER BY turn, id LIMIT ?`,
      this.setup.sorter.version,
      JSON.stringify([...this.skipped]),
      count,
    );
  }

  /** Looks at one photo and saves what came of it. */
  private async sort(photo: Unsorted): Promise<void> {
    const { client, sorter } = this.setup;
    const version = sorter.version;
    const [preview, found] = await Promise.all([client.preview(photo.id), client.faces(photo.id)]);
    const faces: FaceBox[] = found
      .filter((f) => f.person?.name?.trim() && f.imageWidth > 0 && f.imageHeight > 0)
      .map((f) => ({
        x: f.boundingBoxX1 / f.imageWidth,
        y: f.boundingBoxY1 / f.imageHeight,
        w: (f.boundingBoxX2 - f.boundingBoxX1) / f.imageWidth,
        h: (f.boundingBoxY2 - f.boundingBoxY1) / f.imageHeight,
      }));
    const s = await sorter.sort(preview, {
      day: photo.taken,
      dateTrusted: !!photo.trusted,
      south: (photo.lat ?? 0) < 0,
      faces,
    });
    // Without a tool that should have answered, the photo is looked at again at the next start.
    if (!s.complete) this.skipped.add(photo.id);
    this.store.run(
      'INSERT OR REPLACE INTO checks (photo_id, version, sorter, width, height, looks, verdict, reason, sensitive, clue, worth) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      photo.id,
      photo.version,
      s.complete ? version : 0,
      s.width,
      s.height,
      s.looks,
      s.group,
      s.reason,
      s.sensitive ? 1 : 0,
      s.clueScore,
      s.worth,
    );
    this.stale = true;
  }

  // ---- The pool ----

  /** Reading 30,000 photos takes a moment, so while sorting goes on new ones may turn up a little later. */
  private now(): NonNullable<typeof this.pool> {
    if (
      this.pool &&
      (!this.stale || (this.state === 'running' && Date.now() - this.pool.at < Math.min(10_000, this.pool.took * 20)))
    )
      return this.pool;
    const began = Date.now();
    const photos = readPhotos(this.store);
    this.stale = false;
    this.cards = null;
    this.pool = {
      groups: moments(photos),
      byId: new Map(photos.map((p) => [p.id, p])),
      at: Date.now(),
      took: Date.now() - began,
    };
    return this.pool;
  }

  /** Every card, made again only after something changed. */
  private all(): Card[] {
    const { groups } = this.now();
    return (this.cards ??= groups.flatMap(cardsOf));
  }

  private inGroup(group: PhotoGroup, filter?: PhotoFilter): Card[] {
    return this.all().filter((c) => c.group === group && (!filter || fits(c.photo, filter)));
  }

  status(): LibraryStatus {
    const { source, address, sorter } = this.setup;
    const { total, left } = this.store.all<{ total: number; left: number }>(
      `SELECT (SELECT count(*) FROM photos) AS total, count(*) AS left ${this.left}`,
      sorter.version,
      JSON.stringify([...this.skipped]),
    )[0]!;
    const counts: LibraryStatus['counts'] = { ready: 0, 'needs-person': 0, held: 0, approved: 0, tossed: 0 };
    for (const c of this.all()) counts[c.group]++;
    const found = this.store.meta('found');
    return {
      connection: source === 'sample' ? 'not-connected' : this.connection,
      source,
      address,
      version: source === 'sample' ? null : this.version,
      message: this.message,
      sorting: { state: this.state, checked: total - left, total },
      counts,
      found: found ? (JSON.parse(found) as LibraryStatus['found']) : null,
      tools: { ...sorter.tools, judge: null },
    };
  }

  async people(): Promise<PersonTile[]> {
    const photos = new Map<string, number>();
    for (const c of this.all())
      if (c.group === 'ready' || c.group === 'approved')
        for (const id of c.photo.people) photos.set(id, (photos.get(id) ?? 0) + 1);
    return this.store
      .all<{ id: string; name: string }>('SELECT id, name FROM people WHERE NOT hidden')
      .map(({ id, name }) => ({ id, name, faceUrl: `/api/people/${id}/face`, photos: photos.get(id) ?? 0 }))
      .sort((a, b) => b.photos - a.photos || a.name.localeCompare(b.name));
  }

  person(id: string): { id: string; name: string } | null {
    return (
      this.store.all<{ id: string; name: string }>('SELECT id, name FROM people WHERE id = ? AND NOT hidden', id)[0] ??
      null
    );
  }

  async face(personId: string): Promise<Buffer | null> {
    if (!this.store.all('SELECT 1 FROM people WHERE id = ? AND NOT hidden', personId).length || !ID.test(personId))
      return null;
    const file = join(this.setup.dir, 'faces', `${personId}.jpg`);
    // Somebody may choose another face in Immich, so the copy is only for when it is away.
    return this.once(file, async () => {
      try {
        const data = await clean(await this.setup.client.portrait(personId), 320);
        await save(file, data);
        return data;
      } catch {
        return readFile(file).catch(() => null) as Promise<Buffer>;
      }
    });
  }

  match(filter: PhotoFilter): MatchCount {
    const kept = this.inGroup('approved', filter);
    const approved = kept.length;
    const fresh = new Set(kept.map((c) => c.moment).filter((m) => !m.some((p) => p.played_at))).size;
    const matching = approved + this.inGroup('ready', filter).length;
    return { matching, approved, fresh, needed: RULES.maxPhotos, enough: matching >= RULES.maxPhotos };
  }

  deal(
    filter: PhotoFilter,
    count: number,
    except: ReadonlySet<string>,
  ): { id: string; width: number; height: number }[] {
    // Nobody gets a photo that looks just like one another player has.
    const open = this.inGroup('ready', filter).filter((c) => !c.moment.some((p) => except.has(p.id)));
    const { byId } = this.now();
    const before = [
      ...this.inGroup('approved', filter)
        .map((c) => c.photo)
        .filter((p) => !p.played_at),
      ...[...except].flatMap((id) => byId.get(id) ?? []),
    ];
    return spread(
      open.map((c) => c.photo),
      count,
      (p) => p.clue + p.worth * 0.3,
      new Set(before),
      filter.people,
    ).map(({ id, width, height }) => ({ id, width, height }));
  }

  decide(id: string, decision: 'approved' | 'tossed' | 'held' | 'needs-person'): void {
    if (!ID.test(id)) return;
    const photo = this.now().byId.get(id);
    if (decision === 'approved') {
      // A yes to a picture that was changed in Immich meanwhile is no yes to the new one.
      if (!photo || (this.shown.get(id) ?? photo.version) !== photo.version) return;
    }
    const at = Date.now();
    this.store.run(
      'INSERT OR REPLACE INTO decisions (photo_id, decision, version, at) VALUES (?, ?, ?, ?)',
      id,
      decision,
      photo?.version ?? '',
      at,
    );
    if (photo) Object.assign(photo, { decision, decided_at: at });
    this.cards = null;
    // Then a game can go on without Immich.
    if (decision === 'approved') void this.picture(id).catch(() => {});
  }

  pick(filter: PhotoFilter, count: number, lobbySince: number): PlayPhoto[] {
    const seen = new Set<Photo[]>();
    // Two photos of one moment may both have a yes.
    const open = this.inGroup('approved', filter)
      .filter((c) => !seen.has(c.moment) && seen.add(c.moment))
      .map((c) => ({ photo: c.photo, played: Math.max(0, ...c.moment.map((p) => p.played_at ?? 0)) }));
    // Whoever checked it tonight has just seen it, so those come after the earlier ones.
    const worth = (p: Photo) => Math.random() * 0.9 - (p.decided_at! < lobbySince ? 0 : 100);
    const picked = spread(
      open.filter((o) => !o.played).map((o) => o.photo),
      count,
      worth,
      [],
      filter.people,
    );
    // Everything has been played: what was played longest ago comes back first.
    const again = open.filter((o) => o.played).sort((a, b) => a.played - b.played);
    picked.push(...again.slice(0, Math.max(0, count - picked.length)).map((o) => o.photo));
    return picked.map((p) => ({
      id: p.id,
      width: p.width,
      height: p.height,
      people: p.people,
      answer: {
        country: p.country,
        countryCode: p.country_code,
        state: p.state,
        city: p.city,
        lat: p.lat,
        lon: p.lon,
        year: Number(p.taken.slice(0, 4)),
        month: Number(p.taken.slice(5, 7)),
      },
    }));
  }

  markPlayed(id: string): void {
    const at = Date.now();
    const photo = this.now().byId.get(id);
    if (photo) photo.played_at = at;
    try {
      this.store.run('INSERT OR REPLACE INTO plays (photo_id, at) VALUES (?, ?)', id, at);
    } catch (error) {
      // The game goes on. This photo may only come back sooner after a restart.
      console.error('Could not save that a photo was played:', (error as Error).message);
    }
  }

  photos(group: PhotoGroup, offset: number, limit: number): { total: number; photos: LibraryPhoto[] } {
    const cards = this.inGroup(group).sort(
      (a, b) =>
        (b.photo.decided_at ?? 0) - (a.photo.decided_at ?? 0) ||
        b.photo.clue - a.photo.clue ||
        a.photo.id.localeCompare(b.photo.id),
    );
    const names = new Map(
      this.store
        .all<{ id: string; name: string }>('SELECT id, name FROM people WHERE NOT hidden')
        .map((p) => [p.id, p.name]),
    );
    return {
      total: cards.length,
      photos: cards.slice(offset, offset + limit).map(({ photo: p, reason }) => ({
        id: p.id,
        width: p.width,
        height: p.height,
        group,
        reason,
        clueScore: p.clue,
        place: `${p.city}, ${p.country_code === RULES.homeCountry && p.state ? p.state : p.country}`,
        date: `${MONTHS[Number(p.taken.slice(5, 7)) - 1]} ${p.taken.slice(0, 4)}`,
        people: p.people.flatMap((id) => names.get(id) ?? []),
      })),
    };
  }

  // ---- Pictures ----

  private file(id: string, version: string): string {
    return join(
      this.setup.dir,
      'photos',
      `${id}.${createHash('sha256').update(version).digest('hex').slice(0, 12)}.jpg`,
    );
  }

  /**
   * Made again from the picture alone, so no place, camera or file name travels with it. The copy people said yes to is
   * the one that is shown.
   */
  async picture(id: string): Promise<Buffer> {
    const photo = this.now().byId.get(id);
    if (!photo) throw new Error('No such photo.');
    const file = this.file(id, photo.version);
    const data = await this.once(file, async () => {
      const kept = await readFile(file).catch(() => null);
      if (kept) return kept;
      const preview = await this.setup.client.preview(id);
      if (lookDistance(photo.print, fingerprint(await looksOf(preview))) > SAME_LOOK) {
        // Not the picture that was checked, so it needs another look, and another yes.
        this.store.run('DELETE FROM checks WHERE photo_id = ?', id);
        this.store.run("DELETE FROM decisions WHERE photo_id = ? AND decision = 'approved'", id);
        this.pool = null;
        if (this.state === 'done') this.sorting('start');
        throw new Error('This photo was changed in Immich.');
      }
      const copy = await clean(preview, 1600);
      await save(file, copy);
      return copy;
    });
    this.shown.set(id, photo.version);
    return data;
  }

  /**
   * Never saved here. Null when the key may not download, Immich is away, or a phone couldn't open the file, such as a
   * raw one.
   */
  async original(id: string): Promise<FullPhoto | null> {
    const photo = this.now().byId.get(id);
    if (!photo) return null;
    try {
      // Somebody may have changed it in Immich since it got its yes.
      if (lookDistance(photo.print, fingerprint(await looksOf(await this.setup.client.preview(id)))) > SAME_LOOK)
        return null;
      const data = await this.setup.client.original(id);
      const kind = kindOf(data);
      return kind && { data, ...kind };
    } catch (error) {
      if (error instanceof ImmichError) return null;
      throw error;
    }
  }

  /** The same thing asked for twice is fetched once. */
  private once(file: string, get: () => Promise<Buffer>): Promise<Buffer> {
    const under = this.fetching.get(file) ?? get().finally(() => this.fetching.delete(file));
    this.fetching.set(file, under);
    return under;
  }

  /** Deletes the copies of photos that are gone from Immich, or were changed there. */
  private async tidyUp(): Promise<void> {
    const dir = join(this.setup.dir, 'photos');
    const good = new Set(
      this.store
        .all<{ id: string; version: string }>('SELECT id, version FROM photos')
        .map((p) => this.file(p.id, p.version)),
    );
    for (const name of await readdir(dir).catch((): string[] => []))
      if (!good.has(join(dir, name))) await rm(join(dir, name), { force: true });
  }

  async close(): Promise<void> {
    this.turn++;
    this.setup.client.stop();
    this.setup.sorter.stop();
    await Promise.allSettled([this.running, ...this.fetching.values()]);
    this.store.db.close();
  }
}

/** What sorting needs to know about a photo. */
interface Unsorted {
  id: string;
  version: string;
  taken: string;
  trusted: number;
  lat: number | null;
}

/** The picture alone, upright and no larger than `size`, without anything the camera wrote into the file. */
const clean = (input: Buffer, size: number): Promise<Buffer> =>
  sharp(input, { failOn: 'none' })
    .rotate()
    .resize(size, size, { fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb')
    .jpeg({ quality: 88 })
    .toBuffer();

/** What a phone can open, told by how the file starts. */
function kindOf(data: Buffer): { type: string; ending: string } | null {
  const text = (from: number, to: number) => data.toString('latin1', from, to);
  if (text(0, 3) === '\xff\xd8\xff') return { type: 'image/jpeg', ending: 'jpg' };
  if (text(0, 4) === '\x89PNG') return { type: 'image/png', ending: 'png' };
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return { type: 'image/webp', ending: 'webp' };
  if (text(4, 8) === 'ftyp' && ['heic', 'heix', 'mif1', 'msf1'].includes(text(8, 12)))
    return { type: 'image/heic', ending: 'heic' };
  return null;
}

/**
 * Written beside it first and then renamed, so nobody ever reads half a picture. Without room for a copy the picture can
 * still be shown, so that is no reason to fail.
 */
async function save(file: string, data: Buffer): Promise<void> {
  const part = `${file}.${randomBytes(4).toString('hex')}`;
  try {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(part, data);
    await rename(part, file);
  } catch (error) {
    console.error('Could not keep a copy of a picture:', (error as NodeJS.ErrnoException).code ?? 'unknown problem');
    await rm(part, { force: true }).catch(() => {});
  }
}

/** Does the work for every item, `width` of them at a time. */
async function eachOf<T>(items: T[], width: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      while (next < items.length) await work(items[next++]!);
    }),
  );
}
