/** The invented album people can play with before Immich is connected. No real person, trip or photo is involved. */

export type Who = 'ana' | 'ben' | 'cam' | 'dee' | 'gus' | 'ivy' | 'stranger';
export type Scene =
  | 'square'
  | 'cove'
  | 'lake'
  | 'ski'
  | 'canal'
  | 'canyon'
  | 'temple'
  | 'porch'
  | 'harbour'
  | 'waterfall'
  | 'hills'
  | 'lanterns';

export const FAMILY: Record<Who, { name: string; id: string }> = {
  ana: { name: 'Ana', id: person(1) },
  ben: { name: 'Ben', id: person(2) },
  cam: { name: 'Cam', id: person(3) },
  dee: { name: 'Dee', id: person(4) },
  gus: { name: 'Gus', id: person(5) },
  ivy: { name: 'Ivy', id: person(6) },
  // Someone Immich found but nobody has named.
  stranger: { name: '', id: person(7) },
};
export const HIDDEN_PERSON = { name: 'Old Neighbour', id: person(8), isHidden: true };

export interface SamplePhoto {
  id: string;
  scene: Scene;
  who: Who[];
  city: string | null;
  state: string | null;
  country: string | null;
  /** Of the town, not of the exact spot. */
  lat: number | null;
  lon: number | null;
  taken: string;
  /** The file doesn't say when it was taken, so `taken` is only when it was saved. */
  undated?: true;
  camera: string | null;
  favorite: boolean;
  duplicateId: string | null;
  seed: number;
  /** Moves everyone this many pixels, for the pictures of a burst. */
  nudge?: number;
  /** A finished picture from client/public/sample, used instead of painting one. */
  file?: { name: string; width: number; height: number };
  /** Awkward cases, so the sorting has something to catch. */
  flaw?: 'blurry' | 'dark' | 'tiny' | 'broken';
  type?: 'VIDEO';
}

function person(n: number): string {
  return `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
}
function photoId(n: number): string {
  return `11111111-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

type Place = [city: string, state: string, country: string, lat: number, lon: number];
/** One photo for each day. */
type Trip = [...Place, scene: Scene, days: string[], who: Who[]];
const US = 'United States of America';
const ALL: Who[] = ['ana', 'ben', 'cam', 'dee', 'gus', 'ivy'];
const HOME: Who[] = ['ana', 'ben', 'cam', 'ivy'];

const TRIPS: Trip[] = [
  [
    'Burlington',
    'Vermont',
    US,
    44.48,
    -73.21,
    'porch',
    ['2014-11-27', '2016-05-08', '2017-11-23', '2020-10-31', '2023-11-23'],
    ALL,
  ],
  ['Stowe', 'Vermont', US, 44.47, -72.69, 'ski', ['2015-01-17', '2019-01-19', '2022-02-05', '2025-02-01'], HOME],
  ['Lake Placid', 'New York', US, 44.28, -73.98, 'lake', ['2013-07-05', '2017-07-08', '2024-07-06'], ALL],
  ['Saranac Lake', 'New York', US, 44.33, -74.13, 'lake', ['2014-07-06'], ['gus', 'ivy']],
  ['Portland', 'Maine', US, 43.66, -70.26, 'harbour', ['2016-08-14', '2019-08-10', '2024-08-17'], HOME],
  ['Boston', 'Massachusetts', US, 42.36, -71.06, 'harbour', ['2017-10-08', '2022-12-10'], HOME],
  ['Moab', 'Utah', US, 38.57, -109.55, 'canyon', ['2018-04-12'], HOME],
  ['Savannah', 'Georgia', US, 32.08, -81.09, 'porch', ['2019-03-20'], ['ana', 'ben']],
  ['San Diego', 'California', US, 32.72, -117.16, 'cove', ['2021-02-15', '2024-04-15'], HOME],
  ['Asheville', 'North Carolina', US, 35.6, -82.55, 'hills', ['2020-10-10'], ['ana', 'ivy']],
  ['Hilo', 'Hawaii', US, 19.71, -155.08, 'waterfall', ['2022-12-27', '2022-12-29'], HOME],
  ['Park City', 'Utah', US, 40.65, -111.5, 'ski', ['2023-01-06'], ['ben', 'cam', 'ivy']],
  ['Santa Fe', 'New Mexico', US, 35.69, -105.94, 'canyon', ['2025-03-18'], ['ana', 'dee']],
  ['Cape May', 'New Jersey', US, 38.94, -74.91, 'cove', ['2023-08-26'], HOME],
  ['Ithaca', 'New York', US, 42.44, -76.5, 'waterfall', ['2025-06-28'], ['ben', 'cam', 'gus']],
  ['Lisbon', 'Lisbon', 'Portugal', 38.72, -9.14, 'square', ['2019-06-11', '2019-06-12'], ALL],
  ['Sintra', 'Lisbon', 'Portugal', 38.8, -9.38, 'hills', ['2019-06-13'], HOME],
  ['Lagos', 'Faro', 'Portugal', 37.1, -8.67, 'cove', ['2019-06-16'], HOME],
  ['Kyoto', 'Kyoto', 'Japan', 35.01, 135.77, 'temple', ['2017-11-18', '2017-11-19'], ['ana', 'ben', 'dee', 'ivy']],
  ['Osaka', 'Osaka', 'Japan', 34.69, 135.5, 'lanterns', ['2017-11-21'], ['ana', 'ben', 'ivy']],
  [
    'Amsterdam',
    'North Holland',
    'Netherlands',
    52.37,
    4.9,
    'canal',
    ['2018-05-04', '2018-05-05'],
    ['ana', 'dee', 'gus'],
  ],
  ['Haarlem', 'North Holland', 'Netherlands', 52.38, 4.64, 'canal', ['2018-05-06'], ['dee', 'gus']],
  ['Kraków', 'Lesser Poland Voivodeship', 'Poland', 50.06, 19.94, 'square', ['2012-09-15'], ['dee', 'gus']],
  ['Zakopane', 'Lesser Poland Voivodeship', 'Poland', 49.3, 19.95, 'ski', ['2012-12-29'], ['dee', 'gus']],
  ['Reykjavík', 'Capital Region', 'Iceland', 64.15, -21.94, 'harbour', ['2022-08-02'], HOME],
  ['Vík', 'South', 'Iceland', 63.42, -19.01, 'waterfall', ['2022-08-04'], HOME],
  ['Edinburgh', 'Scotland', 'United Kingdom', 55.95, -3.19, 'hills', ['2016-05-21'], ['ana', 'dee', 'gus', 'ivy']],
  ['Whitby', 'England', 'United Kingdom', 54.49, -0.61, 'harbour', ['2016-05-25'], ['dee', 'gus']],
  ['Annecy', 'Auvergne-Rhône-Alpes', 'France', 45.9, 6.13, 'canal', ['2015-07-22'], ['ana', 'ben', 'ivy']],
  ['Cassis', "Provence-Alpes-Côte d'Azur", 'France', 43.21, 5.54, 'cove', ['2015-07-26'], ['ana', 'ben', 'ivy']],
  ['Hội An', 'Quảng Nam', 'Vietnam', 15.88, 108.33, 'lanterns', ['2024-02-17'], HOME],
  ['Queenstown', 'Otago', 'New Zealand', -45.03, 168.66, 'lake', ['2024-07-09'], HOME],
  ['Québec', 'Quebec', 'Canada', 46.81, -71.21, 'porch', ['2023-12-28'], ALL],
  ['Banff', 'Alberta', 'Canada', 51.18, -115.57, 'lake', ['2021-08-19'], HOME],
  ['Halifax', 'Nova Scotia', 'Canada', 44.65, -63.57, 'harbour', ['2021-08-03'], ['cam', 'gus']],
  ['Oaxaca', 'Oaxaca', 'Mexico', 17.07, -96.72, 'lanterns', ['2025-11-01'], HOME],
  ['Bergen', 'Vestland', 'Norway', 60.39, 5.32, 'harbour', ['1998-05-16'], ['ana', 'dee', 'gus']],
  ['Galway', 'Connacht', 'Ireland', 53.27, -9.06, 'harbour', ['2004-09-11'], ['ana', 'dee', 'gus']],
  // Nobody in these: every backdrop once.
  ['Seville', 'Andalusia', 'Spain', 37.39, -5.98, 'square', ['2018-10-06'], []],
  ['Monterey', 'California', US, 36.6, -121.89, 'cove', ['2021-02-18'], []],
  ['Bled', 'Bled', 'Slovenia', 46.37, 14.11, 'lake', ['2019-09-14'], []],
  ['Zermatt', 'Valais', 'Switzerland', 46.02, 7.75, 'ski', ['2020-02-08'], []],
  ['Bruges', 'Flanders', 'Belgium', 51.21, 3.22, 'canal', ['2018-05-08'], []],
  ['Page', 'Arizona', US, 36.91, -111.46, 'canyon', ['2018-04-16'], []],
  ['Nara', 'Nara', 'Japan', 34.69, 135.8, 'temple', ['2017-11-22'], []],
  ['Charleston', 'South Carolina', US, 32.78, -79.93, 'porch', ['2019-03-23'], []],
  ['Camden', 'Maine', US, 44.21, -69.06, 'harbour', ['2019-08-12'], []],
  ['Skógar', 'South', 'Iceland', 63.53, -19.51, 'waterfall', ['2022-08-05'], []],
  ['Woodstock', 'Vermont', US, 43.62, -72.52, 'hills', ['2023-10-14'], []],
  ['Hội An', 'Quảng Nam', 'Vietnam', 15.88, 108.33, 'lanterns', ['2024-02-18'], []],
];

/** Small repeatable random numbers, so the sample album is the same every time. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleAlbum(): SamplePhoto[] {
  const random = seeded(24);
  const album: SamplePhoto[] = [];
  const add = (p: Pick<SamplePhoto, 'scene' | 'who' | 'taken'> & Partial<SamplePhoto>) => {
    const n = album.length + 1;
    album.push({
      city: null,
      state: null,
      country: null,
      lat: null,
      lon: null,
      camera: 'Sample Cam 5',
      favorite: false,
      duplicateId: null,
      seed: n * 7919,
      ...p,
      id: photoId(n),
    });
    return album.at(-1)!;
  };
  const day = (date: string, minutes = 0) =>
    new Date(Date.parse(`${date}T14:00:00.000Z`) + minutes * 60_000).toISOString();
  const at = ([city, state, country, lat, lon]: Place) => ({ city, state, country, lat, lon });

  for (const [city, state, country, lat, lon, scene, days, who] of TRIPS) {
    days.forEach((date, i) => {
      const group = who.filter(() => random() < 0.55);
      if (who.length && !group.length) group.push(who[i % who.length]!);
      add({
        ...at([city, state, country, lat, lon]),
        scene,
        who: i === 0 ? who : group,
        taken: day(date),
        favorite: random() < 0.15,
      });
    });
  }

  const rome = at(['Rome', 'Lazio', 'Italy', 41.89, 12.48]);
  const lisbon = at(['Lisbon', 'Lisbon', 'Portugal', 38.72, -9.14]);
  const moab = at(['Moab', 'Utah', US, 38.57, -109.55]);
  const porto = at(['Porto', 'Porto', 'Portugal', 41.15, -8.61]);
  add({
    ...rome,
    scene: 'square',
    who: [],
    taken: day('2019-06-20'),
    file: { name: 'rome.jpg', width: 900, height: 600 },
  });
  add({
    ...rome,
    scene: 'square',
    who: [],
    taken: day('2019-06-22'),
    file: { name: 'portrait.jpg', width: 600, height: 900 },
  });
  add({
    ...at(['Lake Placid', 'New York', US, 44.28, -73.98]),
    scene: 'lake',
    who: [],
    taken: day('2021-10-09'),
    file: { name: 'lake.jpg', width: 900, height: 675 },
  });

  // Two copies Immich has marked as duplicates.
  const twin = {
    ...lisbon,
    scene: 'square' as const,
    who: ['ana', 'ivy'] as Who[],
    taken: day('2019-06-14'),
    duplicateId: '22222222-0000-4000-8000-000000000001',
  };
  add({ ...twin, seed: add(twin).seed });
  // A burst taken seconds apart.
  for (let i = 0; i < 4; i++)
    add({
      ...moab,
      scene: 'canyon',
      who: ['cam', 'ivy'],
      taken: day('2018-04-13', i * 0.05),
      seed: 4242,
      nudge: i * 14,
    });
  // Photos the sorting should hold back.
  for (const flaw of ['blurry', 'blurry', 'dark', 'dark', 'tiny'] as const)
    add({ ...porto, scene: 'harbour', who: ['ben', 'cam'], taken: day('2019-06-18', album.length * 7), flaw });
  // A picture file that cannot be opened.
  add({ ...porto, scene: 'harbour', who: ['ben'], taken: day('2019-06-18', 999), flaw: 'broken' });
  // No place.
  add({ scene: 'hills', who: ['dee', 'gus'], taken: day('2010-05-01') });
  add({ scene: 'porch', who: ['ana'], taken: day('2016-09-03') });
  add({ scene: 'cove', who: [], taken: day('2020-07-19') });
  // No date.
  add({ ...lisbon, scene: 'square', who: ['ana', 'ben'], taken: day('2024-03-02'), undated: true });
  add({ ...moab, scene: 'canyon', who: ['ivy'], taken: day('2024-03-02', 1), undated: true });
  add({
    ...at(['Banff', 'Alberta', 'Canada', 51.18, -115.57]),
    scene: 'lake',
    who: ['cam', 'gus'],
    taken: day('2024-03-02', 2),
    undated: true,
  });
  // Scans: no camera, and a date that may only be the day they were scanned.
  add({
    ...at(['Gdańsk', 'Pomeranian Voivodeship', 'Poland', 54.35, 18.65]),
    scene: 'harbour',
    who: ['dee', 'gus'],
    taken: day('2024-01-01'),
    camera: null,
  });
  add({
    ...at(['Bath', 'England', 'United Kingdom', 51.38, -2.36]),
    scene: 'canal',
    who: ['dee'],
    taken: day('2024-01-01', 3),
    camera: null,
  });
  // Nobody named, and a video.
  add({ ...lisbon, scene: 'square', who: ['stranger'], taken: day('2019-06-14', 90) });
  add({ ...lisbon, scene: 'square', who: ['ivy'], taken: day('2019-06-14', 120), type: 'VIDEO' });
  return album;
}
