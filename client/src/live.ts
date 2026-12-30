/** The one connection every screen uses. With ?demo=<screen> in the address, sample data is shown instead. */
import { useEffect, useRef, useState } from 'react';
import type { GameView, ScreenView, ToClient, ToServer, YouView } from '../../shared/types.ts';
import { demoState } from './demo.ts';

export interface Live {
  game: GameView | null;
  you: YouView | null;
  /** Set when this TV picture has the host's buttons: it runs a game that everyone plays on it, or the host's own device is in TV mode. */
  screen: ScreenView | null;
  /** Set in TV mode: the only player who plays on this TV picture. Everyone else has their own device. */
  seat: string | null;
  /** Runs the one-screen game that this screen just set up. */
  claim(hostToken: string): void;
  connected: boolean;
  /** Why the server refused the last message, until it is cleared or the game moves on. */
  problem: Extract<ToClient, { type: 'problem' }> | null;
  clearProblem(): void;
  send(message: ToServer): void;
  /** Turns a server time into this device's time. */
  local(serverTime: number): number;
  /** This device has a seat, or thinks so until the server says otherwise. */
  joined: boolean;
  /** This phone was in a game that is over for good. */
  ended: boolean;
}

/** Where a player's own device keeps what gives it its seat back. */
export const TOKEN = 'where-and-when-token';
/** The screen's own, so a computer can have a phone page and the TV page open. */
export const SCREEN_TOKEN = 'where-and-when-screen';
/** The server says something every 4 seconds. After this long without a word, the connection is dead. */
const SILENCE_MS = 11_000;

/** The sample screen asked for in the address, or null in a real game. */
export const demoName = () => new URLSearchParams(location.search).get('demo');

interface Connection {
  /** Dropped when there is no connection: the server sends the whole state again on the next one. */
  send(message: ToServer): void;
  stop(): void;
}

/** A WebSocket that is opened again whenever it closes or goes silent, until `stop`. */
function keepConnected(
  role: 'tv' | 'phone',
  on: { onOpen(): void; onLost(): void; onMessage(message: ToClient): void },
): Connection {
  let socket: WebSocket;
  let stopped = false;
  /** Doubles with every failed try, up to 4 seconds. */
  let wait = 500;
  let timer = 0;
  let heard = 0;

  const open = () => {
    clearTimeout(timer);
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=${role}`);
    socket = ws;
    heard = Date.now();
    ws.onopen = () => {
      wait = 500;
      heard = Date.now();
      on.onOpen();
    };
    ws.onmessage = (e) => {
      heard = Date.now();
      on.onMessage(JSON.parse(e.data as string) as ToClient);
    };
    ws.onclose = () => {
      on.onLost();
      if (stopped) return;
      timer = window.setTimeout(open, wait);
      wait = Math.min(wait * 2, 4000);
    };
  };
  /** Closing a connection whose other end is gone can take a minute, so it is left behind at once. */
  const again = () => {
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close();
    on.onLost();
    open();
  };
  const silentFor = (ms: number) => Date.now() - heard > ms;

  open();
  const watch = window.setInterval(() => {
    if (silentFor(SILENCE_MS) && socket.readyState !== WebSocket.CLOSED) again();
  }, 2000);
  // A phone that wakes up doesn't wait for the next try.
  const wake = () => {
    if (!document.hidden && (silentFor(SILENCE_MS / 2) || socket.readyState === WebSocket.CLOSED)) again();
  };
  document.addEventListener('visibilitychange', wake);

  return {
    send: (message) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    },
    stop: () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(watch);
      document.removeEventListener('visibilitychange', wake);
      socket.close();
    },
  };
}

export function useLive(role: 'tv' | 'phone'): Live {
  const demo = demoName();
  const key = role === 'tv' ? SCREEN_TOKEN : TOKEN;
  const [state, setState] = useState<ReturnType<typeof demoState>>(() => (demo ? demoState(demo) : null));
  const [connected, setConnected] = useState(!!demo && !state?.offline);
  const [problem, setProblem] = useState<Live['problem']>(state?.problem ?? null);
  const [joined, setJoined] = useState(() => (demo ? !!state?.you : !!localStorage.getItem(key)));
  const [ended, setEnded] = useState(!!state?.ended);
  const connection = useRef<Connection | null>(null);
  /** How far this device's clock is ahead of the server's, and what the last few messages said about it. */
  const offset = useRef(0);
  const offsets = useRef<number[]>([]);

  useEffect(() => {
    if (demo) return;
    /** What was going on when the last state came in. */
    let moment = '';
    const line = keepConnected(role, {
      onOpen: () => {
        setConnected(true);
        const token = localStorage.getItem(key);
        if (token) line.send({ type: 'hello', token });
      },
      onLost: () => setConnected(false),
      onMessage: (m) => {
        if (m.type === 'state') {
          // A message that was held up on the way makes the clock look late, so the quickest of the last few counts. That keeps phones and TV in step.
          offsets.current = [...offsets.current.slice(-7), Date.now() - m.game.serverNow];
          offset.current = Math.min(...offsets.current);
          setState({ game: m.game, you: m.you, screen: m.screen });
          // A refusal is about what was on screen then. "Pick one country" means nothing in the next turn.
          const now = [m.game.phase, m.game.photoNumber, m.game.lap, m.game.turn?.playerId].join();
          if (moment && now !== moment) setProblem(null);
          moment = now;
        } else if (m.type === 'joined') {
          localStorage.setItem(key, m.token);
          setJoined(true);
          setEnded(false);
          setProblem(null);
        } else if (m.type === 'unknown-token') {
          localStorage.removeItem(key);
          setJoined(false);
          setEnded(true);
        } else setProblem(m);
      },
    });
    connection.current = line;
    return line.stop;
  }, [role, demo]);

  return {
    game: state?.game ?? null,
    you: state?.you ?? null,
    screen: state?.screen ?? null,
    seat: null,
    connected,
    problem,
    joined,
    ended,
    claim: (token) => {
      localStorage.setItem(key, token);
      setProblem(null);
      connection.current?.send({ type: 'hello', token });
    },
    clearProblem: () => setProblem(null),
    send: (m) => {
      if (demo) console.log('demo send', m);
      else connection.current?.send(m);
    },
    local: (t) => t + offset.current,
  };
}
