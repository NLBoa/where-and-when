/** What the judge and the suggestions need from the town list. Server only. */
export interface Town {
  /** GeoNames' own name, the one Immich uses too, e.g. "New York City". */
  name: string;
  /** ISO code, e.g. "US". */
  country: string;
  /** State, region or province, e.g. "New York". May be ''. */
  region: string;
  lat: number;
  lon: number;
  population: number;
}

export interface Near { country?: string; region?: string }

export interface TownList {
  /** ISO code for a country's name in any common language, a nickname or a code people type ("USA", "Italia", "Holland"). No typos. */
  country(text: string): string | undefined;
  /** The English name, e.g. "Italy". */
  countryName(code: string): string;
  /** Codes of countries spelled almost like this, closest first. Empty when nothing is close enough. */
  countryLike(text: string): string[];
  /** Codes of the countries that a broken-up one became: "Czechoslovakia" is Czechia and Slovakia. Forgives typos. Empty for any other text. */
  formerCountry(text: string): string[];
  /** Full name of a US state (or the District of Columbia) from its name, postal code or nickname such as "DC". No typos. */
  state(text: string): string | undefined;
  /** States spelled almost like this, closest first. */
  stateLike(text: string): string[];
  /**
   * Towns with exactly this name in plain form. Own names first, then most people. A town's own name counts, and so do its other names
   * ("Roma", "NYC"). `own` is true when the town's own name matched, not another name for it.
   */
  named(text: string, near?: Near): { town: Town; own: boolean }[];
  /** Towns spelled almost like this, with how many slips. Fewest slips first, then most people. */
  like(text: string, near?: Near): { town: Town; slips: number }[];
}

export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
