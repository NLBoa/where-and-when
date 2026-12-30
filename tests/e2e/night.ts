/**
 * A whole game night without browsers: the real server, sockets, engine and town list, with players that are only code.
 * Every message a screen gets is checked: no answers, no lost points, nobody up who shouldn't be.
 */
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { HAT_IDS, MONTHS, RULES } from '../../shared/rules.ts';
import type { GameView, GuessInput, HatId, PartKey, PhotoFilter, ToClient, ToServer, YouView } from '../../shared/types.ts';
import { createApp } from '../../server/app.ts';
import { isHome, type Answer, type Judge, type Library, type PlayPhoto } from '../../server/contracts.ts';
import { createJudge } from '../../server/judge/judge.ts';
import { Hub } from '../../server/live/hub.ts';
import { gameRoutes } from '../../server/live/routes.ts';
import { Gazetteer } from '../../server/places/gazetteer.ts';
import { createPlaces } from '../../server/places/suggest.ts';

export const NAMES = ['Ana', 'Ben', 'Cam', 'Dee', 'Gus', 'Ivy', 'Kit', 'Lou'];
const towns = Gazetteer.load();
export const townJudge = (): Judge => createJudge(towns, { name: null, ready: async () => {}, same: async () => null, close: async () => {} });

/** The same rules, about 100 times faster. Call it before anything starts. */
export function hurry(more: Partial<Record<keyof typeof RULES, unknown>> = {}) {
  Object.assign(RULES, { revealSeconds: 0.03, shrinkMs: 5, turnSeconds: 0.25, turnGraceMs: 20, dropGraceMs: 40, resultMs: 8, stealResultMs: 12, answerSeconds: 0.04, ...more });
}

export function random(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
}

// ---------- Photos ----------

const TOWNS: [string, string | null, string, string, number, number][] = [
  ['Rome', null, 'Italy', 'IT', 41.89, 12.51], ['Kyoto', null, 'Japan', 'JP', 35.02, 135.75], ['Lisbon', null, 'Portugal', 'PT', 38.72, -9.13],
  ['Lake Placid', 'New York', 'United States of America', 'US', 44.28, -73.98], ['New York City', 'New York', 'United States of America', 'US', 40.71, -74.01],
  ['Reykjavík', null, 'Iceland', 'IS', 64.14, -21.9], ['Burlington', 'Vermont', 'United States of America', 'US', 44.48, -73.21], ['Cusco', null, 'Peru', 'PE', -13.52, -71.97],
];
/** A photo pool in memory, with the same rules as the real one for what is dealt and what comes back. */
export class Album {
  readonly photos: PlayPhoto[];
  readonly said = new Map<string, string>();
  readonly played: string[] = [];
  constructor(size: number) {
    this.photos = Array.from({ length: size }, (_, i) => {
      const [city, state, country, countryCode, lat, lon] = TOWNS[i % TOWNS.length]!;
      return { id: `lib-${i}`, width: 4, height: 3, people: NAMES.filter((_, n) => (i + n) % 3 === 0).map((name) => `lib-person-${name}`), answer: { city, state, country, countryCode, lat, lon, year: 1990 + ((i * 7) % 36), month: 1 + ((i * 5) % 12) } };
    });
  }
  private fit({ people, others }: PhotoFilter) { return this.photos.filter((p) => !people.length || others || p.people.some((id) => people.includes(id))); }
  private approved(filter: PhotoFilter) { return this.fit(filter).filter((p) => this.said.get(p.id) === 'approved'); }
  readonly library = {
    status: () => ({ source: 'sample', sorting: { state: 'done' } }),
    people: async () => [], person: (id: string) => (id.startsWith('lib-person-') ? { id, name: id.slice(11) } : null), face: async () => null,
    match: (f: PhotoFilter) => { const approved = this.approved(f).length; return { matching: this.fit(f).length, approved, fresh: approved, needed: RULES.maxPhotos, enough: true }; },
    deal: (f: PhotoFilter, count: number, except: ReadonlySet<string>) => this.fit(f).filter((p) => !this.said.has(p.id) && !except.has(p.id)).slice(0, count),
    decide: (id: string, decision: string) => void this.said.set(id, decision),
    pick: (f: PhotoFilter, count: number) => this.approved(f).sort((a, b) => this.played.lastIndexOf(a.id) - this.played.lastIndexOf(b.id)).slice(0, count),
    markPlayed: (id: string) => void this.played.push(id),
    picture: async (id: string) => Buffer.from(`picture of ${id}`),
  } as unknown as Library;
}

// ---------- The server ----------

export class Night {
  readonly wrong: string[] = [];
  readonly players = new Map<string, Phone>();
  readonly tv: Screen;
  base = '';
  hostToken = '';
  /** Players say who they are in the photos when they join. Everyone is in every third one. */
  faces = false;
  private readonly library: Library;
  private readonly hub: Hub;
  private readonly server;
  constructor(library: Library) {
    this.library = library;
    this.hub = new Hub({ library, judge: townJudge(), address: () => 'http://mini.local' });
    this.server = createApp((app) => gameRoutes(app, { hub: this.hub, library, places: createPlaces(towns) }));
    this.hub.attach(this.server);
    this.tv = new Screen(this, 'tv');
  }
  async open() {
    await new Promise<void>((done) => this.server.listen(0, '127.0.0.1', done));
    this.base = `127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    await this.tv.connect();
  }
  async close() {
    this.hub.close();
    this.server.closeAllConnections();
    await new Promise((done) => this.server.close(done));
  }
  get game(): GameView { return this.tv.game!; }
  /** Looks up what the TV is showing now. Only the test may: screens never can. */
  answer(viewId: string): Answer | null {
    const id = this.hub.room?.game.libraryId(viewId);
    return id ? this.known.get(id) ?? this.learn(id) : null;
  }
  libraryId(viewId: string) { return this.hub.room?.game.libraryId(viewId) ?? null; }
  private readonly known = new Map<string, Answer>();
  private learn(id: string): Answer | null {
    for (const p of this.library.pick({ people: [] }, 10_000, 0)) this.known.set(p.id, p.answer);
    return this.known.get(id) ?? null;
  }

  async setUp(target: number) {
    const res = await fetch(`http://${this.base}/api/games`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ target }) });
    if (!res.ok) throw new Error(`setting up a game gave ${res.status}`);
    this.hostToken = ((await res.json()) as { hostToken: string }).hostToken;
    await this.until('the lobby', (g) => g.phase === 'lobby');
  }
  async add(name: string, hat: HatId = HAT_IDS[this.players.size % HAT_IDS.length]!): Promise<Phone> {
    const phone = new Phone(this, name, hat);
    await phone.connect();
    await phone.join();
    this.players.set(name, phone);
    return phone;
  }
  get host() { return this.players.get('Ana')!; }
  byId(id: string | undefined) { return [...this.players.values()].find((p) => p.id === id); }

  /** Everyone says yes to every photo, except where `keep` says no. */
  async checkPhotos(keep: (n: number) => boolean = () => true) {
    let n = 0;
    for (let idle = 0; idle < 20;) {
      let did = false;
      for (const p of this.players.values()) {
        const photo = p.you?.checkPhoto;
        if (!photo || !p.on) continue;
        did = true;
        const res = await fetch(`http://${this.base}${photo.url}`);
        await res.arrayBuffer();
        // Someone joined just now, which deals new photos. This one is gone before anybody saw it.
        if (!res.ok) continue;
        p.send({ type: 'check', photoId: photo.id, keep: keep(n++) });
        await p.until('the next photo to check', () => p.you?.checkPhoto?.id !== photo.id);
      }
      if (did) idle = 0; else { idle++; await pause(2); }
    }
    return n;
  }
  until(what: string, test: (g: GameView) => boolean, ms?: number) { return this.tv.until(what, () => !!this.tv.game && test(this.tv.game), ms); }
}

export const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

// ---------- Screens ----------

export class Screen {
  game: GameView | null = null;
  you: YouView | null = null;
  on = false;
  refusals: string[] = [];
  onState: ((g: GameView) => void) | null = null;
  protected ws: WebSocket | null = null;
  protected readonly night: Night;
  private readonly role: 'tv' | 'phone';
  private waiters = new Set<() => void>();
  private scores = new Map<string, number>();
  private lastResult = 0;
  private lastPhase = '';
  private photo = '';
  private turns = new Map<string, number>();
  private midTurn = false;
  /** Boxes solved on this photo, and by whom. */
  private locked = new Map<PartKey, string>();
  constructor(night: Night, role: 'tv' | 'phone') { this.night = night; this.role = role; }

  async connect() {
    const ws = this.ws = new WebSocket(`ws://${this.night.base}/ws?role=${this.role}`);
    ws.on('message', (data) => { if (ws === this.ws) this.hear(JSON.parse(String(data)) as ToClient); });
    await new Promise((done, failed) => { ws.on('open', done); ws.on('error', failed); });
    this.on = true;
  }
  send(m: ToServer) { this.ws?.send(JSON.stringify(m)); }
  /** Gone without a word, like a phone that lost the Wi-Fi. */
  drop() { this.on = false; this.ws?.terminate(); this.ws = null; }

  protected hear(m: ToClient) {
    if (m.type === 'problem') this.refusals.push(m.problem);
    if (m.type === 'state') {
      this.game = m.game; this.you = m.you;
      this.look(m);
      if (this.role === 'tv') this.count(m.game);
      this.onState?.(m.game);
    }
    for (const w of [...this.waiters]) w();
  }
  until(what: string, test: () => boolean, ms = 5000): Promise<void> {
    return new Promise((done, failed) => {
      const stop = () => { this.waiters.delete(look); clearTimeout(timer); };
      const look = () => { if (test()) { stop(); done(); } };
      const g = () => this.game;
      const timer = setTimeout(() => { stop(); failed(new Error(`waited ${ms} ms for ${what} (${g()?.phase}, photo ${g()?.photoNumber}, turn ${g()?.turn?.status ?? 'none'})`)); }, ms);
      this.waiters.add(look);
      look();
    });
  }

  private bad(what: string) { if (this.night.wrong.length < 50) this.night.wrong.push(`${this.role}, ${this.game?.phase}, photo ${this.game?.photoNumber}: ${what}`); }

  /** Nothing a screen gets may give the answer away. */
  private look(m: Extract<ToClient, { type: 'state' }>) {
    const g = m.game;
    // A player's own choice is theirs to see.
    if (JSON.stringify({ ...m, you: { ...m.you, person: null } }).includes('lib-')) this.bad('a library id');
    const last = g.order.findIndex((id) => g.inPhoto.includes(id));
    if (last >= 0 && g.order.slice(last).some((id) => !g.inPhoto.includes(id))) this.bad('someone in the photo goes before someone who isn’t');
    for (const p of g.players) if (p.score < 0) this.bad(`${p.name} has ${p.score}`);
    if (g.phase === 'answer' && g.parts.some((p) => p.value === null)) this.bad('the answer has a hole');
    if (!g.photo || (g.phase !== 'reveal' && g.phase !== 'guessing')) return;
    const right = this.night.answer(g.photo.id);
    if (!right) return;
    const home = isHome(right, RULES.homeCountry);
    const values: Record<PartKey, string> = { place: home ? right.state! : right.country, city: right.city, year: String(right.year), month: MONTHS[right.month - 1]! };
    // What players typed themselves may be right by luck, in a guess that scored nothing.
    // The hint for a year names the ends of its decade, and either may be the year.
    const decade = Math.floor(right.year / 10) * 10, decades = [`${decade}-${decade + 9}`, `since ${decade}`];
    const said = JSON.stringify({ ...g, parts: g.parts.map((p) => (p.key === 'year' && decades.includes(p.hint ?? '') ? { ...p, hint: 'its decade' } : p)), players: g.players.map((p) => ({ ...p, typing: null, lastGuess: null })), turn: g.turn && { ...g.turn, boxes: null }, result: null });
    for (const { key, state, value, hint } of g.parts) {
      if (state === 'solved' ? value !== values[key] : state === 'open' && value !== null) this.bad(`${key} is ${state} with ${value}`);
      const due = state !== 'solved' && g.lap >= RULES.hintLap;
      // The lap changes with the turn, and the hints with the lap.
      if (!!hint !== due) this.bad(`${key} is ${state} in lap ${g.lap} with ${hint ? `the hint ${hint}` : 'no hint'}`);
      if (state === 'close' && value === values[key]) this.bad(`the close ${key} is the answer`);
      if (state !== 'solved' && said.replace(/"(serverNow|revealEndsAt|endsAt|score|target|gained|lost|stole)":[\d.]+/g, '').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '').includes(values[key]) && !g.parts.some((p) => p.state !== 'open' && p.value?.includes(values[key]))) this.bad(`${key} leaked`);
    }
  }

  /** Points only move by a result, and only as the result says. */
  private count(g: GameView) {
    const start = this.lastPhase === 'lobby' && g.phase !== 'lobby';
    this.lastPhase = g.phase;
    if (g.phase === 'lobby' || start) { this.scores.clear(); if (start) this.lastResult = 0; }
    const r = g.result;
    const change = new Map<string, number>();
    if (r && r.id !== this.lastResult) {
      this.lastResult = r.id;
      change.set(r.playerId, r.gained);
      for (const s of r.steals) change.set(s.from, (change.get(s.from) ?? 0) - s.points);
      const sum = [...r.parts, ...r.steals].reduce((n, p) => n + p.points, r.bonus);
      if (sum !== r.gained) this.bad(`a result adds up to ${sum}, not ${r.gained}`);
    }
    for (const p of g.players) {
      const before = this.scores.get(p.id) ?? 0, now = before + (change.get(p.id) ?? 0);
      if (p.score !== now) this.bad(`${p.name} went from ${before} to ${p.score}, but should have ${now}`);
      this.scores.set(p.id, p.score);
    }
    const { turn } = g;
    if (g.photo && g.photo.id !== this.photo) { this.photo = g.photo.id; this.turns.clear(); this.midTurn = false; this.locked.clear(); }
    for (const { key, state, value, by } of g.parts) {
      const now = `${value} by ${by}`, was = this.locked.get(key);
      if (was && (state !== 'solved' || was !== now)) this.bad(`${key} was locked as ${was} and is now ${state}, ${now}`);
      if (state === 'solved') this.locked.set(key, now);
    }
    if (turn?.status === 'typing' && !this.midTurn) {
      const n = (this.turns.get(turn.playerId) ?? 0) + 1;
      this.turns.set(turn.playerId, n);
      if (n > g.laps) this.bad(`turn ${n} for one player`);
    }
    this.midTurn = turn?.status === 'typing' || turn?.status === 'judging';
    if (turn && !g.order.includes(turn.playerId)) this.bad('someone is up who is not in the order');
    if (turn && g.phase !== 'guessing') this.bad('someone is up outside the guessing');
    if (g.photoNumber > RULES.maxPhotos) this.bad('too many photos');
    if (g.phase === 'winner') {
      const best = Math.max(...g.players.map((p) => p.score));
      const winners = g.players.filter((p) => p.score === best).map((p) => p.id).sort().join();
      if (winners !== [...g.winner!.winnerIds].sort().join()) this.bad('the wrong winner');
      if (g.winner!.ranking.length !== g.players.length) this.bad('someone is missing from the ranking');
    }
  }
}

export class Phone extends Screen {
  id: string | undefined;
  token = '';
  readonly name: string;
  readonly hat: HatId;
  constructor(night: Night, name: string, hat: HatId) { super(night, 'phone'); this.name = name; this.hat = hat; }
  protected override hear(m: ToClient) {
    if (m.type === 'joined') { this.token = m.token; this.id = m.playerId; }
    if (m.type === 'unknown-token') this.token = '';
    super.hear(m);
  }
  async join() {
    const refused = this.refusals.length;
    this.send({ type: 'join', code: this.night.game.code, name: this.name, hat: this.hat, personId: this.night.faces ? `lib-person-${this.name}` : null, ...(this.name === 'Ana' && { hostToken: this.night.hostToken }) });
    await this.until(`${this.name} to be in`, () => !!this.you || this.refusals.length > refused);
  }
  async comeBack() {
    await this.connect();
    this.send({ type: 'hello', token: this.token });
    await this.until(`${this.name} to be back`, () => !!this.you);
  }
  /** Taps what this phone shows now. */
  tap(action: 'next' | 'never-again') {
    const photoId = this.game?.photo?.id;
    this.send({ type: 'host', action, ...(photoId && { on: { photoId } }) });
  }
  guess(guess: Partial<GuessInput>) { this.send({ type: 'guess', guess: { place: '', city: '', year: null, month: null, ...guess } }); }
}

/** The right guess for the photo on the TV. */
export function rightGuess(night: Night): GuessInput {
  const a = night.answer(night.game.photo!.id)!;
  return { place: isHome(a, RULES.homeCountry) ? a.state! : a.country, city: a.city, year: a.year, month: a.month };
}

/** Calls `play` once at the start of each turn, with the phone that is up, until the winner is on. Returns the photos shown. */
export async function playOut(night: Night, play: (up: Phone, turn: number) => void, onPhoto: (n: number) => void = () => {}, ms = 60_000) {
  const photos: { id: string; libraryId: string; first: string; turns: string[] }[] = [];
  let last = '';
  night.tv.onState = (g) => {
    if (g.phase === 'reveal' && photos.at(-1)?.id !== g.photo!.id) {
      photos.push({ id: g.photo!.id, libraryId: night.libraryId(g.photo!.id)!, first: g.firstPlayerId!, turns: [] });
      onPhoto(photos.length);
    }
    const t = g.turn;
    if (!t || t.status !== 'typing') return;
    const key = `${g.photo!.id} ${g.lap} ${t.playerId}`;
    if (key === last) return;
    last = key;
    const up = night.byId(t.playerId);
    photos.at(-1)!.turns.push(up?.name ?? '?');
    if (up?.on) play(up, photos.at(-1)!.turns.length);
  };
  await night.until('the winner', (g) => g.phase === 'winner', ms);
  night.tv.onState = null;
  return photos;
}
