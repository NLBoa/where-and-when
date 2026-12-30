/** One game night: the game engine plus the room code, tokens and photo check. It knows nothing about sockets. */
import { randomBytes } from 'node:crypto';
import { RULES } from '../../shared/rules.ts';
import type { GameView, HatId, NewGame, PhotoFilter, ScreenView, ToServer, YouView } from '../../shared/types.ts';
import type { FullPhoto, Judge, Library } from '../contracts.ts';
import { Game, no, type Joined, type Refusal } from '../game/game.ts';
import { PhotoCheck } from './photo-check.ts';

/** Room codes are words that are easy to read out loud and to type. */
const CODES = [
  ...['SNOW', 'COLD', 'BEAR', 'CUBS', 'FISH', 'SEAL', 'FLOE', 'PINE', 'MOSS', 'LAKE'],
  ...['HILL', 'WIND', 'STAR', 'MOON', 'GLOW', 'FIRE', 'MILK', 'SOUP', 'BOOT', 'COAT'],
  ...['HATS', 'SLED', 'SKIS', 'TENT', 'CAMP', 'WOOL', 'WARM', 'NEST', 'CAVE', 'DUSK'],
];
/** Extra photos, in place of ones that won't load or that the host removes. */
const SPARES = 10;
/** How long a picture may take before the game goes on without it. */
const PICTURE_MS = 8000;
/** A full-size photo is much bigger. After this, the game's own copy is given instead. */
const FULL_MS = 25_000;

export const newToken = () => randomBytes(24).toString('base64url');
/** A random code, but never `not`, the one from the game before. */
export const newCode = (not?: string) => {
  const left = CODES.filter((c) => c !== not);
  return left[Math.floor(Math.random() * left.length)]!;
};
/** Another Immich was connected since this phone picked a face. */
const UNKNOWN_PERSON = no('unknown-person', 'That face isn’t in the photos any more. Pick again.');
/** The same work, but it fails when it takes longer than `ms`. */
const soon = <T>(work: Promise<T>, ms: number) =>
  new Promise<T>((done, failed) => {
    const timer = setTimeout(() => failed(new Error('Took too long.')), ms);
    work.then(done, failed).finally(() => clearTimeout(timer));
  });

/** Whose photos to check in a one-screen game: one pile for everybody. */
const PILE = 'everyone';

export interface RoomSetup {
  library: Library;
  judge: Judge;
  target: NewGame['target'];
  code: string;
  /** Everyone plays on the screen that set it up. */
  oneScreen?: boolean;
  /** A game for one, with this many photos. */
  solo?: number;
  onChange(): void;
}

type ActMessage = Extract<ToServer, { type: 'check' | 'typing' | 'guess' | 'host' | 'person' }>;
type HostMessage = Extract<ToServer, { type: 'host' }>;
type Lobby = NonNullable<GameView['lobby']>;

export class Room {
  readonly code: string;
  /** Proves that a page set up this game. */
  readonly hostToken = newToken();
  readonly game: Game;
  readonly oneScreen: boolean;
  readonly solo: number | undefined;
  private readonly library: Library;
  /** Whose photos are played: everyone who joined and is in them. */
  private filter: PhotoFilter = { people: [] };
  private readonly onChange: () => void;
  /** Whose seat each token opens: token to player id. */
  private readonly tokens = new Map<string, string>();
  private check: PhotoCheck;
  /** When this lobby opened. Photos approved before it are played first. */
  private since = Date.now();
  /** True while the pictures of a new game are loading. */
  private starting = false;
  /** Photos that someone took out of the game while it was starting. */
  private readonly notAnyMore = new Set<string>();
  private closed = false;
  /** Since when nobody has been connected, or null while someone is. */
  private emptySince: number | null = Date.now();

  constructor({ library, judge, target, code, oneScreen = false, solo, onChange }: RoomSetup) {
    this.solo = solo;
    this.oneScreen = oneScreen;
    this.library = library;
    this.onChange = onChange;
    this.code = code;
    this.check = new PhotoCheck(library, this.filter);
    this.game = new Game({
      judge,
      target,
      solo,
      onChange: () => this.changed(),
      onShown: (id) => library.markPlayed(id),
    });
  }

  // ---------- Coming and going ----------

  /**
   * Someone joins from their own device, or takes back the seat they dropped from. The token opens that seat from now
   * on.
   */
  join(
    code: string,
    name: string,
    hat: HatId,
    hostToken?: string,
    personId: string | null = null,
    samePerson = false,
  ): (Joined & { ok: true; token: string }) | ({ ok: false } & Refusal) {
    if (this.oneScreen)
      return { ok: false, ...no('not-allowed', 'This game is played on one screen, without phones.') };
    if (this.solo && hostToken !== this.hostToken)
      return { ok: false, ...no('not-allowed', 'Someone is playing this one on their own.') };
    if (code.trim().toUpperCase() !== this.code)
      return { ok: false, ...no('wrong-code', 'That isn’t this game’s code.') };
    const person = personId ? this.library.person(personId) : null;
    if (personId && !person) return { ok: false, ...UNKNOWN_PERSON };
    const joined = this.game.join(name, hat, hostToken === this.hostToken, person, samePerson);
    if (!joined.ok) return joined;
    // Whoever takes a seat back is the only one in it.
    for (const [token, id] of this.tokens) if (id === joined.playerId) this.tokens.delete(token);
    const token = newToken();
    this.tokens.set(token, joined.playerId);
    this.arrived(joined.playerId);
    this.startSolo();
    return { ...joined, token };
  }

  /** The player this token belongs to, now connected again. */
  welcomeBack(token: string): string | null {
    const id = this.tokens.get(token);
    if (!id) return null;
    this.game.setConnected(id, true);
    this.arrived(id);
    return id;
  }

  /** Whether this token is from the player who has the host's buttons now. */
  isHost(token: string): boolean {
    const id = this.tokens.get(token);
    return !!id && !!this.game.you(id)?.isHost;
  }

  dropped(id: string) {
    this.game.setConnected(id, false);
    this.topUp();
  }

  leave(id: string) {
    for (const [token, owner] of this.tokens) if (owner === id) this.tokens.delete(token);
    if (this.game.phase === 'lobby' && !this.oneScreen) this.check.leave(id);
    this.game.leave(id);
    this.follow();
    this.topUp();
  }

  // ---------- One screen for everybody ----------

  /** True when this token is from the screen that set up a one-screen game. It runs the game from now on. */
  claim(token: string): boolean {
    if (!this.oneScreen || token !== this.hostToken) return false;
    this.game.setAllConnected(true);
    this.topUp();
    return true;
  }
  /** That screen is gone. The game holds still until it is back. */
  screenGone() {
    this.game.setAllConnected(false);
  }

  /** The same messages as from a phone, but `as` says which player they are for. */
  async fromScreen(m: ToServer): Promise<Refusal | null> {
    if (m.type === 'typing' || m.type === 'guess') return m.as ? this.act(m.as, m) : null;
    if (m.type === 'check') return this.act(PILE, m);
    if (m.type === 'host') return this.host(m);
    if (m.type === 'leave') {
      if (m.as && this.game.phase === 'lobby') this.leave(m.as);
      return null;
    }
    if (m.type !== 'join' || this.game.phase !== 'lobby') return null;
    const person = m.personId ? this.library.person(m.personId) : null;
    if (m.personId && !person) return UNKNOWN_PERSON;
    const joined = this.game.join(m.name, m.hat, !this.game.view().players.length, person, m.samePerson);
    if (!joined.ok) return joined;
    this.arrived(joined.playerId);
    return null;
  }

  /** What only the shared screen gets: the pile of photos to check, and who everybody is. */
  screen(): ScreenView {
    const inLobby = this.game.phase === 'lobby';
    return {
      checkPhoto: inLobby ? this.check.photo(PILE) : null,
      check: inLobby ? this.check.progress(PILE) : null,
      people: Object.fromEntries(this.game.view().players.map((p) => [p.id, this.game.you(p.id)?.person ?? null])),
    };
  }

  /** Who checks this player's photos. */
  private checker(id: string) {
    return this.oneScreen ? PILE : id;
  }

  /** How long nobody has been connected, in ms. */
  emptyFor(): number {
    return this.emptySince === null ? 0 : Date.now() - this.emptySince;
  }
  /** A new game may take this one's place: its host never came in, it is over, or everyone left. */
  replaceable(): boolean {
    const { phase } = this.game;
    return (
      phase === 'winner' ||
      (phase === 'lobby' && !this.game.view().players.some((p) => p.isHost)) ||
      this.emptyFor() > RULES.emptyGameMs
    );
  }

  // ---------- What players do ----------

  /** A refusal is for this player alone. */
  async act(id: string, m: ActMessage): Promise<Refusal | null> {
    switch (m.type) {
      case 'typing':
        this.game.typing(id, m.guess);
        return null;
      case 'guess':
        return this.game.guess(id, m.guess);
      case 'person':
        return this.setPerson(id, m.personId, m.samePerson);
      case 'check':
        return this.checkPhoto(id, m.photoId, m.keep);
      case 'host':
        return this.game.you(id)?.isHost ? this.host(m) : no('not-allowed', 'Only the host can do that.');
    }
  }

  private setPerson(id: string, personId: string | null, samePerson?: boolean): Refusal | null {
    // A game for one plays every kept photo, whoever is in it.
    if (this.solo) return null;
    const person = personId ? this.library.person(personId) : null;
    if (personId && !person) return UNKNOWN_PERSON;
    const refusal = this.game.setPerson(id, person, samePerson);
    if (refusal) return refusal;
    this.follow();
    this.topUp();
    this.changed();
    return null;
  }

  private checkPhoto(id: string, photoId: string, keep: boolean): Refusal | null {
    if (this.game.phase !== 'lobby') return null;
    const decided = this.check.decide(id, photoId, keep);
    this.topUp();
    this.changed();
    // A second tap on a photo that has already gone is no mistake. A yes to one that hasn't loaded is.
    const stillThere = this.check.photo(id)?.id === photoId;
    return !decided && stillThere ? no('not-allowed', 'Wait until you can see the photo.') : null;
  }

  // ---------- The host's buttons ----------

  private async host({ action, on }: HostMessage): Promise<Refusal | null> {
    // A second tap, or one that crossed with the next photo, must not hit what the host hasn't seen yet.
    const isLate = !!on && on.photoId !== this.game.view().photo?.id;
    switch (action) {
      case 'start':
        return this.start();
      case 'other-photos':
        this.addOtherPhotos();
        return null;
      case 'next':
        return isLate ? null : this.game.next();
      case 'never-again':
        return this.neverAgain(isLate ? on.photoId : null);
      case 'restart':
        if (this.game.phase === 'lobby') return null;
        this.game.restart();
        this.playOn();
        return null;
      case 'play-again': {
        const refusal = this.game.playAgain();
        if (!refusal) this.playOn();
        return refusal;
      }
    }
  }

  /** The players have too few photos of their own, so photos without them count too. */
  private addOtherPhotos() {
    if (this.game.phase !== 'lobby' || this.starting || !this.lobby(this.game.view().players).canAddOthers) return;
    this.follow(true);
    this.topUp();
    this.changed();
  }

  /**
   * `earlier`: the photo the host meant, when another one is already up. That one is tossed without touching the game.
   */
  private neverAgain(earlier: string | null): Refusal | null {
    const photo = earlier === null ? this.game.neverAgain() : this.game.libraryId(earlier);
    if (photo) this.library.decide(photo, 'tossed');
    if (photo) this.game.remove(photo);
    return photo || earlier !== null ? null : no('not-allowed', 'You can remove a photo once its answer is up.');
  }

  /** The same players are back in the lobby, each with new photos to check. */
  private playOn() {
    this.follow();
    this.newLobby();
    for (const p of this.game.view().players) if (p.connected) this.deal(p.id);
    this.topUp();
    this.changed();
    this.startSolo();
  }

  /** Everyone left in the middle of a game. The same code opens a lobby for whoever comes next. */
  reopen() {
    if (this.game.phase === 'lobby') return;
    this.tokens.clear();
    this.game.reopen();
    this.filter = { people: [] };
    this.newLobby();
  }

  /** The photos follow the players: called whenever someone joins, leaves or says they are someone else. */
  private follow(others = !!this.filter.others) {
    // A game under way, or one about to start, already has its photos.
    if (this.game.phase !== 'lobby' || this.starting) return;
    const people = [...new Set(this.game.view().players.flatMap((p) => this.game.you(p.id)?.person?.id ?? []))].sort();
    if (people.join() === this.filter.people.join() && others === !!this.filter.others) return;
    this.filter = { people, others };
    this.check.follow(this.filter);
  }

  /**
   * What the library has for this game. Alone, only photos nobody has played count: there are always new ones to check
   * instead, until all are gone.
   */
  private match() {
    const found = this.library.match(this.filter);
    return this.solo ? { ...found, approved: found.fresh, needed: this.solo } : found;
  }
  /**
   * Checking a photo gives it away to someone who plays alone, so they only get the ones that are missing, from
   * `topUp`.
   */
  private deal(id: string) {
    this.check.deal(this.checker(id), this.solo ? 0 : undefined);
  }
  /** Nobody to wait for: with enough kept photos there is no lobby. If it fails, the lobby has a button. */
  private startSolo() {
    if (this.solo && this.game.phase === 'lobby' && this.lobby(this.game.view().players).canStart)
      void this.start().catch(() => {});
  }

  private newLobby() {
    this.since = Date.now();
    this.check = new PhotoCheck(this.library, this.filter);
  }

  /** Picks the photos and loads every picture, and then starts the game. */
  private async start(): Promise<Refusal | null> {
    if (this.game.phase !== 'lobby' || this.starting) return null;
    const lobby = this.lobby(this.game.view().players);
    if (!lobby.canStart) {
      const problem = lobby.approved < lobby.needed ? 'too-few-photos' : 'not-allowed';
      return no(problem, lobby.note ?? 'The game can’t start yet.');
    }
    this.starting = true;
    this.notAnyMore.clear();
    this.changed();
    try {
      // Every picture is here before the first one is shown, so the game goes on if Immich goes away.
      const picked = this.library.pick(this.filter, (this.solo ?? RULES.maxPhotos) + SPARES, this.since);
      const loads = await Promise.allSettled(picked.map((p) => soon(this.library.picture(p.id), PICTURE_MS)));
      if (this.closed) return null;
      const photos = picked.filter((p, i) => loads[i]!.status === 'fulfilled' && !this.notAnyMore.has(p.id));
      return photos.length
        ? this.game.start(photos)
        : no('too-few-photos', 'The photos won’t load right now. Try again in a moment.');
    } finally {
      this.starting = false;
      // Someone may have joined meanwhile, and the start may have failed.
      this.follow();
      this.changed();
    }
  }

  // ---------- Pictures ----------

  /** Null for an id that isn't on anyone's screen. */
  async picture(viewId: string): Promise<Buffer | null> {
    const shown = this.game.libraryId(viewId);
    if (shown) return this.library.picture(shown);
    const checking = this.game.phase === 'lobby' ? this.check.libraryId(viewId) : null;
    if (!checking) return null;
    try {
      const picture = await soon(this.library.picture(checking), PICTURE_MS);
      this.check.loaded(viewId);
      return picture;
    } catch {
      this.forget(checking);
      return null;
    }
  }

  /** To keep, from Memory Lane. The file says where and when it was taken, so there is none until the game is over. */
  async fullPhoto(viewId: string): Promise<(FullPhoto & { title: string }) | null> {
    const memory = this.game.view().winner?.memories.find((m) => m.photo.id === viewId);
    const id = this.game.libraryId(viewId);
    if (!memory || !id) return null;
    const full = await soon(this.library.original(id), FULL_MS).catch(() => null);
    return {
      ...(full ?? { data: await this.library.picture(id), type: 'image/jpeg', ending: 'jpg' }),
      title: memory.title,
    };
  }

  /** Someone decided on the library page. A photo that isn't good any more also leaves the game that is going on. */
  decided(libraryId: string, decision: Parameters<Library['decide']>[1]) {
    if (decision !== 'approved') {
      this.notAnyMore.add(libraryId);
      this.game.remove(libraryId);
    }
    this.forget(libraryId);
  }

  /** Nobody has to check this photo any more: someone decided about it elsewhere, or it is gone. */
  forget(libraryId: string) {
    this.check.remove(libraryId);
    this.topUp();
    this.changed();
  }

  // ---------- What screens see ----------

  /** The game for a screen that has it open at `address`. */
  view(address: string, sample: boolean): GameView {
    const view = this.game.view();
    const inLobby = view.phase === 'lobby';
    const players = inLobby
      ? view.players.map((p) => ({ ...p, check: this.check.progress(this.checker(p.id)) }))
      : view.players;
    return {
      ...view,
      players,
      sample,
      oneScreen: this.oneScreen,
      solo: !!this.solo,
      code: this.code,
      joinUrl: `${address}/join?code=${this.code}`,
      hostUrl: `${address}/host`,
      lobby: inLobby ? this.lobby(players) : null,
    };
  }

  you(id: string): YouView | null {
    const you = this.game.you(id);
    const inLobby = this.game.phase === 'lobby';
    return (
      you && {
        ...you,
        checkPhoto: inLobby ? this.check.photo(id) : null,
        playersDone: inLobby ? this.game.view().players.filter((p) => this.check.progress(p.id)?.finished).length : 0,
      }
    );
  }

  /** Whether the game can start, and what it is waiting for. */
  private lobby(players: GameView['players']): Lobby {
    const { approved, needed } = this.match();
    // Alone, photos from earlier games fill up what is missing in the end.
    const again = this.solo ? this.library.match(this.filter).approved - approved : 0;
    const here = players.filter((p) => p.connected);
    const everyoneReady = here.length > 0 && here.every((p) => this.check.progress(this.checker(p.id))?.finished);
    const enoughPlayers = here.length >= (this.solo ? 1 : RULES.minPlayers);
    // Everyone is done and got no more photos to check, so this is all there is.
    const last = everyoneReady && enoughPlayers && approved < needed;
    const sorting = last && this.library.status().sorting.state === 'running';
    const canAddOthers =
      last &&
      !this.starting &&
      this.filter.people.length > 0 &&
      !this.filter.others &&
      this.library.match({ people: [] }).matching > approved;
    return {
      canAddOthers,
      approved,
      needed,
      everyoneReady,
      canStart: !this.starting && enoughPlayers && (approved >= needed || (last && !sorting && approved + again > 0)),
      note: this.lobbyNote({ last, sorting, again, approved, canAddOthers }),
    };
  }

  /** What the lobby tells everyone, or null when there is nothing to say about the photos. */
  private lobbyNote(now: { last: boolean; sorting: boolean; again: number; approved: number; canAddOthers: boolean }) {
    const { last, sorting, again, approved, canAddOthers } = now;
    if (this.starting) return 'Getting the photos ready…';
    if (!last) return null;
    if (sorting) return 'Still sorting photos. More will come in a moment.';
    if (again) return 'No new photos are left to check, so some will be ones from earlier games.';
    const whose = this.filter.people.length && !this.filter.others ? ' with the players in them' : '';
    if (!approved) {
      const advice = canAddOthers
        ? 'The host can add other photos.'
        : 'Someone can add more on the photo library page.';
      return `There are no good photos${whose}. ${advice}`;
    }
    const advice = canAddOthers ? 'The host can add others, or play a shorter game.' : 'It will be a shorter game.';
    return `Only ${approved} good ${approved === 1 ? 'photo' : 'photos'}${whose}. ${advice}`;
  }

  /**
   * Hands out more photos once everyone is done and good ones are missing. Called often: on every change in the lobby,
   * and every few seconds while photos are still being sorted.
   */
  topUp() {
    if (this.game.phase !== 'lobby' || this.starting) return;
    const here = this.game
      .view()
      .players.filter((p) => p.connected)
      .map((p) => this.checker(p.id));
    if (here.length < (this.solo ? 1 : RULES.minPlayers) || !here.every((id) => this.check.progress(id)?.finished))
      return;
    const { approved, needed } = this.match();
    if (approved < needed) this.check.topUp(here, needed - approved);
  }

  close() {
    this.closed = true;
    this.game.close();
  }

  /** Someone joined or came back. */
  private arrived(id: string) {
    if (this.game.phase === 'lobby') {
      this.follow();
      this.deal(id);
      this.topUp();
    }
    this.changed();
  }
  private changed() {
    if (this.closed) return;
    if (this.game.view().players.some((p) => p.connected)) this.emptySince = null;
    else this.emptySince ??= Date.now();
    this.onChange();
  }
}
