/** Which photos belong together, and which ones to give out next. No Immich and no pictures here, only the database. */
import type { PhotoFilter, PhotoGroup } from '../../shared/types.ts';
import { fingerprint, lookDistance, SAME_LOOK } from '../photos/quality.ts';
import type { Store } from './store.ts';

/** A photo that has been sorted. */
export interface Photo {
  id: string;
  version: string;
  city: string;
  state: string | null;
  country: string;
  country_code: string;
  lat: number | null;
  lon: number | null;
  taken: string;
  favorite: number;
  duplicate_id: string | null;
  width: number;
  height: number;
  verdict: 'ready' | 'needs-person' | 'held';
  reason: string | null;
  sensitive: number;
  clue: number;
  worth: number;
  decision: Exclude<PhotoGroup, 'ready'> | null;
  decided_at: number | null;
  played_at: number | null;
  /** Ids of everyone with a name, also those hidden in Immich. */
  people: string[];
  time: number;
  print: [number, number];
  place: string;
}
/** One entry of the library page, for one moment. */
export interface Card {
  photo: Photo;
  group: PhotoGroup;
  reason: string | null;
  moment: Photo[];
}

/** Photos this close in time are one burst, however different they look. */
const BURST_MS = 10_000;
const DAY_MS = 86_400_000;

/** Every sorted photo with what people decided about it. A yes to an older version of the picture doesn't count. */
export function readPhotos(store: Store): Photo[] {
  const rows = store.all<Photo & { looks: string; faces: string | null }>(`
    SELECT p.*, c.width, c.height, c.looks, c.verdict, c.reason, c.sensitive, c.clue, c.worth, d.decision, d.at AS decided_at, y.at AS played_at,
           (SELECT group_concat(person_id, '|') FROM photo_people WHERE photo_id = p.id) AS faces
    FROM photos p JOIN checks c ON c.photo_id = p.id AND c.version = p.version
    LEFT JOIN decisions d ON d.photo_id = p.id AND (d.decision <> 'approved' OR d.version = p.version)
    LEFT JOIN plays y ON y.photo_id = p.id`);
  for (const r of rows) {
    r.people = r.faces?.split('|') ?? [];
    r.time = Date.parse(r.taken);
    r.print = fingerprint(r.looks);
    r.place = [r.city, r.state, r.country].join('|');
  }
  return rows;
}

/**
 * Near-identical photos together: marked by Immich, taken seconds apart, or looking the same at one place on one day.
 */
export function moments(photos: Photo[]): Photo[][] {
  // Each photo points at another of its group, and following that to the end finds the one that stands for all of them.
  const parent = photos.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  const join = (a: number, b: number) => {
    parent[find(a)] = find(b);
  };
  const marked = new Map<string, number>();
  const places = new Map<string, number[]>();
  photos.forEach((p, i) => {
    if (p.duplicate_id) {
      const first = marked.get(p.duplicate_id);
      if (first === undefined) marked.set(p.duplicate_id, i);
      else join(i, first);
    }
    const list = places.get(p.place);
    if (list) list.push(i);
    else places.set(p.place, [i]);
  });
  for (const list of places.values()) {
    list.sort((a, b) => photos[a]!.time - photos[b]!.time);
    list.forEach((a, n) => {
      for (let m = n + 1; m < list.length; m++) {
        const b = list[m]!;
        const gap = photos[b]!.time - photos[a]!.time;
        if (gap > DAY_MS) break;
        if (gap <= BURST_MS || lookDistance(photos[a]!.print, photos[b]!.print) <= SAME_LOOK) join(a, b);
      }
    });
  }
  const groups = new Map<number, Photo[]>();
  photos.forEach((p, i) => {
    const g = groups.get(find(i));
    if (g) g.push(p);
    else groups.set(find(i), [p]);
  });
  return [...groups.values()];
}

const ORDER = { ready: 0, 'needs-person': 1, held: 2 };

/** What there is to see of one moment: what people decided about, or else the best photo of it. */
export function cardsOf(moment: Photo[]): Card[] {
  const decided = moment.filter((p) => p.decision);
  if (decided.length)
    return decided.map((photo) => ({
      photo,
      group: photo.decision!,
      reason: photo.decision === photo.verdict ? photo.reason : null,
      moment,
    }));
  const [photo] = moment.toSorted(
    (a, b) => ORDER[a.verdict] - ORDER[b.verdict] || b.clue - a.clue || b.worth - a.worth,
  );
  // The AI saw something in its twin that a person should judge.
  if (photo!.verdict === 'ready' && moment.some((p) => p.sensitive))
    return [{ photo: photo!, group: 'needs-person', reason: 'much like one the AI had doubts about', moment }];
  return [{ photo: photo!, group: photo!.verdict, reason: photo!.reason, moment }];
}

/** Nobody picked means every photo, scenery included. */
export function fits(photo: Photo, { people, others }: PhotoFilter): boolean {
  return !people.length || !!others || photo.people.some((id) => people.includes(id));
}

/** More than any value, place or year can add up to. */
const TURN = 1e6;

/**
 * Takes the best one again and again. Each place that comes up twice, and each year, makes the next one there worth
 * less. Before all that, `people` take turns: next is a photo with whoever has the fewest so far, and one with none of
 * them comes last.
 */
export function spread(
  from: Photo[],
  count: number,
  value: (p: Photo) => number,
  before: Iterable<Photo> = [],
  people: string[] = [],
): Photo[] {
  const left = [...from];
  const had = new Map(people.map((id) => [id, 0]));
  const known = new Map(left.map((p) => [p, p.people.filter((id) => had.has(id))]));
  const fewest = (p: Photo) => (people.length ? Math.min(TURN, ...known.get(p)!.map((id) => had.get(id)!)) : 0);
  const places = new Map<string, number>();
  const years = new Map<string, number>();
  const add = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
  const use = (p: Photo) => {
    add(places, p.place);
    add(years, p.taken.slice(0, 4));
    for (const id of p.people) if (had.has(id)) add(had, id);
  };
  for (const p of before) use(p);
  const picked: Photo[] = [];
  while (picked.length < count && left.length) {
    let best = 0;
    let most = -Infinity;
    left.forEach((p, i) => {
      const v = value(p) - (places.get(p.place) ?? 0) - (years.get(p.taken.slice(0, 4)) ?? 0) * 0.2 - fewest(p) * TURN;
      if (v > most) {
        best = i;
        most = v;
      }
    });
    // The last one fills the gap. Splice would move everything after it, each time.
    const p = left[best]!;
    left[best] = left.at(-1)!;
    left.pop();
    use(p);
    picked.push(p);
  }
  return picked;
}
