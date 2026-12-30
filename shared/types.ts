/**
 * The contract between the server, the TV, the phones and the library page.
 * Nothing here may carry a photo's place or date before it is solved or the answer is shown.
 */
import type { HATS } from './rules.ts';

export type HatId = keyof typeof HATS;
/** `place` is the country, or the state for a photo from the home country. */
export type PartKey = 'place' | 'city' | 'year' | 'month';
export type Phase = 'idle' | 'lobby' | 'reveal' | 'guessing' | 'answer' | 'winner';
/** Photos with at least one of these people in them. Nobody means every photo. `others`: every photo, but the ones with these people come first. */
export interface PhotoFilter { people: string[]; others?: boolean }

// ---------- What the TV and phones are shown ----------

export interface PhotoView { id: string; url: string; width: number; height: number }

/** One photo of a finished game in Memory Lane, with its answer, such as "Rome, Italy · June 2019". */
export interface Memory { photo: PhotoView; title: string }

export interface PlayerView {
  id: string; name: string; hat: HatId; score: number;
  connected: boolean;
  /** Who has the host's buttons now. Moves to another player while the host is away. */
  isHost: boolean;
  /** Lobby only. */
  check: { done: number; total: number; finished: boolean } | null;
  /** What they are typing now, e.g. "Italy, Rome". Only the player who is up. */
  typing: string | null;
  /** Their last sent guess for this photo, or "ran out of time" when their boxes were empty. */
  lastGuess: string | null;
  /** Points on this photo so far. `gained` includes `stole`. */
  delta: { gained: number; lost: number; stole: number };
}

export interface PartView {
  key: PartKey;
  label: 'COUNTRY' | 'STATE' | 'CITY' | 'YEAR' | 'MONTH';
  /** `solved` is locked for the rest of the photo. `close` is still open: an exact answer takes it. */
  state: 'open' | 'solved' | 'close';
  /** solved: the right answer. close: the close guess. In the answer phase: always the right answer. */
  value: string | null;
  /** Who solved it or holds the close points. Null on a solved `place` that a city gave away, so nobody was paid for it. */
  by: string | null;
  /** Points for an exact answer. */
  worth: number;
  /** Points that can be stolen from `by` now, or 0. */
  stealable: number;
  /** Help shown on a box nobody has solved, from lap `RULES.hintLap` on, such as "Southern Europe". Null before that and once solved. */
  hint: string | null;
}

export interface Steal { from: string; part: PartKey; points: number }

export interface GuessResult {
  /** Goes up by one each time, so a screen can tell a new result from a repeat. */
  id: number;
  playerId: string;
  /** The headline. `steal` wins over `correct`, which wins over `close`. */
  kind: 'steal' | 'correct' | 'close' | 'wrong' | 'timeout';
  text: string;
  /** All points gained by this guess, steals included. */
  gained: number;
  steals: Steal[];
  /** Only for parts that scored. */
  parts: { key: PartKey; verdict: 'exact' | 'close'; points: number }[];
  bonus: number;
}

export interface TurnView {
  playerId: string;
  status: 'typing' | 'judging' | 'result';
  /** Server clock, ms. */
  endsAt: number;
  seconds: number;
  /** What is in the boxes so far, for a page that was reloaded. Everyone can watch it being typed anyway. */
  boxes: GuessInput;
}

export interface GameView {
  phase: Phase;
  /** Compare with your own clock to run countdowns. */
  serverNow: number;
  /** Set when the game uses the made-up sample photos. */
  sample: boolean;
  /** Everyone plays on the screen that shows the game, so there is no code to scan. */
  oneScreen: boolean;
  /** One player and nobody else can join. `target` is then the most points these photos can bring. */
  solo: boolean;
  code: string;
  joinUrl: string;
  hostUrl: string;
  target: number;
  maxPhotos: number;
  photoNumber: number;
  lap: number;
  laps: number;
  /** In turn order for this photo. Seats on the TV must not move: use `seat` order = `players` order. */
  order: string[];
  /** Players who are in this photo, so they guess after everyone else. Everyone who plays is told, since there may be no TV to say it. */
  inPhoto: string[];
  /** In joining order. Never reordered during a game. */
  players: PlayerView[];
  photo: PhotoView | null;
  firstPlayerId: string | null;
  revealEndsAt: number | null;
  turn: TurnView | null;
  /** The latest result on this photo, kept until the next photo. */
  result: GuessResult | null;
  parts: PartView[];
  lobby: { approved: number; needed: number; everyoneReady: boolean; canStart: boolean; note: string | null; /** Too few photos of the players: the host may let other photos in with `other-photos`. */ canAddOthers: boolean } | null;
  answer: { title: string; solvedInLap: number | null; endsAt: number; seconds: number } | null;
  winner: { winnerIds: string[]; ranking: { playerId: string; rank: number }[]; highlights: { title: string; text: string }[]; /** Every photo shown this game, in order, without the ones the host removed. */ memories: Memory[] } | null;
}

export interface YouView {
  id: string; isHost: boolean;
  /** Who they said they are in the photos. null = not in them. */
  person: { id: string; name: string } | null;
  /** Turns until this player is up on this photo. 0 = up now. null = not again on this photo. */
  turnsUntilUp: number | null;
  /** The photo to check now, without place or date. */
  checkPhoto: PhotoView | null;
  playersDone: number;
}

/** What only the screen that runs a one-screen game gets. */
export interface ScreenView {
  /** The photo to check now, without place or date. One pile for the whole group. */
  checkPhoto: PhotoView | null;
  check: PlayerView['check'];
  /** Who each player said they are in the photos, by player id. */
  people: Record<string, YouView['person']>;
}

export type Problem = 'wrong-code' | 'name-taken' | 'hat-taken' | 'game-full' | 'bad-name' | 'no-game' | 'pick-one-country' | 'empty-guess' | 'not-your-turn' | 'not-allowed' | 'too-few-photos' | 'person-taken' | 'unknown-person';

export interface GuessInput { place: string; city: string; year: number | null; month: number | null }

// ---------- WebSocket: /ws?role=tv  or  /ws?role=phone ----------

export type ToServer =
  /** Reconnect. `token` came with `joined`. From a TV it is the `hostToken` of a one-screen game: this screen runs it from now on. */
  | { type: 'hello'; token: string }
  /**
   * The same name as a dropped player takes that player's seat back, as the person they were. `personId` is from /api/people, null for
   * someone who isn't in the photos. Picking the same person as another player gives `person-taken`, unless `samePerson` is set.
   */
  | { type: 'join'; code: string; name: string; hat: HatId; hostToken?: string; personId?: string | null; samePerson?: boolean }
  /*
   * The screen that runs a one-screen game sends the same messages, but for its players. `join` adds one (`code` is ignored and no `joined`
   * comes back), `leave` with `as` takes one out again in the lobby, and `typing` and `guess` say with `as` whose guess it is.
   */
  /** Changes who they are in the photos. In the lobby it also changes whose photos are played. */
  | { type: 'person'; personId: string | null; samePerson?: boolean }
  | { type: 'check'; photoId: string; keep: boolean }
  /** At most about 5 a second while typing. */
  | { type: 'typing'; guess: GuessInput; as?: string }
  | { type: 'guess'; guess: GuessInput; as?: string }
  /** `next` and `never-again` only work on the answer. `on` is the photo the host saw, since the next one may come up just before the tap arrives. */
  | { type: 'host'; action: 'start' | 'other-photos' | 'next' | 'never-again' | 'play-again' | 'restart'; on?: { photoId: string } }
  | { type: 'leave'; as?: string }
  /** From the host's phone or a TV: ends the game for good and goes back to the first screen, for a new setup. Photo decisions stay. */
  | { type: 'end-game'; /** From whoever set the game up but hasn't joined it yet. */ hostToken?: string };

export type ToClient =
  /** The whole state, sent on every change and every few seconds. `you` is null on the TV and before joining, and a phone that hasn't joined gets no code, photo or parts. */
  | { type: 'state'; game: GameView; you: YouView | null; /** Only for the screen that runs a one-screen game. */ screen?: ScreenView | null }
  | { type: 'joined'; token: string; playerId: string }
  /** The token is from an older game. Forget it. */
  | { type: 'unknown-token' }
  | { type: 'problem'; problem: Problem; message: string };

// ---------- HTTP, open to the home network ----------
// GET  /api/room/:code               -> RoomInfo, 404 { message } for a wrong code
// GET  /api/people                   -> { people: PersonTile[] }   (named people only)
// GET  /api/people/:id/face          -> image
// POST /api/games NewGame            -> { code, hostToken } or 409 { message } when a game is going on
// GET  /api/suggest?kind=country|state|city&q=&within=  -> { names: string[] }  (world list, never the answer)
// GET  /img/:id                      -> photo, no metadata, id is random per game
// GET  /img/:id/full                 -> the photo as it is in Immich, metadata included, or the game's copy when Immich won't give it. Only once the game is over.
//                                       With ?save it comes as a file to keep

export interface RoomInfo { code: string; phase: Phase; players: { name: string; hat: HatId; connected: boolean }[]; full: boolean }
export interface PersonTile { id: string; name: string; faceUrl: string; photos: number }
/** Server only. */
export interface MatchCount { matching: number; approved: number; /** Approved and never played. */ fresh: number; needed: number; enough: boolean }
/** `hostToken` is from the game before, if this phone set that up. Its host may start over at any time. `playerToken` does the same for a player who took over as host. */
export interface NewGame { target: number; hostToken?: string; playerToken?: string; /** Everyone plays on the screen that sets it up, without phones. */ oneScreen?: boolean; /** A game for one, with this many photos. `target` is ignored. */ solo?: number }

// ---------- HTTP for the setup and library pages ----------
// The first three are open to everyone. The rest need the library password, except on the computer the game runs on.
// GET  /api/library/setup                         -> SetupState
// POST /api/library/password { password }         -> cookie, or 400 { field: 'password', message }, or 409 once there is one
// POST /api/library/sign-in { password }          -> cookie
// GET  /api/library/status                        -> LibraryStatus (401 when not signed in)
// POST /api/library/connect { url, key }          -> LibraryStatus, or 400 { field: 'url'|'key', message, hints }
// POST /api/library/sorting { action: 'start'|'pause' }
// GET  /api/library/photos?group=&offset=&limit=  -> { total, photos: LibraryPhoto[] }
// POST /api/library/photos/:id { decision: 'approved'|'held'|'tossed'|'needs-person' }
// GET  /api/library/photos/:id/picture            -> image

/** How far the setup page has come. */
export interface SetupState {
  /** Somebody has chosen the library password. */
  password: boolean;
  /** The game has its own photos from Immich, instead of the sample ones. */
  connected: boolean;
}
export type PhotoGroup = 'ready' | 'needs-person' | 'held' | 'approved' | 'tossed';
export interface LibraryStatus {
  connection: 'not-connected' | 'connected' | 'offline' | 'bad-key';
  source: 'sample' | 'immich';
  address: string | null; version: string | null; message: string | null;
  sorting: { state: 'idle' | 'running' | 'paused' | 'done'; checked: number; total: number };
  counts: Record<PhotoGroup, number>;
  /** Photos in Immich seen, and how many had both a place and a date. */
  found: { all: number; withPlaceAndDate: number } | null;
  /** `vision` is null on a computer that never had Apple Vision, where CLIP is meant to sort alone. */
  tools: { vision: boolean | null; clip: boolean; judge: string | null };
}
export interface LibraryPhoto { id: string; width: number; height: number; group: PhotoGroup; reason: string | null; clueScore: number; place: string; date: string; people: string[] }
