/** The names offered while someone types a place. */
import type { Places } from '../contracts.ts';
import type { Area, Gazetteer } from './gazetteer.ts';
import { allowedSlips, editDistance, normalize } from './normalize.ts';
import type { Near } from './types.ts';

const MOST = 6;
/** With fewer names than this, spelling slips are forgiven too. */
const FEW = 3;
const LONGEST = 60;
const WELL_KNOWN = 100_000;

/** Names to offer while someone types. A world list: it knows nothing of the photo. */
export function createPlaces(towns: Gazetteer): Places {
  return {
    suggest(kind, q, within = '') {
      if (q.length > LONGEST) return [];
      const typed = beginnings(q);
      if (!typed.length) return [];
      if (kind !== 'city') return areas(kind === 'country' ? towns.countries : towns.states, typed);

      const near = within.length > LONGEST ? [] : whereabouts(towns, within);
      const search = (where?: Near[]) => {
        const [exact] = (where ?? [undefined]).flatMap((n) => towns.named(q, n));
        // "LA" is Los Angeles before it is the start of Lagos.
        const names = exact && exact.town.population >= WELL_KNOWN ? [exact.town.name] : [];
        names.push(...typed.flatMap((plain) => towns.starting(plain, MOST, where)));
        return names.length < FEW ? [...names, ...towns.almostStarting(typed[0]!, MOST, where)] : names;
      };
      let names = search(near);
      // The country may be the part they got wrong.
      if (!names.length && near.length) names = search();
      return firstOf(names);
    },
  };
}

/** Plain forms of what's typed. The last word may be unfinished, so "st" can become Stockholm as well as St. Louis. */
function beginnings(q: string): string[] {
  const unfinished = /[\p{L}\p{N}]$/u.test(q) ? normalize(`${q}x`).slice(0, -1) : '';
  return [...new Set([unfinished, normalize(q)])].filter(Boolean);
}

/** What the country or state box means so far. "Georgia" is both. Empty when it's unclear. */
function whereabouts(towns: Gazetteer, text: string): Near[] {
  const state = towns.state(text);
  const country = towns.country(text);
  if (state || country)
    return [...(state ? [{ country: 'US', region: state }] : []), ...(country ? [{ country }] : [])];
  const [nearCountry] = towns.countryLike(text);
  const [nearState] = towns.stateLike(text);
  return [
    ...(nearState ? [{ country: 'US', region: nearState }] : []),
    ...(nearCountry ? [{ country: nearCountry }] : []),
  ];
}

function areas(list: Area[], typed: string[]): string[] {
  const names = [
    ...list.filter((a) => typed.some((p) => a.names[0]!.startsWith(p))),
    ...list.filter((a) => typed.some((p) => a.names[0]!.includes(` ${p}`))),
    ...list.filter((a) => typed.some((p) => a.names.some((n) => n.startsWith(p)))),
  ].map((a) => a.name);
  const plain = typed[0]!;
  const max = allowedSlips(plain.length);
  if (max && new Set(names).size < FEW) {
    const close = list.map((a) => ({ name: a.name, slips: editDistance(plain, a.names[0]!, max, true) }));
    names.push(
      ...close
        .filter((c) => c.slips <= max)
        .sort((a, b) => a.slips - b.slips)
        .map((c) => c.name),
    );
  }
  return firstOf(names);
}

const firstOf = (names: string[]) => [...new Set(names)].slice(0, MOST);
