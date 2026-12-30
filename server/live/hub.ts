/** The game going on, and every screen connected to it. */
import type { Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { RULES } from '../../shared/rules.ts';
import type { GameView, NewGame, Problem, ToClient, ToServer } from '../../shared/types.ts';
import type { Judge, Library } from '../contracts.ts';
import { savingProblem } from '../library/store.ts';
import { HOME_ONLY, isOwnPage, type Door } from '../net/home.ts';
import { readMessage } from './messages.ts';
import { newCode, Room } from './room.ts';

interface Screen {
  ws: WebSocket;
  role: 'tv' | 'phone';
  playerId: string | null;
  /** It runs a one-screen game. */
  runs: boolean;
  /** Where its browser has the game open, such as http://192.168.1.20:4790. */
  page: string | undefined;
  /** It answered the last ping. */
  alive: boolean;
  /** Messages since the last beat. */
  heard: number;
}
/** Screens hear something this often, so one that hears nothing knows its connection is dead (client/src/live.ts). */
const BEAT_MS = 4000;
/** Far more than a full house needs, so one device can't use up the computer. */
const MOST_SCREENS = 60;
/** Messages one screen may send between two beats. A fast typist sends about one per letter. */
const MOST_PER_BEAT = 120;

export interface HubSetup {
  library: Library;
  judge: Judge;
  /** The address to show on a screen that has the game open at `page`. */
  address(page?: string): string;
  door?: Door;
}

export class Hub {
  room: Room | null = null;
  private readonly setup: HubSetup;
  private readonly screens = new Set<Screen>();
  private readonly sockets = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  private readonly beat = setInterval(() => this.tick(), BEAT_MS);
  /** Set while a change waits to be sent to every screen. */
  private pending: NodeJS.Immediate | null = null;
  /** So that two games in a row never have the same code. */
  private lastCode: string | undefined;
  /** Whether the photos are the sample ones. Asked once per game, since the answer takes a moment. */
  private sample: boolean;

  constructor(setup: HubSetup) {
    this.setup = setup;
    this.sample = this.isSample();
  }

  attach(server: Server) {
    server.on('upgrade', (req, socket, head) => {
      // From here on nobody else listens for this, and a phone that loses its Wi-Fi right now would end the whole game.
      socket.on('error', () => socket.destroy());
      // Anyone can ask for an address that makes no sense, such as "//".
      const url = URL.parse(req.url ?? '/', 'http://game');
      const { door = HOME_ONLY } = this.setup;
      const welcome =
        url?.pathname === '/ws' &&
        door.isHomeAddress(req.socket.remoteAddress) &&
        door.isOwnHost(req.headers.host) &&
        isOwnPage(req.headers) &&
        this.screens.size < MOST_SCREENS;
      if (!welcome) return void socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      this.sockets.handleUpgrade(req, socket, head, (ws) =>
        this.add(ws, url.searchParams.get('role') === 'tv' ? 'tv' : 'phone', req.headers.origin),
      );
    });
  }

  /** Null while another game is going on. */
  newGame({ target, hostToken, playerToken, oneScreen, solo }: NewGame): Room | null {
    const fromHost = hostToken === this.room?.hostToken || (!!playerToken && !!this.room?.isHost(playerToken));
    if (this.busy() && !fromHost) return null;
    // A second try after a lost answer keeps the code that people may have scanned already.
    const code = this.room?.game.phase === 'lobby' && this.room.replaceable() ? this.room.code : newCode(this.lastCode);
    this.endGame();
    this.lastCode = code;
    this.room = new Room({
      library: this.setup.library,
      judge: this.setup.judge,
      target,
      code,
      oneScreen,
      solo,
      onChange: () => this.changed(),
    });
    this.changed();
    return this.room;
  }

  busy(): boolean {
    return !!this.room && !this.room.replaceable();
  }

  /** Every phone goes back to the join page. */
  endGame() {
    this.room?.close();
    this.room = null;
    this.sample = this.isSample();
    for (const s of this.screens) {
      if (!s.playerId && !s.runs) continue;
      s.playerId = null;
      s.runs = false;
      send(s, { type: 'unknown-token' });
    }
    this.changed();
  }

  /** Several changes at once make one message. */
  changed() {
    this.pending ??= setImmediate(() => this.flush());
  }

  close() {
    clearInterval(this.beat);
    if (this.pending) clearImmediate(this.pending);
    this.room?.close();
    for (const s of this.screens) s.ws.terminate();
    this.sockets.close();
  }

  // ---------- Inside ----------

  private add(ws: WebSocket, role: Screen['role'], page?: string) {
    const screen: Screen = { ws, role, playerId: null, runs: false, page, alive: true, heard: 0 };
    this.screens.add(screen);
    ws.on('pong', () => {
      screen.alive = true;
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      this.screens.delete(screen);
      const id = screen.playerId;
      if (screen.runs && ![...this.screens].some((s) => s.runs)) this.room?.screenGone();
      if (id && ![...this.screens].some((s) => s.playerId === id)) this.room?.dropped(id);
    });
    ws.on('message', (data) => {
      if (++screen.heard > MOST_PER_BEAT) return ws.close(1008, 'Too many messages');
      const message = readMessage(String(data));
      // A TV that only watches may claim a one-screen game or end the game, and nothing else.
      const allowed = role === 'phone' || screen.runs || message?.type === 'hello' || message?.type === 'end-game';
      if (!message || !allowed) return;
      this.hear(screen, message).catch((e: unknown) => {
        console.error('A message failed:', e instanceof Error ? e.message : e);
        this.refuse(screen, 'not-allowed', savingProblem(e) ?? 'That didn’t work. Try again.');
      });
    });
    this.show(screen);
  }

  /** Does what one message asks. Only this screen hears about a refusal. */
  private async hear(screen: Screen, m: ToServer) {
    const { room } = this;
    if (m.type === 'hello') return this.hello(screen, m.token);
    if (!room) return this.refuse(screen, 'no-game', 'There is no game yet. Someone has to set one up first.');
    if (m.type === 'end-game') {
      // The TV may do it too, for when the host's phone is gone.
      const isHost = !!screen.playerId && !!room.game.you(screen.playerId)?.isHost;
      if (screen.role === 'tv' || isHost || m.hostToken === room.hostToken) return this.endGame();
      return this.refuse(screen, 'not-allowed', 'Only the host can do that.');
    }
    if (screen.runs) {
      const refusal = await room.fromScreen(m);
      if (refusal) this.refuse(screen, refusal.problem, refusal.message);
      return;
    }
    if (m.type === 'join') {
      if (screen.playerId) return this.show(screen);
      const joined = room.join(m.code, m.name, m.hat, m.hostToken, m.personId, m.samePerson);
      if (!joined.ok) return this.refuse(screen, joined.problem, joined.message);
      screen.playerId = joined.playerId;
      return this.answer(screen, { type: 'joined', token: joined.token, playerId: joined.playerId });
    }
    const id = screen.playerId;
    if (!id) return;
    if (m.type === 'leave') {
      // A player may have the game open in more than one tab.
      for (const s of this.screens) {
        if (s.playerId !== id) continue;
        s.playerId = null;
        send(s, { type: 'unknown-token' });
      }
      return room.leave(id);
    }
    const refusal = await room.act(id, m);
    if (refusal) this.refuse(screen, refusal.problem, refusal.message);
  }

  /**
   * The first message of a screen that was here before: a player's phone, or the TV page that runs a one-screen game.
   */
  private hello(screen: Screen, token: string) {
    if (screen.role === 'tv') screen.runs = !!this.room?.claim(token);
    else screen.playerId = this.room?.welcomeBack(token) ?? null;
    if (!screen.runs && !screen.playerId) send(screen, { type: 'unknown-token' });
    this.show(screen);
  }

  private refuse(screen: Screen, problem: Problem, message: string) {
    this.answer(screen, { type: 'problem', problem, message });
  }

  /** Changes that came first are shown first. */
  private answer(screen: Screen, message: ToClient) {
    if (this.pending) {
      clearImmediate(this.pending);
      this.flush();
    }
    send(screen, message);
  }

  /**
   * Every few seconds: drops dead connections, lets go of an abandoned game and tells every screen it is still there.
   */
  private tick() {
    for (const s of this.screens) {
      if (!s.alive) {
        s.ws.terminate();
        continue;
      }
      s.alive = false;
      s.heard = 0;
      s.ws.ping();
    }
    if (this.room && this.room.emptyFor() > RULES.forgetGameMs) this.endGame();
    // One screen that fell asleep takes everybody with it, so that game waits longer. So does a game for one.
    if (this.room && !this.room.oneScreen && !this.room.solo && this.room.emptyFor() > RULES.emptyLobbyMs)
      this.room.reopen();
    this.room?.topUp();
    this.changed();
  }

  /** Sends every screen what it should show now. */
  private flush() {
    this.pending = null;
    if (!this.screens.size) return;
    // Most screens have the same address open, so few views are made.
    const views = new Map<string, GameView>();
    for (const s of this.screens) {
      const address = this.setup.address(s.page);
      const game = views.get(address) ?? this.view(address);
      views.set(address, game);
      this.show(s, game);
    }
  }

  /** Players and TVs see the whole game, anyone else only what they need to join. */
  private show(s: Screen, game = this.view(this.setup.address(s.page))) {
    const you = s.playerId ? (this.room?.you(s.playerId) ?? null) : null;
    send(s, {
      type: 'state',
      game: s.role === 'tv' ? game : you ? game : forGuests(game),
      you,
      ...(s.runs && this.room ? { screen: this.room.screen() } : {}),
    });
  }

  private isSample() {
    return this.setup.library.status().source === 'sample';
  }

  /** The game as the screens at this address see it, or an empty one while there is none. */
  private view(address: string): GameView {
    const { sample } = this;
    return (
      this.room?.view(address, sample) ?? {
        phase: 'idle',
        serverNow: Date.now(),
        sample,
        oneScreen: false,
        solo: false,
        code: '',
        joinUrl: `${address}/join`,
        hostUrl: `${address}/host`,
        target: RULES.defaultTarget,
        maxPhotos: RULES.maxPhotos,
        photoNumber: 0,
        lap: 1,
        laps: RULES.laps,
        order: [],
        inPhoto: [],
        players: [],
        photo: null,
        firstPlayerId: null,
        revealEndsAt: null,
        turn: null,
        result: null,
        parts: [],
        lobby: null,
        answer: null,
        winner: null,
      }
    );
  }
}

/** The join page needs the players, their hats and the phase. The code and the photos are for people who are in. */
const forGuests = (g: GameView): GameView => ({
  ...g,
  inPhoto: [],
  code: '',
  joinUrl: '',
  photo: null,
  turn: null,
  result: null,
  parts: [],
  answer: null,
  winner: null,
  players: g.players.map((p) => ({ ...p, typing: null, lastGuess: null })),
});

function send({ ws }: Screen, message: ToClient) {
  if (ws.readyState !== ws.OPEN) return;
  // A screen that stopped taking messages in will connect again.
  if (ws.bufferedAmount > 1_000_000) return ws.terminate();
  ws.send(JSON.stringify(message));
}
