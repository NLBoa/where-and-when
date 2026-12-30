/** Every number of the photo game that someone might want to change, for the server and the pages alike. */
export const RULES = {
  // ---------- How long a game is ----------

  /** The scores to play to, for the host to choose from. */
  targets: [1000, 2000, 3000],
  defaultTarget: 2000,
  /** The game ends after this many photos, even if nobody has reached the target. */
  maxPhotos: 15,
  /** Times everybody gets a turn on one photo. */
  laps: 2,
  /** From this lap on, every box nobody has solved shows a hint. */
  hintLap: 2,
  maxPlayers: 8,
  minPlayers: 2,
  /** How many photos a game for one can have. It ends after the last one, whatever the score. */
  soloPhotos: [5, 10, 15],

  // ---------- One photo and its turns ----------

  /** Everybody looks at the photo before the first turn. */
  revealSeconds: 5,
  /** The photo shrinking into the frame, between the reveal and the first turn. */
  shrinkMs: 800,
  turnSeconds: 30,
  /** Extra time the server allows for AirPlay delay. Never shown. */
  turnGraceMs: 2000,
  /** A player who drops during their own turn has this long to come back before it passes. */
  dropGraceMs: 5000,
  /** A host who drops off has this long to come back before another player gets the host's buttons. */
  hostGraceMs: 10_000,
  /** How long everyone sees the result of a guess before the next turn. A steal needs its animation. */
  resultMs: 2600,
  stealResultMs: 4200,
  /** The answer stays up this long, unless the host goes on sooner. */
  answerSeconds: 8,
  /** After this, a typed place only counts if it is spelled like the answer. */
  judgeTimeoutMs: 3000,

  // ---------- The lobby and empty games ----------

  /** Photos each player looks through before the game. */
  checkPhotosEach: 10,
  /** With everyone gone this long, anybody may set up a new game. */
  emptyGameMs: 60_000,
  /** With everyone gone this long, a game that is going on ends and the TV shows the lobby and its code again. */
  emptyLobbyMs: 2 * 60_000,
  /** With everyone gone this long, the game is forgotten and the TV shows the code for a new one. */
  forgetGameMs: 30 * 60_000,

  // ---------- Points ----------

  /** Photos from this country ask for the state instead of the country. */
  homeCountry: 'US',
  /** A guessed town this near the right one is "close". */
  closeCityKm: 50,
  /** Each box scores by itself. A town in the right country or state brings that box along, see `scoreGuess`. */
  points: {
    place: { exact: 100, close: 0 },
    city: { exact: 300, close: 100 },
    year: { exact: 200, close: 50 },
    month: { exact: 300, close: 100 },
    /** All four in one guess, before anything is solved. */
    allAtOnce: 100,
  },
} as const;

/** The most one photo can bring: all four boxes in the first guess. */
export const PERFECT_PHOTO = Object.values(RULES.points).reduce<number>(
  (sum, p) => sum + (typeof p === 'number' ? p : p.exact),
  0,
);

/** The hats players choose from, one player each. */
export const HATS = {
  yellow: '#F2C230',
  blue: '#3F7FD6',
  green: '#3FA652',
  purple: '#8B4BB8',
  orange: '#EF7D2F',
  pink: '#EC6FA8',
  teal: '#3CC4C0',
  white: '#E8EEF4',
} as const;
export const HAT_IDS = Object.keys(HATS) as (keyof typeof HATS)[];
export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
