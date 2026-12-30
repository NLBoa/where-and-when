/** Country names and codes. */
import countries from 'i18n-iso-countries';

const names = new Intl.DisplayNames(['en'], { type: 'region' });

/** The country behind the name Immich gives it. Immich takes its names from this same list. */
export function countryOf(name: string): { code: string; name: string } {
  const code = countries.getAlpha2Code(name, 'en') ?? countries.getSimpleAlpha2Code(name, 'en');
  if (!code) return { code: '', name };
  // "Myanmar (Burma)" and "Hong Kong SAR China" say more than a player would.
  return { code, name: (names.of(code) ?? name).replace(/ \(.*\)$| SAR China$/, '') };
}
