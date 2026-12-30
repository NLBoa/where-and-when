/**
 * One game: players, turns, points and timers. It knows nothing about sockets, codes, tokens or the photo check.
 * The live server feeds it players and approved photos, and sends `view()` whenever `onChange` fires.
 */
import { randomUUID } from 'node:crypto';
import { HAT_IDS, PERFECT_PHOTO, RULES } from '../../shared/rules.ts';
import type {
  GameView,
  GuessInput,
  GuessResult,
  HatId,
  Memory,
  PartKey,
  Phase,
  PhotoView,
  PlayerView,
  Problem,
  YouView,
} from '../../shared/types.ts';
import { isHome, type Judge, type PlaceVerdict, type PlayPhoto } from '../contracts.ts';
import { answerTitle, cleanGuess, fillSolved, formatGuess, newBoard, rightValue, scoreGuess, solved } from './score.ts';
import { withHints } from './hints.ts';
import { lapOf, nextSlot, turnOrder, turnsUntilUp } from './turns.ts';
import { PART_KEYS, type Board, type PlaceCall } from './types.ts';
import { winnerView, type Feat } from './winner.ts';

export interface GameOptions {
  judge: Judge;
  target: number;
  /** One player and this many photos. The score doesn't end the game. */
  solo?: number;
  /** Something players can see has changed. */
  onChange(): void;
  /** This photo (library id) is now on the TV. The live server marks it played. */
  onShown?(libraryId: string): void;
}
/** The live server adds the rest: codes, addresses, the lobby and each player's photo check. */
export type EngineView = Omit<GameView, 'code' | 'joinUrl' | 'hostUrl' | 'oneScreen' | 'solo' | 'sample' | 'lobby'>;
/** Why something didn't happen, in words for the player who asked. */
export interface Refusal {
  problem: Problem;
  message: string;
}
export const no = (problem: Problem, message: string): Refusal => ({ problem, message });
export type Joined = { ok: true; playerId: string; rejoined: boolean } | ({ ok: false } & Refusal);

/** Someone Immich knows. */
export interface Person {
  id: string;
  name: string;
}
interface Player {
  id: string;
  name: string;
  hat: HatId;
  score: number;
  connected: boolean;
  isHost: boolean;
  lastGuess: string | null;
  /** What this photo has brought and cost them so far. */
  delta: PlayerView['delta'];
  /** Who they are in the photos, or null for someone who isn't in them. */
  person: Person | null;
}
/** The player who is up. */
interface Turn {
  playerId: string;
  status: 'typing' | 'judging' | 'result';
  endsAt: number;
  seconds: number;
  /** What the others see of the guess so far. */
  typing: string | null;
  /** The same as the player's own boxes hold it, for when time runs out. */
  boxes: GuessInput;
  /** They named two countries once already, so they get no extra time for it again. */
  askedAgain: boolean;
}
/** One photo, from its reveal to its answer. */
interface Round {
  photo: PlayPhoto;
  /** The random id screens know it by. */
  viewId: string;
  /** The photo is from the home country, so it asks for the state. */
  home: boolean;
  board: Board;
  /** Player ids in the order they guess. */
  order: string[];
  /** Ids of the players who are in the photo. */
  inPhoto: string[];
  /** How many turns have gone by, see turns.ts. */
  slot: number;
  result: GuessResult | null;
  solvedInLap: number | null;
}

const LABELS = { place: 'COUNTRY', city: 'CITY', year: 'YEAR', month: 'MONTH' } as const;
const EMPTY: GuessInput = { place: '', city: '', year: null, month: null };
const sameName = (a: string, b: string) => a.toLocaleLowerCase('en') === b.toLocaleLowerCase('en');
/** Without accents, capitals or punctuation. Only for when the judge doesn't answer. */
const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const photoView = (viewId: string, { width, height }: PlayPhoto): PhotoView => ({
  id: viewId,
  url: `/img/${viewId}`,
  width,
  height,
});

export class Game {
  phase: Phase = 'lobby';
  private readonly opts: GameOptions;
  private players: Player[] = [];
  private photos: PlayPhoto[] = [];
  private photoIndex = -1;
  private round: Round | null = null;
  private turn: Turn | null = null;
  /** Who starts on this photo. */
  private firstId: string | null = null;
  /** The number of the last photo each player started. */
  private started = new Map<string, number>();
  private photosShown = 0;
  private phaseEndsAt = 0;
  /** Someone has enough points, so this photo is the last. */
  private targetReached = false;
  private resultId = 0;
  /** Everything the winner screen picks its highlights from. */
  private steals: Feat[] = [];
  private guesses: Feat[] = [];
  /** Random picture ids already shown this game, so a page can't ask for a photo that is still to come. */
  private shown = new Map<string, string>();
  /** The photo that is up was tossed, so it goes when its answer does. */
  private removeLater: string | null = null;
  /** True while the game holds still because everyone dropped off. */
  private waiting = false;
  /** Ends the phase, turn or result that is on now. */
  private timer: NodeJS.Timeout | undefined;
  /** Runs while the player who is up is gone. */
  private dropTimer: NodeJS.Timeout | undefined;
  /** Runs while the host is gone. */
  private hostTimer: NodeJS.Timeout | undefined;
  /** Whoever set up the game. They are host again whenever they come back. */
  private ownerId: string | null = null;
  /** The host is away for good and nobody was here to take over, so the next one in does. */
  private hostWanted = false;
  private closed = false;

  constructor(opts: GameOptions) {
    this.opts = opts;
  }

  // ---------- Players ----------

  /**
   * A new player, or a dropped one coming back under the same name, who stays the person they picked before. The caller
   * has checked the room code, the host token and the person. `share`: they know someone else picked the same person.
   */
  join(rawName: string, hat: HatId, isHost = false, person: Person | null = null, share = false): Joined {
    const name = String(rawName ?? '')
      .replace(/[\p{C}\s]+/gu, ' ')
      .trim();
    if (!name || name.length > 10)
      return { ok: false, ...no('bad-name', name ? 'Use a name of 10 letters or fewer.' : 'Type your name first.') };
    const old = this.players.find((p) => sameName(p.name, name));
    if (old) {
      if (old.connected)
        return { ok: false, ...no('name-taken', `${old.name} is already playing. Pick another name.`) };
      if (isHost) this.ownerId = old.id;
      this.setConnected(old.id, true);
      return { ok: true, playerId: old.id, rejoined: true };
    }
    if (this.players.length >= RULES.maxPlayers)
      return { ok: false, ...no('game-full', `The game is full. ${RULES.maxPlayers} players is the most.`) };
    if (!HAT_IDS.includes(hat) || this.players.some((p) => p.hat === hat))
      return { ok: false, ...no('hat-taken', 'That hat is taken. Pick another color.') };
    const taken = share ? null : this.personTaken(person);
    if (taken) return { ok: false, ...taken };
    const player: Player = {
      id: randomUUID(),
      name,
      hat,
      person,
      score: 0,
      connected: true,
      isHost: false,
      lastGuess: null,
      delta: { gained: 0, lost: 0, stole: 0 },
    };
    this.players.push(player);
    if (isHost) this.ownerId = player.id;
    if (isHost || this.hostWanted) this.makeHost(player);
    // Someone who joins in the middle of a photo plays from the next one.
    this.resume();
    this.changed();
    return { ok: true, playerId: player.id, rejoined: false };
  }

  /** Who this player is in the photos. Counts from the next photo. */
  setPerson(id: string, person: Person | null, share = false): Refusal | null {
    const p = this.find(id);
    if (!p) return null;
    const taken = share ? null : this.personTaken(person, id);
    if (taken) return taken;
    p.person = person;
    this.changed();
    return null;
  }

  /** A player's connection dropped or came back. The turn and the host's buttons wait a moment before they pass on. */
  setConnected(id: string, connected: boolean) {
    const p = this.find(id);
    if (!p || p.connected === connected) return;
    p.connected = connected;
    if (this.turn?.playerId === id && this.turn.status === 'typing') {
      clearTimeout(this.dropTimer);
      if (!connected) this.dropTimer = setTimeout(() => this.gone(), RULES.dropGraceMs);
    }
    if (connected && (p.isHost || id === this.ownerId || this.hostWanted)) this.makeHost(p);
    else if (p.isHost) this.hostTimer = setTimeout(() => this.passHost(), RULES.hostGraceMs);
    if (connected) this.resume();
    this.changed();
  }

  /** For players who share one screen: they come and go together, so nobody's turn is skipped and the host stays. */
  setAllConnected(connected: boolean) {
    const some = this.players.filter((p) => p.connected !== connected);
    if (!some.length) return;
    for (const p of some) p.connected = connected;
    if (this.turn?.status === 'typing') {
      clearTimeout(this.dropTimer);
      if (!connected) this.dropTimer = setTimeout(() => this.holdTurn(), RULES.dropGraceMs);
    }
    if (connected) this.resume();
    this.changed();
  }

  /**
   * On purpose, unlike a drop. In the lobby the seat is freed. During a game it stays, so the score can be picked up
   * again.
   */
  leave(id: string) {
    const p = this.find(id);
    if (!p) return;
    if (this.phase === 'lobby') {
      this.players = this.players.filter((x) => x !== p);
      if (this.ownerId === id) this.ownerId = null;
      if (p.isHost) this.passHost();
      return this.changed();
    }
    const wasUp = this.turn?.playerId === id && this.turn.status === 'typing';
    this.setConnected(id, false);
    if (p.isHost) this.passHost();
    if (wasUp) this.advance();
  }

  // ---------- The host ----------

  /**
   * `photos` are approved and in playing order. Extra ones beyond the game's length stand in for photos the host
   * removes.
   */
  start(photos: PlayPhoto[]): Refusal | null {
    if (this.phase !== 'lobby') return no('not-allowed', 'The game has already started.');
    if (this.players.filter((p) => p.connected).length < (this.opts.solo ? 1 : RULES.minPlayers))
      return no('not-allowed', `You need at least ${RULES.minPlayers} players.`);
    if (!photos.length) return no('too-few-photos', 'There are no approved photos to play yet.');
    this.photos = [...photos];
    this.photoIndex = -1;
    this.firstId = null;
    this.started.clear();
    this.photosShown = 0;
    this.targetReached = false;
    this.steals = [];
    this.guesses = [];
    this.shown.clear();
    for (const p of this.players) p.score = 0;
    this.nextPhoto();
    return null;
  }

  /**
   * From the answer to the next photo now. Nobody can skip a question: it ends when it is solved or its two laps are
   * over.
   */
  next(): Refusal | null {
    if (this.phase !== 'answer') return no('not-allowed', 'A question can’t be skipped.');
    this.afterAnswer();
    return null;
  }

  /**
   * On the answer only, or it would skip the question. Takes the photo off every screen and returns its library id, for
   * the caller to toss.
   */
  neverAgain(): string | null {
    if (!this.round || this.phase !== 'answer') return null;
    const { viewId, photo } = this.round;
    this.shown.delete(viewId);
    // Another photo takes its place, and the score is out of a fixed number of photos.
    if (this.opts.solo) for (const p of this.players) p.score -= p.delta.gained;
    this.photos.splice(this.photoIndex, 1);
    this.photoIndex--;
    this.afterAnswer();
    return photo.id;
  }

  /**
   * Someone tossed this photo elsewhere, so it isn't shown in this game any more, nor in Memory Lane. If it is up right
   * now, its question is finished first.
   */
  remove(libraryId: string) {
    this.photos = this.photos.filter((p, i) => i <= this.photoIndex || p.id !== libraryId);
    for (const [viewId, id] of this.shown) {
      if (id !== libraryId) continue;
      if (viewId === this.round?.viewId) this.removeLater = viewId;
      else this.shown.delete(viewId);
    }
    this.changed();
  }

  /** Same players, scores back to 0, in the lobby. */
  playAgain(): Refusal | null {
    if (this.phase !== 'winner') return no('not-allowed', 'This game is still going.');
    this.restart();
    return null;
  }

  /** The same, at any moment of a game. */
  restart() {
    this.phase = 'lobby';
    this.waiting = false;
    this.photos = [];
    this.photoIndex = -1;
    this.shown.clear();
    for (const p of this.players) p.score = 0;
    this.clearPhoto();
    this.changed();
  }

  /** Back to a lobby with nobody in it. The first one in is host. */
  reopen() {
    this.players = [];
    this.ownerId = null;
    this.hostWanted = true;
    this.restart();
  }

  // ---------- The player who is up ----------

  /** Called for every change in the boxes, so the others can watch, and so nothing is lost when time runs out. */
  typing(id: string, raw: GuessInput) {
    const { turn, round } = this;
    if (!turn || !round || turn.playerId !== id || turn.status !== 'typing') return;
    turn.boxes = cleanGuess(raw);
    const text = formatGuess(fillSolved(turn.boxes, round.board, round.photo.answer, round.home)) || null;
    if (text === turn.typing) return;
    turn.typing = text;
    this.changed();
  }

  /** Resolves once the guess is judged. A refusal means the player keeps the turn. */
  async guess(id: string, raw: GuessInput): Promise<Refusal | null> {
    const { turn, round } = this;
    if (!turn || !round || turn.playerId !== id || turn.status !== 'typing')
      return no('not-your-turn', 'It isn’t your turn right now.');
    const typed = cleanGuess(raw);
    if (!this.adds(typed, round)) return no('empty-guess', 'Fill in at least one box.');
    turn.boxes = typed;
    return this.judgeGuess(turn, round, typed, false);
  }

  /** `last`: the turn is over, so there is no asking again. */
  private async judgeGuess(turn: Turn, round: Round, typed: GuessInput, last: boolean): Promise<Refusal | null> {
    const {
      board,
      home,
      photo: { answer },
    } = round;
    const id = turn.playerId;
    const guess = fillSolved(typed, board, answer, home);
    const sentAt = Date.now();
    clearTimeout(this.timer);
    clearTimeout(this.dropTimer);
    turn.status = 'judging';
    turn.typing = null;
    this.changed();

    let verdict = await this.callPlaces(guess, round);
    if (verdict.kind === 'pick-one-country' && last) verdict = await this.callCityOnly(guess, round);
    // The host may have restarted the game in the meantime.
    if (this.turn !== turn || this.closed) return null;

    if (verdict.kind === 'pick-one-country') {
      // Judging doesn't eat into the clock. The first time, there are always a few seconds left to fix it.
      const left = Math.max(turn.endsAt - sentAt, turn.askedAgain ? 0 : 5000);
      turn.askedAgain = true;
      turn.status = 'typing';
      turn.typing = formatGuess(guess);
      turn.endsAt = Date.now() + left;
      this.later(left + RULES.turnGraceMs, () => this.timeUp());
      if (!this.find(id)?.connected) this.dropTimer = setTimeout(() => this.gone(), RULES.dropGraceMs);
      this.changed();
      return no('pick-one-country', verdict.message);
    }

    const player = this.find(id)!;
    const { board: after, ...scored } = scoreGuess(
      board,
      id,
      guess,
      verdict,
      answer,
      home,
      (x) => this.find(x)?.name ?? 'Someone',
    );
    round.board = after;
    player.lastGuess = formatGuess(guess);
    this.pay(player, scored);
    if (!this.opts.solo && player.score >= this.opts.target) this.targetReached = true;
    if (solved(after)) round.solvedInLap = lapOf(round.slot, round.order.length);
    this.showResult({ id: ++this.resultId, playerId: id, ...scored });
    return null;
  }

  /** Moves the points of one guess, and remembers it for the highlights at the end. */
  private pay(player: Player, { gained, steals }: Pick<GuessResult, 'gained' | 'steals'>) {
    player.score += gained;
    player.delta.gained += gained;
    for (const s of steals) {
      const from = this.find(s.from);
      if (from) {
        from.score -= s.points;
        from.delta.lost += s.points;
      }
      player.delta.stole += s.points;
    }
    // Two parts taken from one player in one guess are one steal, as the TV said at the time.
    for (const from of new Set(steals.map((s) => s.from))) {
      this.steals.push({
        playerId: player.id,
        points: steals.reduce((n, s) => n + (s.from === from ? s.points : 0), 0),
        from,
      });
    }
    if (gained) this.guesses.push({ playerId: player.id, points: gained });
  }

  // ---------- What screens see ----------

  /** Everything players may see right now. It holds nothing of the answer before a box is solved. */
  view(): EngineView {
    const { round, turn, phase } = this;
    const over = phase === 'answer';
    const onScreen = phase === 'reveal' || phase === 'guessing' || over;
    return {
      phase,
      serverNow: Date.now(),
      target: this.opts.solo ? this.photoLimit() * PERFECT_PHOTO : this.opts.target,
      maxPhotos: this.photoLimit(),
      photoNumber: this.photoIndex + 1,
      lap: round ? lapOf(round.slot, round.order.length) : 1,
      laps: RULES.laps,
      order: round?.order ?? this.players.map((p) => p.id),
      players: this.players.map(({ person: _, ...p }) => ({
        ...p,
        delta: { ...p.delta },
        check: null,
        typing: turn?.playerId === p.id ? turn.typing : null,
      })),
      inPhoto: round && onScreen ? round.inPhoto : [],
      photo: round && onScreen ? photoView(round.viewId, round.photo) : null,
      firstPlayerId: onScreen ? this.firstId : null,
      revealEndsAt: phase === 'reveal' ? this.phaseEndsAt : null,
      turn: turn && {
        playerId: turn.playerId,
        status: turn.status,
        endsAt: turn.endsAt,
        seconds: turn.seconds,
        boxes: turn.boxes,
      },
      result: round?.result ?? null,
      parts: round && onScreen ? PART_KEYS.map((key) => this.partView(key, round, over)) : [],
      answer:
        over && round
          ? {
              title: answerTitle(round.photo.answer, round.home),
              solvedInLap: round.solvedInLap,
              endsAt: this.phaseEndsAt,
              seconds: RULES.answerSeconds,
            }
          : null,
      winner:
        phase === 'winner'
          ? { ...winnerView(this.players, this.steals, this.guesses), memories: this.memories() }
          : null,
    };
  }

  /** The live server adds `checkPhoto` and `playersDone`. */
  you(id: string): Pick<YouView, 'id' | 'isHost' | 'turnsUntilUp' | 'person'> | null {
    const p = this.find(id);
    if (!p) return null;
    const { round, turn } = this;
    const playing = round && (this.phase === 'reveal' || this.phase === 'guessing') && !solved(round.board);
    const live = !!turn && turn.status !== 'result';
    return {
      id,
      isHost: p.isHost,
      person: p.person,
      turnsUntilUp: playing ? turnsUntilUp(round.order, round.slot, RULES.laps, this.isConnected, id, live) : null,
    };
  }

  /** The library id behind /img/:id. Null for a photo that hasn't been shown yet or was taken away. */
  libraryId(viewId: string): string | null {
    return this.shown.get(viewId) ?? null;
  }

  /** Stops every timer. The game can't be used afterwards. */
  close() {
    this.closed = true;
    clearTimeout(this.timer);
    clearTimeout(this.dropTimer);
    clearTimeout(this.hostTimer);
  }

  // ---------- Inside ----------

  private find(id: string) {
    return this.players.find((p) => p.id === id);
  }
  private personTaken(person: Person | null, by?: string): Refusal | null {
    const other = person && this.players.find((p) => p.id !== by && p.person?.id === person.id);
    return other ? no('person-taken', `${other.name} already picked ${person.name}’s face.`) : null;
  }
  /** Holds answers, so only for when the game is over. A removed photo is in neither list. */
  private memories(): Memory[] {
    return [...this.shown].flatMap(([viewId, id]) => {
      const photo = this.photos.find((p) => p.id === id);
      return photo
        ? [
            {
              photo: photoView(viewId, photo),
              title: answerTitle(photo.answer, isHome(photo.answer, RULES.homeCountry)),
            },
          ]
        : [];
    });
  }
  private isConnected = (id: string) => !!this.find(id)?.connected;
  private changed() {
    if (!this.closed) this.opts.onChange();
  }
  private makeHost(p: Player) {
    clearTimeout(this.hostTimer);
    this.hostWanted = false;
    for (const x of this.players) x.isHost = x === p;
  }
  /** To whoever joined first of those still here. */
  private passHost() {
    clearTimeout(this.hostTimer);
    const next = this.players.find((p) => p.connected);
    if (!next) {
      this.hostWanted = true;
      return;
    }
    this.makeHost(next);
    this.changed();
  }
  private photoLimit() {
    const most = this.opts.solo ?? RULES.maxPhotos;
    return this.photos.length ? Math.min(most, this.photos.length) : most;
  }
  /** There is only one next thing at a time, so this replaces whatever was planned. */
  private later(ms: number, then: () => void) {
    clearTimeout(this.timer);
    if (!this.closed) this.timer = setTimeout(then, ms);
  }

  /** One box as players see it. */
  private partView(key: PartKey, round: Round, over: boolean): GameView['parts'][number] {
    const { state, value, by, hint } = round.board[key];
    const worth = RULES.points[key];
    return {
      key,
      label: key === 'place' && round.home ? 'STATE' : LABELS[key],
      state,
      by,
      value: over ? rightValue(key, round.photo.answer, round.home) : value,
      worth: worth.exact,
      stealable: state === 'close' && !over && !this.opts.solo ? worth.close : 0,
      hint: over ? null : hint,
    };
  }

  /** Takes the photo, the turn and what everyone did with it off the table. */
  private clearPhoto() {
    clearTimeout(this.timer);
    clearTimeout(this.dropTimer);
    if (this.removeLater) this.shown.delete(this.removeLater);
    this.removeLater = null;
    this.round = null;
    this.turn = null;
    for (const p of this.players) {
      p.lastGuess = null;
      p.delta = { gained: 0, lost: 0, stole: 0 };
    }
  }

  /** Shows the next photo, and settles who starts on it. */
  private nextPhoto() {
    this.clearPhoto();
    const photo = this.photos[++this.photoIndex]!;
    const inPhoto = this.players.filter((p) => p.person && photo.people.includes(p.person.id)).map((p) => p.id);
    const order = turnOrder(
      this.players.map(({ id, connected }) => ({ id, connected, inPhoto: inPhoto.includes(id) })),
      this.started,
    );
    // Someone who isn't in the photo may have dropped off, and keeps the place ahead of those who are.
    this.firstId = order.find(this.isConnected) ?? order[0] ?? null;
    if (this.firstId) this.started.set(this.firstId, ++this.photosShown);
    this.round = {
      photo,
      viewId: randomUUID(),
      home: isHome(photo.answer, RULES.homeCountry),
      board: newBoard(),
      order,
      inPhoto,
      slot: -1,
      result: null,
      solvedInLap: null,
    };
    this.shown.set(this.round.viewId, photo.id);
    this.phase = 'reveal';
    this.phaseEndsAt = Date.now() + RULES.revealSeconds * 1000;
    this.later(RULES.revealSeconds * 1000, () => {
      this.phase = 'guessing';
      // Nobody is up while the photo shrinks into the frame.
      this.later(RULES.shrinkMs, () => this.advance());
      this.changed();
    });
    this.opts.onShown?.(photo.id);
    this.changed();
  }

  /** On to the next connected player, or to the answer when all turns are used. Waits while everyone is gone. */
  private advance() {
    const { round } = this;
    if (!round || this.phase !== 'guessing') return;
    clearTimeout(this.timer);
    clearTimeout(this.dropTimer);
    this.turn = null;
    if (solved(round.board)) return this.showAnswer();
    if (!this.players.some((p) => p.connected)) {
      this.waiting = true;
      return this.changed();
    }
    const slot = nextSlot(round.order, round.slot, RULES.laps, this.isConnected);
    if (slot === null && this.onlyNewcomers(round)) {
      this.waiting = true;
      this.later(RULES.turnSeconds * 1000, () => {
        // With nobody here at all, the game holds still until someone is.
        if (this.players.some((p) => p.connected)) this.showAnswer();
      });
      return this.changed();
    }
    if (slot === null) return this.showAnswer();
    round.slot = slot;
    if (lapOf(slot, round.order.length) >= RULES.hintLap)
      round.board = withHints(round.board, round.photo.answer, round.home);
    const ms = RULES.turnSeconds * 1000;
    this.turn = {
      playerId: round.order[slot % round.order.length]!,
      status: 'typing',
      endsAt: Date.now() + ms,
      seconds: RULES.turnSeconds,
      typing: null,
      boxes: EMPTY,
      askedAgain: false,
    };
    this.later(ms + RULES.turnGraceMs, () => this.timeUp());
    this.changed();
  }

  /**
   * Everyone who plays this photo dropped off with turns left, and whoever is here joined during it. Those who are gone
   * get as long as a turn to come back, before the newcomers go on without them.
   */
  private onlyNewcomers({ order, slot }: Round) {
    return !order.some(this.isConnected) && nextSlot(order, slot, RULES.laps, () => true) !== null;
  }

  /** Somebody is back, so a game that held still goes on. */
  private resume() {
    if (!this.waiting) return;
    this.waiting = false;
    this.advance();
  }

  /** The shared screen is gone, and everybody with it. Whoever is up gets this turn again when it is back. */
  private holdTurn() {
    if (!this.round || this.turn?.status !== 'typing') return;
    clearTimeout(this.timer);
    this.turn = null;
    this.round.slot--;
    this.waiting = true;
    this.changed();
  }

  /** Whether this guess has something in a box that isn't solved yet. */
  private adds(typed: GuessInput, { board }: Round) {
    return PART_KEYS.some((k) => board[k].state !== 'solved' && typed[k]);
  }

  /** The player who is up dropped off and didn't come back. What they had typed still counts. */
  private gone() {
    const { turn, round } = this;
    if (turn?.status === 'typing' && round && this.adds(turn.boxes, round)) this.timeUp();
    else this.advance();
  }

  /** Whatever is in the boxes is the guess, sent or not. Empty boxes are a pass. */
  private timeUp() {
    const { turn, round } = this;
    if (!turn || !round || turn.status !== 'typing') return;
    if (this.adds(turn.boxes, round)) return void this.judgeGuess(turn, round, turn.boxes, true);
    const player = this.find(turn.playerId)!;
    player.lastGuess = 'ran out of time';
    this.showResult({
      id: ++this.resultId,
      playerId: player.id,
      kind: 'timeout',
      text: `${player.name} ran out of time`,
      gained: 0,
      steals: [],
      parts: [],
      bonus: 0,
    });
  }

  /** Everyone sees how the guess went, and then the next player is up. */
  private showResult(result: GuessResult) {
    clearTimeout(this.dropTimer);
    this.round!.result = result;
    const ms = result.kind === 'steal' ? RULES.stealResultMs : RULES.resultMs;
    Object.assign(this.turn!, { status: 'result', typing: null, endsAt: Date.now() + ms, seconds: ms / 1000 });
    this.later(ms, () => this.advance());
    this.changed();
  }

  private showAnswer() {
    clearTimeout(this.dropTimer);
    this.turn = null;
    this.waiting = false;
    this.phase = 'answer';
    this.phaseEndsAt = Date.now() + RULES.answerSeconds * 1000;
    this.later(RULES.answerSeconds * 1000, () => this.afterAnswer());
    this.changed();
  }

  /** The next photo, or the winner when that was the last one. */
  private afterAnswer() {
    this.waiting = false;
    if (!this.targetReached && this.photoIndex + 1 < this.photoLimit() && this.photos.length) return this.nextPhoto();
    this.clearPhoto();
    this.phase = 'winner';
    this.changed();
  }

  /** Two countries when time is up: that box is wrong, and the city still counts by itself. */
  private async callCityOnly(guess: GuessInput, round: Round): Promise<PlaceVerdict> {
    const verdict = await this.callPlaces({ ...guess, place: '' }, round);
    return verdict.kind === 'judged'
      ? { ...verdict, place: 'wrong' }
      : { kind: 'judged', by: 'plain', place: 'wrong', city: null };
  }

  /** The judge should always answer in time. If it doesn't, or breaks, exact names still count. */
  private async callPlaces(guess: GuessInput, round: Round): Promise<PlaceVerdict> {
    const {
      board,
      home,
      photo: { answer },
    } = round;
    const placeSolved = board.place.state === 'solved';
    const city = board.city.state === 'solved' ? '' : guess.city;
    const judged = (c: PlaceCall): PlaceVerdict => ({ kind: 'judged', by: 'plain', ...c });
    if (!city && (placeSolved || !guess.place)) return judged({ place: placeSolved ? 'exact' : null, city: null });

    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<null>((done) => {
      timer = setTimeout(done, RULES.judgeTimeoutMs + 500, null);
    });
    const asked = Promise.resolve()
      .then(() => this.opts.judge.judge({ place: guess.place, city }, answer, home))
      .catch(() => null);
    const verdict = await Promise.race([asked, late]);
    clearTimeout(timer);

    if (verdict?.kind === 'pick-one-country' && !placeSolved) return verdict;
    if (verdict?.kind === 'judged') return placeSolved ? { ...verdict, place: 'exact' } : verdict;
    const right = (key: 'place' | 'city', text: string) => plain(text) === plain(rightValue(key, answer, home));
    return judged({
      place: placeSolved || right('place', guess.place) ? 'exact' : guess.place ? 'wrong' : null,
      city: city ? (right('city', city) ? 'exact' : 'wrong') : null,
    });
  }
}
