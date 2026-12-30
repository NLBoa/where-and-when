import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { COUNTRY_NAMES, COUNTRY_NICKNAMES, FORMER_COUNTRIES, LANGUAGES, NOT_A_CODE, NOT_A_COUNTRY, STATE_NICKNAMES, STATES, TOWN_NICKNAMES } from './names.ts';
import { allowedSlips, editDistance, normalize } from './normalize.ts';
import type { Near, Town, TownList } from './types.ts';

/** A country or state with every name it goes by, plain form, its own name first. */
export interface Area { id: string; name: string; names: string[]; population: number }

const FORMER: Area[] = Object.keys(FORMER_COUNTRIES).map((name) => ({ id: name, name, names: [name], population: 0 }));

/** Every town over 500 people, from GeoNames. Kept in flat arrays, because there are about 240,000. */
export class Gazetteer implements TownList {
  readonly countries: Area[] = [];
  readonly states: Area[] = [];
  private readonly countryByName = new Map<string, string>();
  private readonly stateByName = new Map<string, string>();
  private readonly areaByCode = new Map<string, Area>();

  // One item for each town, most people first.
  private readonly names: string[] = [];
  private readonly spot: Uint16Array;
  private readonly lat: Float64Array;
  private readonly lon: Float64Array;
  private readonly population: Uint32Array;
  /** Each country and region pair that has towns. `spot` points here. */
  private readonly spots: { country: string; region: string; plain: string }[] = [];

  // One item for each name: the towns' own names, then nicknames, then other names. Most people first.
  private readonly texts: string[] = [];
  private readonly letters: Int32Array;
  private readonly townOf: Int32Array;
  private readonly ownCount: number;
  /** The first item with this name; `next` leads to the others. */
  private readonly first = new Map<string, number>();
  private readonly next: Int32Array;

  constructor(rows: string) {
    const lines = rows.split('\n').filter(Boolean);
    this.spot = new Uint16Array(lines.length);
    this.lat = new Float64Array(lines.length);
    this.lon = new Float64Array(lines.length);
    this.population = new Uint32Array(lines.length);
    const spotIds = new Map<string, number>();
    const owners: number[] = [];
    const others: string[] = [];
    const otherOwners: number[] = [];
    const people = new Map<string, number>();
    lines.forEach((line, t) => {
      const [name = '', ascii = '', country = '', region = '', lat, lon, population, aliases = ''] = line.split('\t');
      const key = `${country}\t${region}`;
      let spot = spotIds.get(key);
      if (spot === undefined) {
        spotIds.set(key, spot = this.spots.length);
        this.spots.push({ country, region, plain: normalize(region) });
      }
      this.names.push(name);
      this.spot[t] = spot;
      this.lat[t] = Number(lat);
      this.lon[t] = Number(lon);
      this.population[t] = Number(population);
      people.set(country, (people.get(country) ?? 0) + Number(population));
      if (country === 'US') people.set(key, (people.get(key) ?? 0) + Number(population));
      this.texts.push(normalize(name));
      owners.push(t);
      if (ascii) { this.texts.push(ascii); owners.push(t); }
      if (aliases) for (const other of aliases.split('|')) { others.push(other); otherOwners.push(t); }
    });

    this.ownCount = this.texts.length;
    // Our nicknames go before GeoNames' other names, so they win a clash with those.
    for (const [nickname, name, country] of TOWN_NICKNAMES) {
      const t = this.names.findIndex((n, i) => n === name && this.spots[this.spot[i]!]!.country === country);
      if (t >= 0) { this.texts.push(nickname); owners.push(t); }
    }
    for (const other of others) this.texts.push(other);
    this.townOf = Int32Array.from([...owners, ...otherOwners]);
    this.letters = Int32Array.from(this.texts, lettersIn);
    this.next = new Int32Array(this.texts.length).fill(-1);
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const text = this.texts[i]!;
      this.next[i] = this.first.get(text) ?? -1;
      this.first.set(text, i);
    }

    this.addCountries(people);
    for (const [code, name] of Object.entries(STATES)) {
      const names = [normalize(name), code.toLowerCase(), ...Object.keys(STATE_NICKNAMES).filter((n) => STATE_NICKNAMES[n] === code)];
      this.states.push({ id: name, name, names, population: people.get(`US\t${name}`) ?? 0 });
      for (const n of names) this.stateByName.set(n, name);
    }
    this.states.sort((a, b) => b.population - a.population);
  }

  static load(file = new URL('../../assets/gazetteer.tsv.gz', import.meta.url)): Gazetteer {
    return new Gazetteer(gunzipSync(readFileSync(file)).toString('utf8'));
  }

  country(text: string): string | undefined {
    const plain = normalize(text);
    const code = text.trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(code) && !this.countryByName.has(plain)) {
      if (!this.areaByCode.has(code) || STATES[code]) return undefined;
      return NOT_A_CODE.has(plain) && text.trim() !== code ? undefined : code;
    }
    return this.countryByName.get(plain);
  }

  countryName(code: string): string {
    return this.areaByCode.get(code)?.name ?? code;
  }

  countryLike(text: string): string[] {
    return areasLike(this.countries, text);
  }

  formerCountry(text: string): string[] {
    const [closest] = areasLike(FORMER, text);
    return closest ? FORMER_COUNTRIES[closest]! : [];
  }

  state(text: string): string | undefined {
    return this.stateByName.get(normalize(text));
  }

  stateLike(text: string): string[] {
    return areasLike(this.states, text);
  }

  named(text: string, near?: Near): { town: Town; own: boolean }[] {
    const inside = this.inside(near && [near]);
    const found = new Map<number, boolean>();
    for (let i = this.first.get(normalize(text)) ?? -1; i >= 0; i = this.next[i]!) {
      const t = this.townOf[i]!;
      if (!found.has(t) && (!inside || inside[this.spot[t]!])) found.set(t, i < this.ownCount);
    }
    return [...found].map(([t, own]) => ({ town: this.town(t), own }));
  }

  like(text: string, near?: Near): { town: Town; slips: number }[] {
    const plain = normalize(text);
    const letters = lettersIn(plain);
    const max = allowedSlips(plain.length);
    if (!max) return [];
    const inside = this.inside(near && [near]);
    const found = new Map<number, number>();
    for (let i = 0; i < this.texts.length; i++) {
      // Cheap checks first: a slip adds at most one new letter and loses at most one.
      const other = this.letters[i]!;
      if (bits(letters & ~other) > max || bits(other & ~letters) > max) continue;
      const t = this.townOf[i]!;
      if (inside && !inside[this.spot[t]!]) continue;
      const name = this.texts[i]!;
      const allowed = Math.min(max, allowedSlips(name.length));
      const slips = editDistance(plain, name, allowed);
      if (slips <= allowed && slips < (found.get(t) ?? Infinity)) found.set(t, slips);
    }
    return [...found].sort((a, b) => a[1] - b[1] || a[0] - b[0]).map(([t, slips]) => ({ town: this.town(t), slips }));
  }

  /** Names of towns starting with this, then with a later word starting with it, then known by another name that does. */
  starting(plain: string, limit: number, near?: Near[]): string[] {
    const letters = lettersIn(plain);
    const inside = this.inside(near);
    const start = new Map<string, string>();
    const later = new Map<string, string>();
    const known = new Map<string, string>();
    for (let i = 0; i < this.texts.length && start.size < limit; i++) {
      if (i >= this.ownCount && start.size + later.size + known.size >= limit) break;
      if (letters & ~this.letters[i]!) continue;
      const text = this.texts[i]!;
      const at = text.indexOf(plain);
      if (at < 0 || (at > 0 && !text.includes(` ${plain}`))) continue;
      const t = this.townOf[i]!;
      if (inside && !inside[this.spot[t]!]) continue;
      const into = i >= this.ownCount ? known : at === 0 ? start : later;
      const name = this.names[t]!;
      if (/\d$/.test(name)) continue; // "Marseille 13" is a district.
      const key = normalize(name);
      if (into.size < limit && !into.has(key)) into.set(key, name);
    }
    return unique([start, later, known], limit);
  }

  /** Names of towns that almost start with this. Fewest slips first, then most people. */
  almostStarting(plain: string, limit: number, near?: Near[]): string[] {
    const max = allowedSlips(plain.length);
    if (!max) return [];
    const letters = lettersIn(plain);
    const inside = this.inside(near);
    const found = Array.from({ length: max + 1 }, () => new Map<string, string>());
    for (let i = 0; i < this.ownCount; i++) {
      if (bits(letters & ~this.letters[i]!) > max) continue;
      const t = this.townOf[i]!;
      if (inside && !inside[this.spot[t]!]) continue;
      const slips = editDistance(plain, this.texts[i]!, max, true);
      const name = this.names[t]!;
      if (slips <= max && found[slips]!.size < limit && !/\d$/.test(name)) found[slips]!.set(normalize(name), name);
    }
    return unique(found, limit);
  }

  private town(t: number): Town {
    const { country, region } = this.spots[this.spot[t]!]!;
    return { name: this.names[t]!, country, region, lat: this.lat[t]!, lon: this.lon[t]!, population: this.population[t]! };
  }

  /** Which spots lie in any of these areas. Undefined means the whole world. */
  private inside(near?: Near[]): boolean[] | undefined {
    const areas = near?.filter((n) => n.country || n.region).map((n) => ({ country: n.country, region: normalize(n.region ?? '') }));
    if (!areas?.length) return undefined;
    return this.spots.map((s) => areas.some((a) => (!a.country || a.country === s.country) && (!a.region || a.region === s.plain)));
  }

  private addCountries(people: Map<string, number>): void {
    const spoken = LANGUAGES.map((l) => new Intl.DisplayNames([l], { type: 'region' }));
    // Only codes with towns, plus Antarctica: Intl also knows old codes, groups of countries and empty islands.
    const codes = [...new Set([...this.spots.map((s) => s.country), 'AQ'])].filter(Boolean);
    for (const code of codes) {
      const name = COUNTRY_NAMES[code] ?? spoken[0]!.of(code) ?? code;
      const nicknames = Object.keys(COUNTRY_NICKNAMES).filter((n) => COUNTRY_NICKNAMES[n] === code);
      const area = { id: code, name, names: [normalize(name), ...nicknames], population: people.get(code) ?? 0 };
      this.countries.push(area);
      this.areaByCode.set(code, area);
      for (const n of area.names) this.countryByName.set(n, code);
    }
    // English names win over another language's name for somewhere else.
    for (const language of spoken) for (const code of codes) {
      const name = normalize(language.of(code) ?? '');
      if (!name || this.countryByName.has(name) || NOT_A_COUNTRY.has(name)) continue;
      this.countryByName.set(name, code);
      this.areaByCode.get(code)!.names.push(name);
    }
    this.countries.sort((a, b) => b.population - a.population);
  }
}

/** One bit for each letter a name has, and one for anything else, so most names can be skipped without comparing them. */
function lettersIn(text: string): number {
  let set = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i) - 97;
    if (c !== -65) set |= 1 << (c >= 0 && c < 26 ? c : 26);
  }
  return set;
}

function bits(n: number): number {
  n -= (n >>> 1) & 0x55555555;
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

function areasLike(areas: Area[], text: string): string[] {
  const plain = normalize(text);
  const found: { id: string; slips: number }[] = [];
  for (const { id, names } of areas) {
    let best = Infinity;
    for (const name of names) {
      const max = allowedSlips(Math.min(plain.length, name.length));
      const slips = max ? editDistance(plain, name, max) : Infinity;
      if (slips <= max && slips < best) best = slips;
    }
    if (best < Infinity) found.push({ id, slips: best });
  }
  return found.sort((a, b) => a.slips - b.slips).map((f) => f.id);
}

/** The first names from these groups, each place name once. */
function unique(groups: Map<string, string>[], limit: number): string[] {
  const seen = new Map<string, string>();
  for (const group of groups) for (const [key, name] of group) if (!seen.has(key)) seen.set(key, name);
  return [...seen.values()].slice(0, limit);
}
