/** Who this phone's player is in the photos: what is remembered, and the search. */
import type { PersonTile } from '../../../shared/types.ts';

export type Me = { id: string; name: string };
const KEY = 'where-and-when-me';

/** null: they said they aren't in the photos. undefined: never asked. */
export function rememberedMe(): Me | null | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '') as Partial<Me> | null;
    if (saved === null) return null;
    return typeof saved.id === 'string' && typeof saved.name === 'string'
      ? { id: saved.id, name: saved.name }
      : undefined;
  } catch {
    return undefined;
  }
}

export const remember = (me: Me | null) => localStorage.setItem(KEY, JSON.stringify(me));
export const forgetMe = () => localStorage.removeItem(KEY);

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Names that start with it first, then ones where another word does, then the rest that have it somewhere. */
export function findPeople(people: PersonTile[], text: string): PersonTile[] {
  const q = plain(text);
  if (!q) return people;
  const rank = (name: string) => {
    const n = plain(name);
    return n.startsWith(q) ? 0 : n.includes(` ${q}`) ? 1 : n.includes(q) ? 2 : 3;
  };
  return people
    .map((p) => ({ p, r: rank(p.name) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r)
    .map((x) => x.p);
}

/** Everyone, but whoever has the typed name first. */
export function likelyFirst(people: PersonTile[], name: string): PersonTile[] {
  const like = name.trim() ? findPeople(people, name) : [];
  return [...like, ...people.filter((p) => !like.includes(p))];
}

/** A first name that fits the name box, or nothing. */
export const shortName = (name: string) => {
  const first = name.trim().split(/\s+/)[0] ?? '';
  return first.length <= 10 ? first : '';
};
