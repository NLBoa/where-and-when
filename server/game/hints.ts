/**
 * Help for the boxes nobody has solved by the second lap. A hint narrows a box down without solving it, and says
 * nothing about the other boxes. It is read on the TV, so it stays under about 15 letters. Server only: it is made from
 * the answer.
 */
import type { PartKey } from '../../shared/types.ts';
import type { Answer } from '../contracts.ts';
import { rightValue } from './score.ts';
import { PART_KEYS, type Board, type PartState } from './types.ts';

/** Turns `area: names` around, so a name can be looked up. An underscore stands for a space inside a name. */
const areas = (list: Record<string, string>) =>
  new Map(
    Object.entries(list).flatMap(([area, names]) =>
      names.split(/[ ,]+/).map((n) => [n.replaceAll('_', ' '), area] as const),
    ),
  );

/** By ISO code. Mostly the UN's regions, but with the names and borders people use when they talk. */
const WORLD = areas({
  'Western Europe': 'GB IE FR DE NL BE LU CH AT LI MC GG JE IM',
  'Northern Europe': 'IS NO SE FI DK EE LV LT FO AX SJ',
  'Southern Europe': 'IT ES PT GR MT CY HR SI BA RS ME MK AL XK AD SM VA GI',
  'Eastern Europe': 'PL CZ SK HU RO BG UA MD BY RU',
  'the Middle East': 'TR IL PS JO LB SY IQ IR SA YE OM AE QA BH KW',
  'Central Asia': 'KZ UZ TM KG TJ',
  'Western Asia': 'GE AM AZ',
  'South Asia': 'IN PK BD LK NP BT MV AF',
  'East Asia': 'CN JP KR KP TW HK MO MN',
  'Southeast Asia': 'TH VN KH LA MM MY SG ID PH BN TL CX CC',
  'North Africa': 'EG LY TN DZ MA EH SD',
  'West Africa': 'SN GM GN GW SL LR CI GH TG BJ NG NE BF ML MR CV SH',
  'Central Africa': 'CM CF TD GA GQ CG CD ST',
  'East Africa': 'KE TZ UG RW BI ET ER DJ SO SS MG MU SC KM RE YT IO',
  'Southern Africa': 'ZA NA BW ZW ZM MW MZ AO LS SZ',
  'North America': 'US CA MX GL BM PM',
  'Central America': 'GT BZ HN SV NI CR PA',
  'the Caribbean': 'CU JM HT DO PR BS BB TT AG DM GD KN LC VC AI AW BL BQ CW GP KY MF MQ MS SX TC VG VI',
  'South America': 'BR AR CL PE CO VE EC BO PY UY GY SR GF FK',
  Oceania: 'AU NZ PG FJ SB VU NC PF WS AS TO TV KI NR FM MH PW GU MP CK NU TK WF NF PN UM',
});
/** The Census Bureau's four regions, except that Delaware, Maryland and DC count as the Northeast here. */
const HOME = areas({
  'the Northeast':
    'Maine New_Hampshire Vermont Massachusetts Rhode_Island Connecticut New_York New_Jersey Pennsylvania Delaware Maryland District_of_Columbia',
  'the South':
    'Virginia West_Virginia North_Carolina South_Carolina Georgia Florida Kentucky Tennessee Alabama Mississippi Arkansas Louisiana Oklahoma Texas',
  'the Midwest':
    'Ohio Michigan Indiana Illinois Wisconsin Minnesota Iowa Missouri North_Dakota South_Dakota Nebraska Kansas',
  'the West':
    'Montana Idaho Wyoming Colorado New_Mexico Arizona Utah Nevada Washington Oregon California Alaska Hawaii',
});
/**
 * Not seasons: those are the other way around south of the equator. "May" is never named, so no month is spelled out.
 */
const QUARTERS = ['Jan to Mar', 'Apr to Jun', 'Jul to Sep', 'Oct to Dec'];

const lettersOf = (name: string) => name.normalize('NFC').match(/\p{L}/gu) ?? [];
const firstLetter = (name: string) => (lettersOf(name)[0] ?? '?').toLocaleUpperCase('en');

function cityHint(city: string): string {
  const { length } = lettersOf(city);
  // The first letter of a name like "Å" would be all of it.
  return length > 2 ? `${firstLetter(city)}, ${length} letters` : 'a very short name';
}

function yearHint(year: number, now: number): string {
  const from = year - (year % 10);
  // A decade that isn't over would show years that can't be right.
  return from + 9 > now ? `since ${from}` : `${from}-${from + 9}`;
}

export function hintFor(
  key: PartKey,
  part: PartState,
  a: Answer,
  home: boolean,
  now = new Date().getFullYear(),
): string {
  // A close year or month leaves two answers, so a decade or a part of the year could be enough to pick the right one.
  if (part.state === 'close' && (key === 'year' || key === 'month')) return `1 ${key} off`;
  if (key === 'year') return yearHint(a.year, now);
  if (key === 'month') return QUARTERS[Math.floor((a.month - 1) / 3)]!;
  if (key === 'city') return cityHint(a.city);
  const place = rightValue('place', a, home);
  return (home ? HOME.get(place) : WORLD.get(a.countryCode)) ?? `starts with ${firstLetter(place)}`;
}

/** The same board with a hint on every box that isn't solved and has none. */
export function withHints(board: Board, a: Answer, home: boolean, now?: number): Board {
  const next = structuredClone(board);
  for (const key of PART_KEYS)
    if (next[key].state !== 'solved') next[key].hint ??= hintFor(key, next[key], a, home, now);
  return next;
}
