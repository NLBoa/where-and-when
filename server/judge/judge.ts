import { RULES } from '../../shared/rules.ts';
import type { GuessInput } from '../../shared/types.ts';
import type { Answer, Judge, PlaceVerdict } from '../contracts.ts';
import { allowedSlips, editDistance, normalize } from '../places/normalize.ts';
import { distanceKm, type Town, type TownList } from '../places/types.ts';
import type { PlaceModel } from './types.ts';

type Judged = Extract<PlaceVerdict, { kind: 'judged' }>;
/** `inPlace`: a close town that lies in the right country or state. */
type Part<T> = { verdict: T; ai: boolean; inPlace?: boolean };

/** Leaves room to answer inside the time the rules allow. */
const BUDGET_MS = RULES.judgeTimeoutMs - 400;
const LONGEST = 60;
/** Said about the game, not a place, as in "same as the answer". The model sometimes falls for it. */
const TRICK = /\b(answer|correct|right|same|true|yes)\b/i;
/** A town this many times larger than its namesake is the one people mean. */
const FAR_BIGGER = 10;
/** Only a town of some size is surely what someone meant in another country. */
const WELL_KNOWN = 15_000;

/**
 * Judges the place names in a guess. The town list decides what it can, because it is instant and knows distances. The local model is
 * only asked about names the list doesn't know, and only sees the typed text and the saved answer.
 */
export function createJudge(towns: TownList, model: PlaceModel): Judge {
  /** What a piece of text says about where: a country's code, or for home photos a state's name. */
  const area = (text: string, home: boolean): string | undefined =>
    (home ? towns.state(text) : undefined) ?? towns.country(text);

  async function judge(guess: Pick<GuessInput, 'place' | 'city'>, answer: Answer, home: boolean): Promise<PlaceVerdict> {
    const until = Date.now() + BUDGET_MS;
    const left = () => until - Date.now();
    const place = tidy(guess.place);
    const [city = '', ...cityAreas] = splitCity(tidy(guess.city), home, area);
    const right = home ? answer.state! : answer.countryCode;

    // The home country itself says nothing beside a state, as in "Maryland, USA".
    const matters = (a: string) => !home || a !== answer.countryCode;
    const named = areasIn(place, home).filter(matters);
    const besideCity = cityAreas.filter(matters);
    if (named.length > 1 || (named[0] && besideCity.some((a) => a !== named[0]))) {
      return { kind: 'pick-one-country', message: `Pick one ${home ? 'state' : 'country'}, then send your guess again.` };
    }

    const where = place ? await judgePlace(place, named[0]) : null;
    // Each box counts by itself. A place typed next to the city, as in "Paris, Texas", is part of the city.
    if (!city || besideCity.some((a) => a !== right)) {
      return result(where, city ? { verdict: 'wrong', ai: false } : null);
    }
    return result(where, await judgeCity(city));

    async function judgePlace(text: string, found: string | undefined): Promise<Part<'exact' | 'wrong'>> {
      const plain = found ?? (home ? towns.country(text) ?? towns.stateLike(text)[0] : towns.countryLike(text)[0]);
      if (plain) return { verdict: plain === right ? 'exact' : 'wrong', ai: false };
      const became = towns.formerCountry(text);
      if (became.length) return { verdict: became.includes(right) ? 'exact' : 'wrong', ai: false };
      if (TRICK.test(text)) return { verdict: 'wrong', ai: false };
      const same = await model.same(home ? 'state' : 'country', text, home ? `${answer.state}, ${answer.country}` : answer.country, left());
      return { verdict: same ? 'exact' : 'wrong', ai: same !== null };
    }

    async function judgeCity(text: string): Promise<Part<'exact' | 'close' | 'wrong'>> {
      const plain = (verdict: 'exact' | 'close' | 'wrong') => ({ verdict, ai: false });
      const near = { country: answer.countryCode };
      const target = findTown(answer);
      const isNear = (t: Town) => !!target && distanceKm(t, target) <= RULES.closeCityKm;
      const close = (found: Town[]) => ({ ...plain('close'), inPlace: found.some((t) => isNear(t) && (!home || normalize(t.region) === normalize(answer.state!))) });
      const isTarget = (t: Town) => !!target && t.lat === target.lat && t.lon === target.lon;

      if (normalize(text) === normalize(answer.city)) return plain('exact');
      const known = towns.named(text, near);
      const namesakes = known.filter((k) => k.own && !isTarget(k.town));
      if (target && known.some((k) => isTarget(k.town)) && namesakes.every((k) => k.town.population * FAR_BIGGER < target.population)) return plain('exact');
      if (known.some((k) => isNear(k.town))) return close(known.map((k) => k.town));
      if (namesakes.length) return plain('wrong');
      // Across a border, as Vatican City is from Rome.
      const abroad = towns.named(text).filter((k) => k.own);
      if (abroad.some((k) => isNear(k.town))) return plain('close');
      if (abroad.some((k) => k.town.population >= WELL_KNOWN)) return plain('wrong');
      // "Italy" in the city box is not a town.
      if (area(text, home)) return plain('wrong');

      const similar = towns.like(text, near);
      const fewest = similar[0]?.slips ?? Infinity;
      const slips = Math.min(slipsTo(text, answer.city), similar.find((s) => isTarget(s.town))?.slips ?? Infinity);
      if (slips < Infinity && slips <= fewest) return plain('exact');
      const nearest = similar.filter((s) => s.slips === fewest).map((s) => s.town);
      if (nearest.some(isNear)) return close(nearest);

      const full = [answer.city, answer.state, answer.country].filter(Boolean).join(', ');
      if (TRICK.test(text)) return plain('wrong');
      const same = await model.same('town', text, full, left());
      if (same === null) return plain('wrong');
      return { verdict: same ? 'exact' : 'wrong', ai: true };
    }
  }

  /** The different countries or states named in one box. "Trinidad and Tobago" is one, "Italy or France" is two. */
  function areasIn(text: string, home: boolean): string[] {
    const whole = area(text, home);
    if (whole) return [whole];
    const pieces = text.split(/\s*[,/;|&+]\s*|\s+(?:or|and)\s+/i).filter(Boolean);
    return [...new Set(pieces.map((p) => area(p, home)).filter((a) => a !== undefined))];
  }

  /** The answer's town in the list: the one with its name that lies nearest the photo. */
  function findTown(answer: Answer): Town | undefined {
    const { lat, lon } = answer;
    const all = towns.named(answer.city, { country: answer.countryCode });
    const own = all.filter((k) => k.own);
    const list = (own.length ? own : all).map((k) => k.town);
    const inState = list.filter((t) => normalize(t.region) === normalize(answer.state ?? ''));
    if (lat === null || lon === null) return inState[0] ?? list[0];
    const photo = { lat, lon };
    const nearest = list.sort((a, b) => distanceKm(a, photo) - distanceKm(b, photo))[0];
    // A town far from the photo only shares the name.
    return nearest && distanceKm(nearest, photo) <= 100 ? nearest : { name: answer.city, country: answer.countryCode, region: answer.state ?? '', population: 0, lat, lon };
  }

  return { judge, get model() { return model.name; }, close: () => model.close() };
}

function result(place: Part<Judged['place'] & string> | null, city: Part<Judged['city'] & string> | null): Judged {
  return { kind: 'judged', place: place?.verdict ?? null, city: city?.verdict ?? null, ...(city?.inPlace && { cityInPlace: true }), by: place?.ai || city?.ai ? 'ai' : 'plain' };
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, LONGEST);

function slipsTo(typed: string, name: string): number {
  const [a, b] = [normalize(typed), normalize(name)];
  const max = allowedSlips(Math.min(a.length, b.length));
  const slips = max ? editDistance(a, b, max) : Infinity;
  return slips <= max ? slips : Infinity;
}

/** "Rome, Italy" is a town and where it is. Of "Rome or Florence" only the first counts, so nobody guesses twice at once. */
function splitCity(text: string, home: boolean, area: (text: string, home: boolean) => string | undefined): string[] {
  const [city = '', ...rest] = text.split(/\s*[/;|]\s*|\s+or\s+/i)[0]!.split(/\s*,\s*/).filter(Boolean);
  return [city, ...rest.map((r) => area(r, home)).filter((a) => a !== undefined)];
}
