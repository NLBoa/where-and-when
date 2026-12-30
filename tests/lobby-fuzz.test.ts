/**
 * Hundreds of made-up lobbies with a fake clock: people join, drop off, come back, leave, change who they are, check
 * photos (some won't load, some are tossed on the library page), and the host starts and restarts. After every step the
 * lobby must add up, and in the end a game must be able to start. SEED=123 plays one again.
 */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Judge, Library } from '../server/contracts.ts';
import { Room } from '../server/live/room.ts';
import { HAT_IDS, RULES } from '../shared/rules.ts';
import type { PhotoFilter } from '../shared/types.ts';
import { random } from './e2e/night.ts';

const NAMES = ['Ana', 'Ben', 'Cam', 'Dee', 'Gus', 'Ivy', 'Kit', 'Lou', 'Max', 'Noa'];
const judge: Judge = { model: null, close: async () => {}, judge: async () => ({ kind: 'judged', by: 'plain', place: 'exact', city: 'exact' }) };

async function lobby(seed: number): Promise<string[]> {
  const roll = random(seed);
  const below = (n: number) => Math.floor(roll() * n);
  const of = <T>(list: readonly T[]) => list[below(list.length)]!;
  const log: string[] = [];
  const wrong: string[] = [];
  const bad = (what: string) => {
    if (wrong.length < 3) wrong.push(`seed ${seed}: ${what}\n    ${log.slice(-10).join('\n    ')}`);
  };

  const photos = Array.from({ length: of([3, 12, 30, 90, 200]) }, (_, i) => ({
    id: `p${i}`,
    width: 4,
    height: 3,
    broken: roll() < 0.05,
    people: NAMES.filter(() => roll() < 0.25).map((n) => `face-${n}`),
  }));
  const said = new Map<string, string>();
  const played = new Set<string>();
  const fit = (f: PhotoFilter) => photos.filter((p) => !f.people.length || f.others || p.people.some((id) => f.people.includes(id)));
  const approved = (f: PhotoFilter) => fit(f).filter((p) => said.get(p.id) === 'approved');
  const library = {
    person: (id: string) => ({ id, name: id.slice(5) }),
    status: () => ({ source: 'sample', sorting: { state: 'done' } }),
    match: (f: PhotoFilter) => ({
      matching: fit(f).filter((p) => !said.has(p.id)).length + approved(f).length,
      approved: approved(f).length,
      fresh: approved(f).filter((p) => !played.has(p.id)).length,
      needed: RULES.maxPhotos,
      enough: true,
    }),
    deal: (f: PhotoFilter, count: number, except: ReadonlySet<string>) => fit(f).filter((p) => !said.has(p.id) && !except.has(p.id)).slice(0, count),
    decide: (id: string, d: string) => void said.set(id, d),
    pick: (f: PhotoFilter, count: number) =>
      approved(f)
        .slice(0, count)
        .map((p) => ({ ...p, answer: { country: 'Italy', countryCode: 'IT', state: null, city: 'Rome', lat: null, lon: null, year: 2019, month: 6 } })),
    markPlayed: (id: string) => {
      if (said.get(id) !== 'approved') bad(`${id} is played but ${said.get(id)}`);
      played.add(id);
    },
    picture: async (id: string) => {
      if (photos.find((p) => p.id === id)!.broken) throw new Error('gone');
      return Buffer.from(id);
    },
  } as unknown as Library;

  const room = new Room({ library, judge, target: of(RULES.targets), code: 'SNOW', onChange: () => {} });
  /** Seats by name, as the players' own devices know them. */
  const seats = new Map<string, { id: string; token: string }>();
  const view = () => room.view('http://mini', true);
  const player = (name: string) => view().players.find((p) => p.id === seats.get(name)?.id);
  const join = (name: string) => {
    const hat = HAT_IDS.find((h) => !view().players.some((p) => p.hat === h)) ?? 'white';
    const full = view().players.length >= RULES.maxPlayers && !view().players.some((p) => p.name === name);
    const joined = room.join('SNOW', name, hat, name === 'Ana' ? room.hostToken : undefined, roll() < 0.6 ? `face-${name}` : null, true);
    if (joined.ok) seats.set(name, { id: joined.playerId, token: joined.token });
    else if (!full) bad(`${name} can’t join: ${joined.message}`);
  };
  const look = () => {
    const v = view();
    const here = v.players.filter((p) => p.connected);
    if (v.players.length > RULES.maxPlayers) bad('too many players');
    if (v.players.filter((p) => p.isHost).length > 1) bad('two hosts');
    if (v.phase !== 'lobby') return;
    const shown = new Set<string>();
    for (const p of here) {
      const you = room.you(p.id)!;
      if (!p.check) bad(`${p.name} has nothing to check`);
      else if (p.check.finished !== !you.checkPhoto) bad(`${p.name}: finished is ${p.check.finished}`);
      else if (p.check.done > p.check.total) bad(`${p.name} did ${p.check.done} of ${p.check.total}`);
      if (you.checkPhoto && shown.has(you.checkPhoto.id)) bad('two people check one photo');
      if (you.checkPhoto) shown.add(you.checkPhoto.id);
    }
    const { canStart, everyoneReady, canAddOthers, note } = v.lobby!;
    if (canStart && here.length < RULES.minPlayers) bad('one player can start');
    if (everyoneReady && here.length >= RULES.minPlayers && !canStart && !canAddOthers && !note) bad('stuck, and nobody says why');
    const filter = (room as unknown as { filter: PhotoFilter }).filter;
    const left = fit(filter).filter((p) => !said.has(p.id) && !p.broken).length;
    if (everyoneReady && here.length >= RULES.minPlayers && v.lobby!.approved < RULES.maxPhotos && left) bad(`${left} photos are left, but nobody gets them`);
    if (everyoneReady && here.length >= RULES.minPlayers && !canStart && v.lobby!.approved) bad(`stuck with ${v.lobby!.approved} good photos`);
  };
  const check = async (name: string, most: number) => {
    for (let n = 0; n < most; n++) {
      const { id } = seats.get(name)!;
      const photo = room.you(id)?.checkPhoto;
      if (!photo) return;
      const picture = await room.picture(photo.id);
      if (!picture) {
        if (room.you(id)?.checkPhoto?.id === photo.id) return bad('a photo that won’t load stays');
        continue;
      }
      const keep = roll() < 0.7;
      const before = player(name)!.check!.done;
      if (await room.act(id, { type: 'check', photoId: photo.id, keep })) bad('a photo that was seen is refused');
      if (said.get(String(picture)) !== (keep ? 'approved' : 'tossed')) bad(`${picture} should be ${keep ? 'kept' : 'tossed'}`);
      if (player(name)!.check!.done !== before + 1) bad('a photo wasn’t counted');
    }
  };

  join('Ana');
  for (let step = 0; step < 120; step++) {
    const name = of(NAMES);
    const seat = seats.get(name);
    const p = player(name);
    const what = below(16);
    const before = view().phase;
    if (what < 3 && !p) (log.push(`${name} joins`), join(name));
    else if (what < 5 && p && !p.connected) {
      log.push(`${name} returns`);
      if (roll() < 0.5) join(name);
      else if (room.welcomeBack(seat!.token) !== p.id) join(name);
      if (player(name)?.score !== p.score) bad(`${name} had ${p.score} and came back with ${player(name)?.score}`);
    } else if (what === 5 && p?.connected) (log.push(`${name} drops`), room.dropped(p.id));
    else if (what === 6 && p?.connected && roll() < 0.4) {
      log.push(`${name} leaves`);
      room.leave(p.id);
      if (room.welcomeBack(seat!.token)) bad('a seat that was given up still opens');
    } else if (what === 7 && p?.connected) (log.push(`${name} changes face`), await room.act(p.id, { type: 'person', personId: roll() < 0.3 ? null : `face-${of(NAMES)}`, samePerson: true }));
    else if (what < 12 && p?.connected) (log.push(`${name} checks`), await check(name, 1 + below(12)));
    else if (what === 12 && roll() < 0.3) {
      const photo = of(photos);
      const d = of(['tossed', 'held', 'approved'] as const);
      log.push(`library page: ${photo.id} ${d}`);
      said.set(photo.id, d);
      room.decided(photo.id, d);
    } else if (what >= 13) {
      const host = view().players.find((x) => x.isHost && x.connected);
      if (host) {
        const lobbyNow = view().lobby;
        const action = lobbyNow ? of(['start', 'start', 'other-photos'] as const) : of(['restart', 'next', 'never-again', 'play-again'] as const);
        log.push(`host: ${action}`);
        const refusal = await room.act(host.id, { type: 'host', action });
        const loads = photos.some((x) => said.get(x.id) === 'approved' && !x.broken);
        if (action === 'start' && lobbyNow!.canStart && refusal && loads && refusal.message !== 'The photos won’t load right now. Try again in a moment.') bad(`canStart, but: ${refusal.message}`);
      }
    }
    look();
    await vi.advanceTimersByTimeAsync(of([0, 100, 3000, 12_000, 40_000]));
    room.topUp();
    look();
    const v = view();
    const someone = v.players.some((x) => x.connected);
    if (before === v.phase && someone && !v.players.some((x) => x.isHost)) bad('nobody is host');
  }

  // Ana comes back, then a second player, and they can play whatever is left.
  await vi.advanceTimersByTimeAsync(RULES.hostGraceMs + 1);
  for (const name of ['Ana', 'Ben']) if (!player(name)?.connected) (log.push(`${name} is back`), join(name));
  for (const name of ['Ana', 'Ben']) if (!player(name)) for (const x of view().players.slice(-1)) (room.leave(x.id), join(name));
  if (player('Ana') && player('Ben')) {
    if (!player('Ana')!.isHost) bad('Ana set it up and isn’t host');
    const ana = seats.get('Ana')!.id;
    if (view().phase !== 'lobby') await room.act(ana, { type: 'host', action: 'restart' });
    for (let i = 0; i < 80 && !view().lobby?.everyoneReady; i++) for (const x of view().players) if (x.connected) await check([...seats].find(([, s]) => s.id === x.id)![0], 9);
    look();
    if (view().lobby!.canAddOthers && !view().lobby!.approved) await room.act(ana, { type: 'host', action: 'other-photos' });
    for (let i = 0; i < 80 && !view().lobby?.everyoneReady; i++) for (const x of view().players) if (x.connected) await check([...seats].find(([, s]) => s.id === x.id)![0], 9);
    look();
    const good = view().lobby!.approved;
    if (good && !view().lobby!.canStart) bad(`${good} good photos, but no start: ${JSON.stringify(view().lobby)}`);
  }
  room.close();
  if (vi.getTimerCount()) bad(`${vi.getTimerCount()} timers left`);
  vi.clearAllTimers();
  return wrong;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test('made-up lobbies always add up, and a game can start in the end', async () => {
  const from = Number(process.env.SEED ?? 1);
  const count = Number(process.env.NIGHTS ?? (process.env.SEED ? 1 : 150));
  const wrong: string[] = [];
  for (let seed = from; seed < from + count; seed++) wrong.push(...(await lobby(seed)));
  expect(wrong.slice(0, 8), `${wrong.length} problems`).toEqual([]);
}, 60_000);
