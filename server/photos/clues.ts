import type { Seen } from './screen.ts';

export type ClueKind = 'landmark' | 'view' | 'theme-park' | 'stadium' | 'sign' | 'snow' | 'sports' | 'graduation' | 'halloween' | 'christmas' | 'hanukkah';

/** How far each clue narrows down the place, from 0 to 1. A ski slope is somewhere with mountains, and a team shirt may be worn anywhere. */
const PLACE: Partial<Record<ClueKind, number>> = { landmark: 1, 'theme-park': 1, sign: 1, stadium: 0.9, view: 0.8, snow: 0.4, sports: 0.2 };
/** The same for the time of year. Birthdays, parties and weddings can be any day, so they say nothing. */
const TIME: Partial<Record<ClueKind, number>> = { christmas: 1, hanukkah: 1, halloween: 1, graduation: 0.8, snow: 0.7 };

/** Anything fainter is no clue: by Apple's labels alone, by the picture model alone (toned down), and by the two together. */
const FAINT = { labels: 0.3, model: 0.48, both: 0.38 };
/** The picture model is too sure of itself when it looks alone: it gave a 5 five times as often as the two together. This tones it down. */
const MODEL_ALONE = 0.8;

/**
 * Labels of Apple's Vision that give a photo away: how much each is worth, and how sure the Mac must be for all of it.
 * With a plus, both have to be there.
 */
const LABELS: Record<ClueKind, [number, number, string[]][]> = {
  christmas: [[1, 0.3, ['santa_claus', 'christmas_tree', 'christmas_decoration']]],
  graduation: [[1, 0.5, ['graduation']]],
  hanukkah: [[0.6, 0.4, ['candlestick+flame']]],
  halloween: [[1, 0.3, ['jack_o_lantern']], [0.8, 0.4, ['pumpkin', 'costume+mask']], [0.6, 0.6, ['costume']]],
  'theme-park': [[1, 0.3, ['amusement_park', 'rollercoaster', 'ferris_wheel', 'carousel', 'fairground', 'carnival']]],
  stadium: [[1, 0.4, ['stadium', 'arena']], [0.8, 0.4, ['scoreboard', 'bleachers']]],
  sports: [[0.8, 0.5, ['baseball', 'football', 'soccer', 'hockey', 'basketball', 'rugby', 'cheerleading']], [0.6, 0.5, ['ballgames']]],
  snow: [[1, 0.3, ['skiing', 'snowboarding', 'ski_equipment', 'snowboard', 'snowman', 'sled']], [0.7, 0.8, ['snow']]],
  landmark: [
    [1, 0.3, ['pyramid', 'megalith', 'ruins', 'dome', 'monument', 'obelisk', 'castle']],
    [0.9, 0.3, ['clock_tower', 'tower', 'belltower', 'lighthouse', 'windmill']],
    [0.6, 0.6, ['bridge', 'arch', 'fountain']],
  ],
  view: [
    [0.9, 0.3, ['canyon', 'waterfall', 'volcano', 'glacier', 'geyser', 'cityscape']],
    [0.8, 0.4, ['mountain', 'cliff', 'skyscraper']],
    [0.6, 0.5, ['harbour', 'desert', 'sand_dune', 'hiking']],
  ],
  sign: [[0.6, 0.4, ['street_sign', 'billboards', 'storefront+sign']]],
};
const KINDS = Object.keys(LABELS) as ClueKind[];

/** When an occasion usually is, as month and day. Snow is in the north here. */
const SEASON: Partial<Record<ClueKind, [string, string]>> = {
  halloween: ['10-10', '11-05'], christmas: ['11-20', '01-10'], hanukkah: ['11-20', '01-10'], snow: ['11-15', '04-15'],
};

/** When a photo was taken. `day` is ISO local time. */
export interface When { day: string; dateTrusted: boolean; south: boolean }

/** How well a picture gives away its place and, for less, its time of year: from 1 to 5. A clear landmark alone is worth 5, a Christmas tree 3. */
export function clueScore(seen: Seen | null, when: When): number {
  if (!seen) return 1;
  const best = (worth: Partial<Record<ClueKind, number>>) => Math.max(...KINDS.map((kind) => (worth[kind] ?? 0) * strengthOf(kind, seen, when)));
  return Math.max(1, Math.min(5, Math.round(1 + 4 * best(PLACE) + 1.5 * best(TIME))));
}

/** How well one clue shows, from 0 to 1. Apple's labels and the picture model count the same, and either will do when the other is missing. */
function strengthOf(kind: ClueKind, seen: Seen, when: When): number {
  const sure = (label: string) => Math.min(...label.split('+').map((l) => seen.labels[l] ?? 0));
  const labels = Math.max(...LABELS[kind].map(([worth, enough, names]) => worth * Math.min(1, Math.max(...names.map(sure)) / enough)));
  const model = seen.clues?.[kind] ?? 0;
  const [strength, faint] = !seen.clues ? [labels, FAINT.labels] : seen.mac === false ? [model * MODEL_ALONE, FAINT.model] : [(labels + model) / 2, FAINT.both];
  // The date only backs up what the picture shows already.
  return strength < faint ? 0 : Math.min(1, strength * (inSeason(kind, when) ? 1.2 : 1));
}

function inSeason(kind: ClueKind, { day, dateTrusted, south }: When): boolean {
  if (!dateTrusted) return false;
  const date = day.slice(5, 10);
  if (kind === 'snow' && south) return date >= '06-01' && date <= '10-15';
  const [from, to] = SEASON[kind] ?? [];
  if (!from || !to) return false;
  return from < to ? date >= from && date <= to : date >= from || date <= to;
}
