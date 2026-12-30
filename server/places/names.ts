/** Names people use that GeoNames and the built-in country names don't cover. Keys are in plain form (see normalize.ts). */

/** Languages whose country names count. English comes first, so it wins a clash. */
export const LANGUAGES = ['en', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'pl', 'sv', 'da', 'nb', 'fi', 'cs', 'hu', 'ru', 'uk', 'el', 'he', 'ar', 'ja', 'ko', 'zh'];

/** Shorter English names than the built-in ones. */
export const COUNTRY_NAMES: Record<string, string> = {
  TR: 'Turkey', MM: 'Myanmar', HK: 'Hong Kong', MO: 'Macau', CD: 'DR Congo', CG: 'Republic of the Congo', PS: 'Palestine',
  CI: 'Ivory Coast', BA: 'Bosnia and Herzegovina', TT: 'Trinidad and Tobago', AG: 'Antigua and Barbuda',
};

export const COUNTRY_NICKNAMES: Record<string, string> = {
  usa: 'US', us: 'US', america: 'US', states: 'US', 'united states of america': 'US', 'us of a': 'US',
  uk: 'GB', gb: 'GB', britain: 'GB', 'great britain': 'GB', england: 'GB', scotland: 'GB', wales: 'GB', 'northern ireland': 'GB',
  'republic of ireland': 'IE', eire: 'IE', holland: 'NL', 'czech republic': 'CZ', turkiye: 'TR', 'cote divoire': 'CI',
  korea: 'KR', 'republic of korea': 'KR', dprk: 'KP', 'russian federation': 'RU', uae: 'AE', emirates: 'AE', 'viet nam': 'VN',
  burma: 'MM', macao: 'MO', prc: 'CN', 'mainland china': 'CN', nz: 'NZ', aotearoa: 'NZ', oz: 'AU', 'down under': 'AU', ksa: 'SA',
  congo: 'CG', drc: 'CD', 'democratic republic of congo': 'CD', 'democratic republic of the congo': 'CD',
  'cabo verde': 'CV', swaziland: 'SZ', macedonia: 'MK', 'east timor': 'TL', vatican: 'VA', 'holy see': 'VA',
  bosnia: 'BA', herzegovina: 'BA', trinidad: 'TT', tobago: 'TT', antigua: 'AG', 'saint kitts': 'KN', 'saint vincent': 'VC',
  'us virgin islands': 'VI', falklands: 'FK', faroes: 'FO', 'sao tome': 'ST', car: 'CF', png: 'PG', rsa: 'ZA', svalbard: 'SJ',
  czech: 'CZ', czechland: 'CZ', 'slovak republic': 'SK', 'republic of china': 'TW', burkina: 'BF', rok: 'KR', 'la france': 'FR',
  // What people there call it, in our letters.
  nippon: 'JP', nihon: 'JP', hanguk: 'KR', zhongguo: 'CN', bharat: 'IN', hindustan: 'IN', misr: 'EG', hellas: 'GR', helvetia: 'CH',
  // Pet names.
  nam: 'VN', murica: 'US', merica: 'US', 'land of the free': 'US', canadia: 'CA', 'great white north': 'CA', straya: 'AU', aus: 'AU', aussie: 'AU', blighty: 'GB', 'old blighty': 'GB', 'emerald isle': 'IE',
  'land of the long white cloud': 'NZ', 'land of the rising sun': 'JP', 'land of rising sun': 'JP', 'land of the morning calm': 'KR',
  'hermit kingdom': 'KP', 'middle kingdom': 'CN', 'land of smiles': 'TH', 'lion city': 'SG', 'land of fire and ice': 'IS',
  'land of a thousand lakes': 'FI', 'rainbow nation': 'ZA', 'land of the pharaohs': 'EG',
  // Old names. A country that broke up is in FORMER_COUNTRIES.
  'west germany': 'DE', 'east germany': 'DE', gdr: 'DE', ddr: 'DE', ussr: 'RU', 'soviet union': 'RU', persia: 'IR', siam: 'TH',
  ceylon: 'LK', kampuchea: 'KH', malaya: 'MY', 'dutch east indies': 'ID', 'east pakistan': 'BD', 'ottoman empire': 'TR', mesopotamia: 'IQ',
  transjordan: 'JO', rhodesia: 'ZW', 'southern rhodesia': 'ZW', 'northern rhodesia': 'ZM', zaire: 'CD', 'belgian congo': 'CD',
  abyssinia: 'ET', tanganyika: 'TZ', zanzibar: 'TZ', nyasaland: 'MW', bechuanaland: 'BW', basutoland: 'LS', dahomey: 'BJ',
  'upper volta': 'BF', 'south west africa': 'NA', 'british honduras': 'BZ', 'british guiana': 'GY', 'dutch guiana': 'SR',
  'new hebrides': 'VU', 'western samoa': 'WS', moldavia: 'MD', belorussia: 'BY', byelorussia: 'BY',
};

/** Countries that broke up. The old name counts for every country it became, because whoever types it means the whole of it. */
export const FORMER_COUNTRIES: Record<string, string[]> = {
  czechoslovakia: ['CZ', 'SK'],
  yugoslavia: ['RS', 'HR', 'SI', 'BA', 'ME', 'MK', 'XK'],
};

/** Two-letter country codes that are also everyday words. They only count in capitals. */
export const NOT_A_CODE = new Set(
  'am as at be by do es et in is it la me mu my no so se si to un el er fo pm tv gg id io lo ps va sa nu ne ni pa om bb ye om ws'.split(' '),
);

/** Country names in other languages that say something else in English. */
export const NOT_A_COUNTRY = new Set(['island', 'man', 'cad', 'ira', 'oma']);

export const STATES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware',
  DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
  KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
  PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

export const STATE_NICKNAMES: Record<string, string> = {
  'washington dc': 'DC', 'washington d c': 'DC', 'd c': 'DC', 'dc': 'DC', 'new york state': 'NY', 'upstate new york': 'NY',
  'state of new york': 'NY', 'washington state': 'WA', 'state of washington': 'WA', cali: 'CA', calif: 'CA', 'golden state': 'CA',
  'sunshine state': 'FL', 'lone star state': 'TX', jersey: 'NJ', mass: 'MA', penn: 'PA', penna: 'PA', conn: 'CT', 'aloha state': 'HI',
  'north car': 'NC', 'south car': 'SC', 'n carolina': 'NC', 's carolina': 'SC', 'n dakota': 'ND', 's dakota': 'SD', 'w virginia': 'WV',
  // Short forms from before the two-letter codes.
  ala: 'AL', ariz: 'AZ', ark: 'AR', colo: 'CO', del: 'DE', fla: 'FL', ill: 'IL', ind: 'IN', kan: 'KS', mich: 'MI', minn: 'MN', miss: 'MS',
  mont: 'MT', neb: 'NE', nebr: 'NE', nev: 'NV', okla: 'OK', ore: 'OR', tenn: 'TN', tex: 'TX', wash: 'WA', wis: 'WI', wisc: 'WI', wyo: 'WY',
  socal: 'CA', norcal: 'CA', 'southern california': 'CA', 'northern california': 'CA',
  // What the states call themselves, mostly on license plates.
  'heart of dixie': 'AL', 'last frontier': 'AK', 'grand canyon state': 'AZ', 'natural state': 'AR', 'centennial state': 'CO',
  'constitution state': 'CT', 'nutmeg state': 'CT', 'first state': 'DE', 'peach state': 'GA', 'gem state': 'ID', 'prairie state': 'IL',
  'land of lincoln': 'IL', 'hoosier state': 'IN', 'hawkeye state': 'IA', 'sunflower state': 'KS', 'bluegrass state': 'KY',
  'pelican state': 'LA', 'bayou state': 'LA', vacationland: 'ME', 'pine tree state': 'ME', 'old line state': 'MD', 'bay state': 'MA',
  'great lakes state': 'MI', 'wolverine state': 'MI', 'north star state': 'MN', 'land of 10 000 lakes': 'MN', 'land of 10000 lakes': 'MN',
  'magnolia state': 'MS', 'show me state': 'MO', 'big sky country': 'MT', 'treasure state': 'MT', 'cornhusker state': 'NE',
  'silver state': 'NV', 'granite state': 'NH', 'garden state': 'NJ', 'land of enchantment': 'NM', 'empire state': 'NY',
  'tar heel state': 'NC', 'peace garden state': 'ND', 'buckeye state': 'OH', 'sooner state': 'OK', 'beaver state': 'OR',
  'keystone state': 'PA', 'ocean state': 'RI', 'palmetto state': 'SC', 'mount rushmore state': 'SD', 'volunteer state': 'TN',
  'beehive state': 'UT', 'green mountain state': 'VT', 'old dominion': 'VA', 'evergreen state': 'WA', 'mountain state': 'WV',
  'badger state': 'WI', 'equality state': 'WY', 'cowboy state': 'WY',
};

/** Nickname, GeoNames' name, country. The biggest town with that name is meant. Old names such as Leningrad are in the town list already. */
export const TOWN_NICKNAMES: [string, string, string][] = [
  ['nyc', 'New York City', 'US'], ['ny', 'New York City', 'US'], ['new york', 'New York City', 'US'], ['big apple', 'New York City', 'US'],
  ['la', 'Los Angeles', 'US'], ['l a', 'Los Angeles', 'US'], ['city of angels', 'Los Angeles', 'US'],
  ['sf', 'San Francisco', 'US'], ['san fran', 'San Francisco', 'US'], ['frisco', 'San Francisco', 'US'],
  ['philly', 'Philadelphia', 'US'], ['vegas', 'Las Vegas', 'US'], ['sin city', 'Las Vegas', 'US'],
  ['nola', 'New Orleans', 'US'], ['big easy', 'New Orleans', 'US'],
  ['dc', 'Washington', 'US'], ['d c', 'Washington', 'US'], ['washington dc', 'Washington', 'US'], ['washington d c', 'Washington', 'US'],
  ['chi town', 'Chicago', 'US'], ['chitown', 'Chicago', 'US'], ['windy city', 'Chicago', 'US'], ['beantown', 'Boston', 'US'],
  ['motor city', 'Detroit', 'US'], ['motown', 'Detroit', 'US'], ['atl', 'Atlanta', 'US'], ['mile high city', 'Denver', 'US'],
  ['slc', 'Salt Lake City', 'US'], ['salt lake', 'Salt Lake City', 'US'], ['nashvegas', 'Nashville', 'US'], ['music city', 'Nashville', 'US'],
  ['indy', 'Indianapolis', 'US'], ['jax', 'Jacksonville', 'US'], ['okc', 'Oklahoma City', 'US'], ['kc', 'Kansas City', 'US'],
  ['minny', 'Minneapolis', 'US'], ['cincy', 'Cincinnati', 'US'], ['pdx', 'Portland', 'US'], ['emerald city', 'Seattle', 'US'],
  ['abq', 'Albuquerque', 'US'], ['ac', 'Atlantic City', 'US'], ['san antone', 'San Antonio', 'US'],
  ['tdot', 'Toronto', 'CA'], ['yyz', 'Toronto', 'CA'], ['quebec city', 'Québec', 'CA'], ['cdmx', 'Mexico City', 'MX'],
  ['cabo', 'Cabo San Lucas', 'MX'], ['rio', 'Rio de Janeiro', 'BR'], ['ba', 'Buenos Aires', 'AR'],
  ['city of light', 'Paris', 'FR'], ['eternal city', 'Rome', 'IT'], ['barna', 'Barcelona', 'ES'], ['barca', 'Barcelona', 'ES'],
  ['auld reekie', 'Edinburgh', 'GB'], ['hk', 'Hong Kong', 'HK'], ['kl', 'Kuala Lumpur', 'MY'], ['jburg', 'Johannesburg', 'ZA'],
  ['joburg', 'Johannesburg', 'ZA'], ['saigon', 'Ho Chi Minh City', 'VN'], ['bombay', 'Mumbai', 'IN'], ['tlv', 'Tel Aviv', 'IL'],
  ['gotham', 'New York City', 'US'], ['city that never sleeps', 'New York City', 'US'],
  ['tinseltown', 'Los Angeles', 'US'], ['la la land', 'Los Angeles', 'US'], ['city by the bay', 'San Francisco', 'US'], ['fog city', 'San Francisco', 'US'],
  ['city of brotherly love', 'Philadelphia', 'US'], ['steel city', 'Pittsburgh', 'US'], ['bmore', 'Baltimore', 'US'],
  ['big d', 'Dallas', 'US'], ['h town', 'Houston', 'US'], ['htx', 'Houston', 'US'], ['space city', 'Houston', 'US'], ['atx', 'Austin', 'US'],
  ['satx', 'San Antonio', 'US'], ['magic city', 'Miami', 'US'], ['stl', 'St. Louis', 'US'], ['sactown', 'Sacramento', 'US'], ['sac', 'Sacramento', 'US'],
  ['bean town', 'Boston', 'US'], ['6ix', 'Toronto', 'CA'], ['six', 'Toronto', 'CA'], ['t dot', 'Toronto', 'CA'], ['vancity', 'Vancouver', 'CA'], ['mtl', 'Montréal', 'CA'],
  ['df', 'Mexico City', 'MX'], ['vallarta', 'Puerto Vallarta', 'MX'],
  ['big smoke', 'London', 'GB'], ['manc', 'Manchester', 'GB'], ['city of lights', 'Paris', 'FR'],
  ['serenissima', 'Venice', 'IT'], ['la serenissima', 'Venice', 'IT'], ['floating city', 'Venice', 'IT'],
  ['city of a hundred spires', 'Prague', 'CZ'], ['city of a thousand spires', 'Prague', 'CZ'], ['mother city', 'Cape Town', 'ZA'],
  ['bkk', 'Bangkok', 'TH'], ['holy city', 'Jerusalem', 'IL'], ['melb', 'Melbourne', 'AU'], ['brissie', 'Brisbane', 'AU'], ['brisvegas', 'Brisbane', 'AU'],
];
