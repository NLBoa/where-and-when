/** Sample data for every screen, from the spec: Ana, Ben, Cam and Dee in room SNOW. Add a state here to look at it at /demo. */
import { HAT_IDS } from '../../shared/rules.ts';
import type {
  GameView,
  GuessResult,
  HatId,
  LibraryPhoto,
  LibraryStatus,
  PartView,
  PersonTile,
  PhotoView,
  PlayerView,
  ScreenView,
  ToClient,
  YouView,
} from '../../shared/types.ts';

const rome: PhotoView = { id: 'rome', url: '/sample/rome.jpg', width: 900, height: 600 };
const lake: PhotoView = { id: 'lake', url: '/sample/lake.jpg', width: 900, height: 675 };
const tall: PhotoView = { id: 'tall', url: '/sample/portrait.jpg', width: 600, height: 900 };

const player = (id: string, name: string, hat: HatId, score: number, more: Partial<PlayerView> = {}): PlayerView => ({
  id,
  name,
  hat,
  score,
  connected: true,
  isHost: id === 'ana',
  check: null,
  typing: null,
  lastGuess: null,
  delta: { gained: 0, lost: 0, stole: 0 },
  ...more,
});

const part = (
  key: PartView['key'],
  label: PartView['label'],
  worth: number,
  more: Partial<PartView> = {},
): PartView => ({ key, label, state: 'open', value: null, by: null, worth, stealable: 0, hint: null, ...more });

function game(more: Partial<GameView>): GameView {
  return {
    phase: 'guessing',
    serverNow: Date.now(),
    sample: true,
    oneScreen: false,
    solo: false,
    code: 'SNOW',
    joinUrl: 'http://192.168.1.20:4790/join?code=SNOW',
    hostUrl: 'http://192.168.1.20:4790/host',
    target: 2000,
    maxPhotos: 15,
    photoNumber: 4,
    lap: 1,
    laps: 2,
    order: ['ana', 'ben', 'cam', 'dee'],
    inPhoto: [],
    players: [
      player('ana', 'Ana', 'yellow', 850, { lastGuess: 'Italy, Tivoli', delta: { gained: 200, lost: 0, stole: 0 } }),
      player('ben', 'Ben', 'blue', 1200, {
        lastGuess: 'Italy, Florence, 2018',
        delta: { gained: 50, lost: 0, stole: 0 },
      }),
      player('cam', 'Cam', 'green', 900, { typing: 'Italy, Rome' }),
      player('dee', 'Dee', 'purple', 400),
    ],
    photo: rome,
    firstPlayerId: 'ana',
    revealEndsAt: null,
    turn: {
      playerId: 'cam',
      status: 'typing',
      endsAt: Date.now() + 18_000,
      seconds: 30,
      boxes: { place: 'Italy', city: 'Rome', year: null, month: null },
    },
    result: null,
    parts: [
      part('place', 'COUNTRY', 100, { state: 'solved', value: 'Italy', by: 'ana' }),
      part('city', 'CITY', 300, { state: 'close', value: 'Tivoli', by: 'ana', stealable: 100 }),
      part('year', 'YEAR', 200, { state: 'close', value: '2018', by: 'ben', stealable: 50 }),
      part('month', 'MONTH', 300),
    ],
    lobby: null,
    answer: null,
    winner: null,
    ...more,
  };
}

const you = (id: string, more: Partial<YouView> = {}): YouView => ({
  id,
  isHost: id === 'ana',
  person: { id: 'cam', name: 'Cam' },
  turnsUntilUp: 0,
  checkPhoto: null,
  playersDone: 0,
  ...more,
});

function eight(g: GameView): GameView {
  const extra = ['Eli', 'Fay', 'Gus', 'Ivy'].map((n, i) =>
    player(n.toLowerCase(), n, HAT_IDS[i + 4]!, 300 + i * 150, {
      connected: i !== 2,
      lastGuess: i === 1 ? 'Italy, Naples' : null,
    }),
  );
  return { ...g, players: [...g.players, ...extra], order: [...g.order, ...extra.map((p) => p.id)] };
}

const lobby = () => {
  const g = game({
    phase: 'lobby',
    photoNumber: 0,
    photo: null,
    turn: null,
    parts: [],
    lobby: { approved: 26, needed: 15, everyoneReady: false, canStart: true, note: null, canAddOthers: false },
  });
  g.players = g.players.map((p, i) => ({
    ...p,
    score: 0,
    typing: null,
    lastGuess: null,
    check: { done: [7, 4, 10, 2][i]!, total: 10, finished: i === 2 },
  }));
  return g;
};

const lobbyWith = (more: Partial<NonNullable<GameView['lobby']>>, checks?: PlayerView['check'][]) => {
  const g = lobby();
  return {
    ...g,
    lobby: { ...g.lobby!, ...more },
    players: checks ? g.players.slice(0, checks.length).map((p, i) => ({ ...p, check: checks[i]! })) : g.players,
  };
};

const done = { done: 10, total: 10, finished: true };
const reveal = (photo: PhotoView) => game({ phase: 'reveal', photo, turn: null, revealEndsAt: Date.now() + 5000 });

const answer = () => {
  const g = game({
    phase: 'answer',
    lap: 2,
    turn: null,
    answer: { title: 'Rome, Italy · June 2019', solvedInLap: 2, endsAt: Date.now() + 8000, seconds: 8 },
  });
  g.parts = [
    part('place', 'COUNTRY', 100, { state: 'solved', value: 'Italy', by: 'ana' }),
    part('city', 'CITY', 300, { state: 'solved', value: 'Rome', by: 'cam' }),
    part('year', 'YEAR', 200, { state: 'solved', value: '2019', by: 'dee' }),
    part('month', 'MONTH', 300, { state: 'solved', value: 'June', by: 'ana' }),
  ];
  const change = [
    [1050, 400, 100, 0],
    [1150, 0, 50, 0],
    [1300, 400, 0, 100],
    [650, 250, 0, 50],
  ] as const;
  g.players = g.players.map((p, i) => ({
    ...p,
    typing: null,
    score: change[i]![0],
    delta: { gained: change[i]![1], lost: change[i]![2], stole: change[i]![3] },
  }));
  return g;
};

const unsolved = () => {
  const g = answer();
  g.answer = { ...g.answer!, title: 'Saint Petersburg, Russia · September 2019', solvedInLap: null };
  g.parts = [
    part('place', 'COUNTRY', 100, { state: 'solved', value: 'Russia', by: 'ana' }),
    part('city', 'CITY', 300, { value: 'Saint Petersburg' }),
    part('year', 'YEAR', 200, { state: 'close', value: '2019', by: 'ben' }),
    part('month', 'MONTH', 300, { value: 'September' }),
  ];
  g.players = g.players.map((p, i) => ({
    ...p,
    score: [950, 1250, 900, 400][i]!,
    delta: { gained: [100, 50, 0, 0][i]!, lost: 0, stole: 0 },
  }));
  return g;
};

const answer8 = () => {
  const g = eight(answer());
  g.players = g.players.map((p, i) => (i === 4 ? { ...p, delta: { gained: 400, lost: 100, stole: 100 } } : p));
  return g;
};

const longPlace = () => {
  const g = longNames(eight(unsolved()));
  g.answer = { ...g.answer!, title: 'San Miguel de Allende, United Kingdom · September 2019' };
  g.parts[0] = { ...g.parts[0]!, value: 'United Kingdom' };
  g.parts[1] = part('city', 'CITY', 300, { state: 'close', value: 'San Miguel de Allende', by: 'dee' });
  g.players[3] = { ...g.players[3]!, score: 500, delta: { gained: 100, lost: 0, stole: 0 } };
  return g;
};

/** Scores in joining order. */
const ending = (scores: number[]) => {
  const g = eight(winner());
  g.players = g.players.slice(0, scores.length).map((p, i) => ({ ...p, connected: true, score: scores[i]! }));
  const ranking = g.players
    .map((p) => ({ playerId: p.id, rank: 1 + scores.filter((s) => s > p.score).length }))
    .sort((a, b) => a.rank - b.rank);
  g.winner = { ...g.winner!, ranking, winnerIds: ranking.filter((r) => r.rank === 1).map((r) => r.playerId) };
  return g;
};

const longNames = (g: GameView): GameView => ({
  ...g,
  players: g.players.map((p) => ({ ...p, name: `${p.name}${p.name.toLowerCase()}xxxxx`.slice(0, 10) })),
});

const winner = () => {
  const g = game({
    phase: 'winner',
    turn: null,
    photo: null,
    parts: [],
    winner: {
      winnerIds: ['cam'],
      ranking: [
        { playerId: 'cam', rank: 1 },
        { playerId: 'ana', rank: 2 },
        { playerId: 'ben', rank: 3 },
        { playerId: 'dee', rank: 4 },
      ],
      highlights: [
        { title: 'Biggest steal', text: 'Cam took 100 from Ana' },
        { title: 'Best single guess', text: 'Ana, 700 points' },
      ],
      memories: [
        { photo: rome, title: 'Rome, Italy · June 2019' },
        { photo: lake, title: 'Banff, Alberta · August 2021' },
        { photo: tall, title: 'San Francisco, California · September 2023' },
      ],
    },
  });
  g.players = g.players.map((p, i) => ({ ...p, typing: null, score: [1900, 1650, 2150, 1400][i]! }));
  return g;
};

const waiting = () => {
  const g = game({
    turn: {
      playerId: 'dee',
      status: 'typing',
      endsAt: Date.now() + 14_000,
      seconds: 30,
      boxes: { place: '', city: '', year: null, month: null },
    },
    result: {
      id: 3,
      playerId: 'cam',
      kind: 'steal',
      text: 'Rome is right',
      gained: 400,
      steals: [{ from: 'ana', part: 'city', points: 100 }],
      parts: [{ key: 'city', verdict: 'exact', points: 300 }],
      bonus: 0,
    },
  });
  g.parts[1] = part('city', 'CITY', 300, { state: 'solved', value: 'Rome', by: 'cam' });
  g.players[2] = { ...g.players[2]!, score: 1300, typing: null, lastGuess: 'Italy, Rome' };
  return g;
};

/** Refusals and a lost connection, for looking at those states on a phone. */
type State = {
  game: GameView;
  you: YouView | null;
  screen?: ScreenView | null;
  problem?: Refusal;
  offline?: boolean;
  ended?: boolean;
};

type Refusal = Extract<ToClient, { type: 'problem' }>;
const refusal = (problem: Refusal['problem'], message: string): Refusal => ({ type: 'problem', problem, message });

const robbed = () => {
  const g = waiting();
  g.players[0] = { ...g.players[0]!, score: 750, delta: { gained: 200, lost: 100, stole: 0 } };
  return g;
};

const ownResult = (kind: 'wrong' | 'timeout' | 'correct', text: string, gained = 0) => {
  const g = game({ result: { id: 4, playerId: 'cam', kind, text, gained, steals: [], parts: [], bonus: 0 } });
  g.turn = { ...g.turn!, status: 'result', endsAt: Date.now() + 2600, seconds: 2.6 };
  return g;
};

/** The second lap: only Ana's country is solved, and Ben holds a close year. */
const hinted = (
  g = game({}),
  hints: Partial<Record<PartView['key'], string>> = { city: 'R, 4 letters', year: '1 year off', month: 'Apr to Jun' },
): GameView => ({
  ...g,
  lap: 2,
  parts: g.parts.map((p) => (p.state === 'solved' ? p : { ...p, hint: hints[p.key] ?? null })),
});

/** The longest hints there are. */
const longHints = () => {
  const g = homePhoto();
  g.parts[0] = part('place', 'COUNTRY', 100);
  return hinted(g, { place: 'the Middle East', city: 'S, 18 letters', year: '2010-2019', month: 'Apr to Jun' });
};

const closeCity = () =>
  hinted(
    {
      ...game({}),
      parts: [
        part('place', 'STATE', 100),
        part('city', 'CITY', 300, { state: 'close', value: 'Saranac Lake', by: 'ana', stealable: 100 }),
        part('year', 'YEAR', 200),
        part('month', 'MONTH', 300, { state: 'close', value: 'September', by: 'ben', stealable: 100 }),
      ],
    },
    { place: 'the Northeast', city: 'L, 10 letters', year: 'since 2020', month: '1 month off' },
  );

const homePhoto = () =>
  game({
    photo: lake,
    parts: [
      part('place', 'STATE', 100),
      part('city', 'CITY', 300),
      part('year', 'YEAR', 200),
      part('month', 'MONTH', 300),
    ],
  });

const withTurn = (status: 'typing' | 'judging', left: number) => {
  const g = game({});
  g.turn = { ...g.turn!, status, endsAt: Date.now() + left };
  return g;
};

type Scored = Pick<GuessResult, 'kind' | 'text'> & Partial<GuessResult>;

/** Cam's guess, judged. Scores already hold the result, as they do from the server. */
const judged = (g: GameView, r: Scored): GameView => {
  const result: GuessResult = { id: 3, playerId: 'cam', gained: 0, steals: [], parts: [], bonus: 0, ...r };
  const lost = (id: string) => result.steals.reduce((n, s) => n + (s.from === id ? s.points : 0), 0);
  return {
    ...g,
    result,
    turn: { ...g.turn!, playerId: result.playerId, status: 'result' },
    players: g.players.map((p) => ({
      ...p,
      typing: null,
      score: p.score - lost(p.id) + (p.id === result.playerId ? result.gained : 0),
    })),
  };
};

const solve = (g: GameView, key: PartView['key'], value: string): GameView => ({
  ...g,
  parts: g.parts.map((p) => (p.key === key ? { ...p, state: 'solved', value, by: 'cam', stealable: 0 } : p)),
});

const steal = (g: GameView) =>
  judged(solve(g, 'city', 'Rome'), {
    kind: 'steal',
    text: 'Rome is right',
    gained: 400,
    steals: [{ from: 'ana', part: 'city', points: 100 }],
    parts: [{ key: 'city', verdict: 'exact', points: 300 }],
  });

const stealTwo = (g: GameView) =>
  judged(solve(solve(g, 'city', 'Rome'), 'year', '2019'), {
    kind: 'steal',
    text: 'Rome and 2019 are right',
    gained: 650,
    steals: [
      { from: 'ana', part: 'city', points: 100 },
      { from: 'ben', part: 'year', points: 50 },
    ],
    parts: [
      { key: 'city', verdict: 'exact', points: 300 },
      { key: 'year', verdict: 'exact', points: 200 },
    ],
  });

const cityFirst = (): GameView => {
  const g = solve(game({}), 'city', 'Rome');
  return { ...g, parts: g.parts.map((p) => (p.key === 'place' ? { ...p, by: null } : p)) };
};

const judging = () => {
  const g = game({});
  return { ...g, turn: { ...g.turn!, status: 'judging' as const } };
};

const lastSeconds = () => {
  const g = game({});
  return { ...g, turn: { ...g.turn!, endsAt: Date.now() + 4000 } };
};

const month = (g: GameView): GameView => ({
  ...g,
  parts: g.parts.map((p) =>
    p.key === 'month' ? { ...p, state: 'close', value: 'May', by: 'cam', stealable: 100 } : p,
  ),
});

const everyoneGone = () => {
  const g = game({ turn: null });
  return { ...g, players: g.players.map((p) => ({ ...p, typing: null, connected: false })) };
};

const tooFew = (approved: number, note: string) =>
  lobbyWith(
    { approved, note, everyoneReady: true, canStart: approved > 0, canAddOthers: true },
    Array.from({ length: 3 }, () => ({ done: 3, total: 3, finished: true })),
  );

const oneScreen = (more: Partial<ScreenView>): ScreenView => ({
  checkPhoto: null,
  check: null,
  people: { ana: { id: 'ana', name: 'Ana' }, ben: { id: 'ben', name: 'Ben' }, cam: null },
  ...more,
});

/** A game for one: only Ana, called You as on the server. */
const solo = (g: GameView, score = 1450): GameView => ({
  ...g,
  solo: true,
  target: 5000,
  maxPhotos: 5,
  photoNumber: g.photoNumber && 3,
  order: ['ana'],
  players: g.players.slice(0, 1).map((p) => ({ ...p, name: 'You', score, delta: { ...p.delta, lost: 0, stole: 0 } })),
  turn: g.turn && { ...g.turn, playerId: 'ana' },
  parts: g.parts.map((p) => ({ ...p, by: p.by && 'ana', stealable: 0 })),
  winner: g.winner && { ...g.winner, winnerIds: ['ana'], ranking: [{ playerId: 'ana', rank: 1 }] },
});

const DEMOS: Record<string, { page: 'tv' | 'join' | 'host' | 'library' | 'solo' | 'setup'; make(): State }> = {
  'tv-idle': {
    page: 'tv',
    make: () => ({
      game: game({ phase: 'idle', players: [], order: [], photo: null, turn: null, parts: [] }),
      you: null,
    }),
  },
  'tv-one-lobby': {
    page: 'tv',
    make: () => ({
      game: { ...lobby(), oneScreen: true },
      you: null,
      screen: oneScreen({ checkPhoto: tall, check: { done: 3, total: 10, finished: false } }),
    }),
  },
  'tv-one-lobby-empty': {
    page: 'tv',
    make: () => ({
      game: { ...lobbyWith({ canStart: false, approved: 0 }, []), oneScreen: true },
      you: null,
      screen: oneScreen({}),
    }),
  },
  'tv-one-lobby-8': {
    page: 'tv',
    make: () => ({ game: { ...longNames(eight(lobby())), oneScreen: true }, you: null, screen: oneScreen({}) }),
  },
  'tv-one-turn': { page: 'tv', make: () => ({ game: game({ oneScreen: true }), you: null, screen: oneScreen({}) }) },
  'tv-one-turn-hints': {
    page: 'tv',
    make: () => {
      const g = game({ oneScreen: true, lap: 2 });
      g.parts = [
        part('place', 'COUNTRY', 100, { hint: 'South America' }),
        part('city', 'CITY', 300, { hint: 'L, 11 letters' }),
        part('year', 'YEAR', 200, { state: 'close', value: '2018', by: 'ben', hint: '1 year off' }),
        part('month', 'MONTH', 300, { hint: 'Jul, Aug or Sep' }),
      ];
      return { game: longNames(eight(g)), you: null, screen: oneScreen({}) };
    },
  },
  'tv-one-turn-refused': {
    page: 'tv',
    make: () => {
      const g = game({ oneScreen: true });
      g.parts[0] = part('place', 'COUNTRY', 100);
      return {
        game: g,
        you: null,
        screen: oneScreen({}),
        problem: refusal('pick-one-country', 'That names two countries. Pick one.'),
      };
    },
  },
  'tv-one-answer': {
    page: 'tv',
    make: () => ({ game: { ...answer(), oneScreen: true }, you: null, screen: oneScreen({}) }),
  },
  'tv-one-winner': {
    page: 'tv',
    make: () => ({ game: { ...winner(), oneScreen: true }, you: null, screen: oneScreen({}) }),
  },
  'tv-lobby': { page: 'tv', make: () => ({ game: lobby(), you: null }) },
  'tv-lobby-8': { page: 'tv', make: () => ({ game: eight(lobby()), you: null }) },
  'tv-lobby-empty': { page: 'tv', make: () => ({ game: lobbyWith({ canStart: false }, []), you: null }) },
  'tv-lobby-ready': {
    page: 'tv',
    make: () => ({ game: lobbyWith({ everyoneReady: true }, [done, done, done, done]), you: null }),
  },
  'tv-lobby-few': {
    page: 'tv',
    make: () => ({
      game: lobbyWith({ approved: 9, canStart: false }, [done, { done: 6, total: 10, finished: false }, null]),
      you: null,
    }),
  },
  'tv-reveal': { page: 'tv', make: () => ({ game: reveal(rome), you: null }) },
  'tv-reveal-in-photo': {
    page: 'tv',
    make: () => ({
      game: { ...reveal(rome), order: ['cam', 'dee', 'ana', 'ben'], inPhoto: ['ana', 'ben'], firstPlayerId: 'cam' },
      you: null,
    }),
  },
  'tv-reveal-portrait': { page: 'tv', make: () => ({ game: reveal(tall), you: null }) },
  'tv-reveal-loading': {
    page: 'tv',
    make: () => ({ game: reveal({ ...rome, url: 'data:image/png,never' }), you: null }),
  },
  'tv-reveal-shrinking': {
    page: 'tv',
    make: () => ({ game: { ...reveal(rome), revealEndsAt: Date.now() - 100 }, you: null }),
  },
  'tv-guessing': { page: 'tv', make: () => ({ game: game({}), you: null }) },
  'tv-guessing-hints': { page: 'tv', make: () => ({ game: hinted(), you: null }) },
  'tv-guessing-hints-long': { page: 'tv', make: () => ({ game: eight(longHints()), you: null }) },
  'tv-guessing-hints-close': { page: 'tv', make: () => ({ game: closeCity(), you: null }) },
  'tv-guessing-in-photo': {
    page: 'tv',
    make: () => ({ game: { ...game({}), order: ['ben', 'cam', 'dee', 'ana'], inPhoto: ['ana'] }, you: null }),
  },
  'tv-guessing-hurry': { page: 'tv', make: () => ({ game: lastSeconds(), you: null }) },
  'tv-guessing-judging': { page: 'tv', make: () => ({ game: judging(), you: null }) },
  'tv-guessing-correct': {
    page: 'tv',
    make: () => ({
      game: judged(solve(game({}), 'month', 'June'), {
        kind: 'correct',
        text: 'June is right',
        gained: 300,
        parts: [{ key: 'month', verdict: 'exact', points: 300 }],
      }),
      you: null,
    }),
  },
  'tv-guessing-close': {
    page: 'tv',
    make: () => ({
      game: judged(month(game({})), {
        kind: 'close',
        text: 'May is close',
        gained: 100,
        parts: [{ key: 'month', verdict: 'close', points: 100 }],
      }),
      you: null,
    }),
  },
  'tv-guessing-wrong': {
    page: 'tv',
    make: () => ({ game: judged(game({}), { kind: 'wrong', text: 'Not Milan or 2012' }), you: null }),
  },
  'tv-guessing-timeout': {
    page: 'tv',
    make: () => ({ game: judged(game({}), { kind: 'timeout', text: 'Cam ran out of time' }), you: null }),
  },
  'tv-guessing-steal': { page: 'tv', make: () => ({ game: steal(game({})), you: null }) },
  'tv-guessing-steal-two': { page: 'tv', make: () => ({ game: stealTwo(game({})), you: null }) },
  'tv-guessing-steal-8': { page: 'tv', make: () => ({ game: steal(eight(game({}))), you: null }) },
  'tv-guessing-everyone-gone': { page: 'tv', make: () => ({ game: everyoneGone(), you: null }) },
  'tv-guessing-8': { page: 'tv', make: () => ({ game: eight(game({ photo: tall })), you: null }) },
  'tv-guessing-portrait': { page: 'tv', make: () => ({ game: game({ photo: tall }), you: null }) },
  'tv-guessing-4x3': { page: 'tv', make: () => ({ game: game({ photo: lake }), you: null }) },
  'tv-guessing-8-landscape': { page: 'tv', make: () => ({ game: longNames(eight(game({}))), you: null }) },
  'tv-guessing-8-long': {
    page: 'tv',
    make: () => {
      const g = longNames(eight(game({ photo: lake })));
      return {
        game: {
          ...g,
          players: g.players.map((p) => ({
            ...p,
            connected: true,
            score: 1250,
            typing: null,
            lastGuess: 'San Miguel de Allende, September 2019',
          })),
        },
        you: null,
      };
    },
  },
  'tv-answer': { page: 'tv', make: () => ({ game: answer(), you: null }) },
  'tv-answer-unsolved': { page: 'tv', make: () => ({ game: unsolved(), you: null }) },
  'tv-answer-long': { page: 'tv', make: () => ({ game: longPlace(), you: null }) },
  'tv-answer-long-4': {
    page: 'tv',
    make: () => {
      const g = longPlace();
      return { game: { ...g, players: g.players.slice(0, 4) }, you: null };
    },
  },
  'tv-answer-8': { page: 'tv', make: () => ({ game: answer8(), you: null }) },
  'tv-winner': { page: 'tv', make: () => ({ game: winner(), you: null }) },
  'tv-winner-tie': { page: 'tv', make: () => ({ game: ending([1900, 2150, 2150, 1400, 900]), you: null }) },
  'tv-winner-tie-3': { page: 'tv', make: () => ({ game: ending([2150, 2150, 2150, 1400]), you: null }) },
  'tv-winner-8': {
    page: 'tv',
    make: () => ({ game: ending([1900, 1650, 2150, 1400, 1250, 900, 750, 300]), you: null }),
  },
  'tv-winner-2': { page: 'tv', make: () => ({ game: ending([1900, 2150]), you: null }) },
  'tv-winner-tie-2': { page: 'tv', make: () => ({ game: ending([2150, 2150]), you: null }) },
  'tv-winner-tie-5': {
    page: 'tv',
    make: () => ({ game: longNames(ending([2150, 2150, 2150, 2150, 2150, 900, 750, 300])), you: null }),
  },
  'tv-winner-long': {
    page: 'tv',
    make: () => ({ game: longNames(ending([1900, 2150, 2150, 1400, 1250, 900, 750, 300])), you: null }),
  },
  'phone-join': { page: 'join', make: () => ({ game: lobby(), you: null }) },
  ...Object.fromEntries(
    ['faces-loading', 'faces-failed', 'no-faces'].map((n) => [
      `phone-join-${n}`,
      { page: 'join' as const, make: () => ({ game: lobby(), you: null }) },
    ]),
  ),
  'phone-join-same-face': {
    page: 'join',
    make: () => ({ game: lobby(), you: null, problem: refusal('person-taken', 'Ana already picked Cam’s face.') }),
  },
  'phone-check-same-face': {
    page: 'join',
    make: () => ({
      game: lobby(),
      you: you('cam', { playersDone: 1 }),
      problem: refusal('person-taken', 'Ana already picked Dee’s face.'),
    }),
  },
  'phone-no-game': {
    page: 'join',
    make: () => ({
      game: game({ phase: 'idle', code: '', players: [], order: [], photo: null, turn: null, parts: [] }),
      you: null,
    }),
  },
  'phone-ended': {
    page: 'join',
    make: () => ({
      game: game({ phase: 'idle', code: '', players: [], order: [], photo: null, turn: null, parts: [] }),
      you: null,
      ended: true,
    }),
  },
  'phone-join-wrong-code': {
    page: 'join',
    make: () => ({
      game: lobby(),
      you: null,
      problem: refusal('wrong-code', 'That isn’t this game’s code. Check it and try again.'),
    }),
  },
  'phone-join-name-taken': {
    page: 'join',
    make: () => ({
      game: lobby(),
      you: null,
      problem: refusal('name-taken', 'Ana is already playing. Pick another name.'),
    }),
  },
  'phone-join-full': {
    page: 'join',
    make: () => {
      const g = eight(lobby());
      return { game: { ...g, players: g.players.map((p) => ({ ...p, connected: true })) }, you: null };
    },
  },
  'phone-join-rejoin': { page: 'join', make: () => ({ game: eight(game({})), you: null }) },
  'phone-join-back': { page: 'join', make: () => ({ game: everyoneGone(), you: null }) },
  'phone-offline': {
    page: 'join',
    make: () => ({ game: waiting(), you: you('ben', { turnsUntilUp: 2 }), offline: true }),
  },
  'phone-check': {
    page: 'join',
    make: () => ({ game: lobby(), you: you('dee', { checkPhoto: lake, playersDone: 1 }) }),
  },
  'phone-check-done': { page: 'join', make: () => ({ game: lobby(), you: you('cam', { playersDone: 1 }) }) },
  'phone-check-host': {
    page: 'join',
    make: () => {
      const g = lobby();
      g.players[0]!.check = { done: 10, total: 10, finished: true };
      return { game: g, you: you('ana', { playersDone: 2 }) };
    },
  },
  ...Object.fromEntries(
    [
      ['few', 4, 'Only 4 good photos with the players in them. The host can add others, or play a shorter game.'],
      ['no-photos', 0, 'There are no good photos with the players in them. The host can add other photos.'],
    ].map(([n, approved, note]) => [
      `phone-check-${n}`,
      {
        page: 'join' as const,
        make: () => ({ game: tooFew(approved as number, note as string), you: you('ana', { playersDone: 3 }) }),
      },
    ]),
  ),
  'tv-lobby-few-faces': {
    page: 'tv',
    make: () => ({
      game: tooFew(4, 'Only 4 good photos with the players in them. The host can add others, or play a shorter game.'),
      you: null,
    }),
  },
  'phone-check-none': {
    page: 'join',
    make: () => {
      const g = lobby();
      g.players[1]!.check = { done: 0, total: 0, finished: true };
      return { game: g, you: you('ben', { playersDone: 2 }) };
    },
  },
  // Rome gave Italy away, and whoever named Rome had typed another country.
  'tv-guessing-city-first': { page: 'tv', make: () => ({ game: cityFirst(), you: null }) },
  'phone-turn-hints': { page: 'join', make: () => ({ game: hinted(), you: you('cam') }) },
  'phone-turn-hints-long': { page: 'join', make: () => ({ game: longHints(), you: you('cam') }) },
  'phone-turn-hints-close': { page: 'join', make: () => ({ game: closeCity(), you: you('cam') }) },
  'phone-waiting-hints-long': {
    page: 'join',
    make: () => ({ game: longHints(), you: you('ben', { turnsUntilUp: 2 }) }),
  },
  'phone-waiting-hints-close': {
    page: 'join',
    make: () => ({ game: closeCity(), you: you('ana', { turnsUntilUp: 2 }) }),
  },
  'phone-turn-city-first': { page: 'join', make: () => ({ game: cityFirst(), you: you('cam') }) },
  'phone-turn-locked': {
    page: 'join',
    make: () => ({
      game: solve(solve(longNames(game({})), 'month', 'September'), 'city', 'San Miguel de Allende'),
      you: you('cam'),
    }),
  },
  'phone-turn-state': { page: 'join', make: () => ({ game: homePhoto(), you: you('cam') }) },
  'phone-turn-judging': { page: 'join', make: () => ({ game: withTurn('judging', 9000), you: you('cam') }) },
  'phone-turn-two-countries': {
    page: 'join',
    make: () => {
      const g = homePhoto();
      g.parts[0]!.label = 'COUNTRY';
      return {
        game: { ...g, photo: rome },
        you: you('cam'),
        problem: refusal('pick-one-country', 'Pick one country: Italy or France?'),
      };
    },
  },
  'phone-turn-time-up': { page: 'join', make: () => ({ game: withTurn('typing', 0), you: you('cam') }) },
  'phone-reveal': { page: 'join', make: () => ({ game: reveal(rome), you: you('ana', { turnsUntilUp: 1 }) }) },
  'phone-wrong': {
    page: 'join',
    make: () => ({ game: ownResult('wrong', 'Not Florence'), you: you('cam', { turnsUntilUp: 4 }) }),
  },
  'phone-timeout': {
    page: 'join',
    make: () => ({ game: ownResult('timeout', 'Cam ran out of time'), you: you('cam', { turnsUntilUp: 4 }) }),
  },
  'phone-robbed': { page: 'join', make: () => ({ game: robbed(), you: you('ana', { turnsUntilUp: 1 }) }) },
  'phone-answer': { page: 'join', make: () => ({ game: answer(), you: you('ana', { turnsUntilUp: null }) }) },
  'phone-late': {
    page: 'join',
    make: () => {
      const g = waiting();
      g.players.push(player('eli', 'Eli', 'orange', 0));
      return { game: g, you: you('eli', { turnsUntilUp: null }) };
    },
  },
  'phone-won': { page: 'join', make: () => ({ game: winner(), you: you('cam', { turnsUntilUp: null }) }) },
  'phone-turn': { page: 'join', make: () => ({ game: game({}), you: you('cam') }) },
  'phone-waiting': { page: 'join', make: () => ({ game: waiting(), you: you('cam', { turnsUntilUp: 3 }) }) },
  'phone-turn-hurry': { page: 'join', make: () => ({ game: withTurn('typing', 4500), you: you('cam') }) },
  'phone-waiting-hurry': {
    page: 'join',
    make: () => {
      const g = waiting();
      g.turn!.endsAt = Date.now() + 4500;
      return { game: g, you: you('ben', { turnsUntilUp: 2 }) };
    },
  },
  'phone-waiting-judging': {
    page: 'join',
    make: () => ({ game: withTurn('judging', 9000), you: you('ben', { turnsUntilUp: 3 }) }),
  },
  'phone-waiting-host': { page: 'join', make: () => ({ game: waiting(), you: you('ana', { turnsUntilUp: 1 }) }) },
  'phone-tv-lobby': {
    page: 'join',
    make: () => ({ game: lobby(), you: you('ana', { checkPhoto: lake, playersDone: 1 }) }),
  },
  'phone-tv-turn': {
    page: 'join',
    make: () => {
      const g = game({});
      g.players = g.players.map((p) => ({ ...p, isHost: p.id === 'cam' }));
      return { game: g, you: you('cam', { isHost: true }) };
    },
  },
  'phone-tv-waiting': { page: 'join', make: () => ({ game: waiting(), you: you('ana', { turnsUntilUp: 1 }) }) },
  'phone-tv-answer': { page: 'join', make: () => ({ game: answer(), you: you('ana') }) },
  'phone-tv-winner': { page: 'join', make: () => ({ game: winner(), you: you('ana') }) },
  'phone-over': { page: 'join', make: () => ({ game: winner(), you: you('ana', { turnsUntilUp: null }) }) },
  'phone-solo-setup': { page: 'solo', make: () => ({ game: lobby(), you: null }) },
  'phone-solo-taken': { page: 'join', make: () => ({ game: solo(game({})), you: null }) },
  'phone-solo-check': { page: 'join', make: () => ({ game: solo(lobby(), 0), you: you('ana', { checkPhoto: lake }) }) },
  'phone-solo-ready': {
    page: 'join',
    make: () => ({
      game: solo(lobbyWith({ note: 'No new photos are left to check, so some will be ones from earlier games.' }), 0),
      you: you('ana'),
    }),
  },
  'phone-solo-reveal': {
    page: 'join',
    make: () => ({ game: solo(reveal(rome)), you: you('ana', { turnsUntilUp: 1 }) }),
  },
  'phone-solo-turn': { page: 'join', make: () => ({ game: solo(hinted()), you: you('ana') }) },
  'phone-solo-result': {
    page: 'join',
    make: () => {
      const g = solo(ownResult('wrong', 'Not Florence'));
      return {
        game: { ...g, result: g.result && { ...g.result, playerId: 'ana' } },
        you: you('ana', { turnsUntilUp: 1 }),
      };
    },
  },
  'phone-solo-answer': {
    page: 'join',
    make: () => ({ game: solo(answer()), you: you('ana', { turnsUntilUp: null }) }),
  },
  'phone-solo-over': {
    page: 'join',
    make: () => ({ game: solo(winner(), 3350), you: you('ana', { turnsUntilUp: null }) }),
  },
  host: { page: 'host', make: () => ({ game: lobby(), you: null }) },
  ...Object.fromEntries(
    ['new', 'sign-in', 'sorting', 'done'].map((n) => [
      `setup-${n}`,
      { page: 'setup' as const, make: () => ({ game: lobby(), you: null }) },
    ]),
  ),
  library: { page: 'library', make: () => ({ game: lobby(), you: null }) },
  ...Object.fromEntries(
    ['connect', 'bad-key', 'offline', 'done', 'empty', 'sign-in'].map((n) => [
      `library-${n}`,
      { page: 'library' as const, make: () => ({ game: lobby(), you: null }) },
    ]),
  ),
};

export const demoList = Object.entries(DEMOS).map(([name, d]) => ({ name, href: `/${d.page}?demo=${name}` }));
export const demoState = (name: string): State | null => DEMOS[name]?.make() ?? null;

export const demoPeople: PersonTile[] = [
  ['Ana', 'ines'],
  ['Ben', 'bram'],
  ['Cam', 'kit'],
  ['Dee', 'odette'],
  ['Gus', 'walter'],
  ['Ivy', 'posy'],
].map(([name, file], i) => ({
  id: name!.toLowerCase(),
  name: name!,
  faceUrl: `/sample/person-${file}.webp`,
  photos: 140 - i * 17,
}));

export const demoLibrary: LibraryStatus = {
  connection: 'not-connected',
  source: 'sample',
  address: null,
  version: null,
  message: null,
  sorting: { state: 'running', checked: 312, total: 1240 },
  counts: { ready: 214, 'needs-person': 37, held: 61, approved: 26, tossed: 4 },
  found: { all: 1980, withPlaceAndDate: 1240 },
  tools: { vision: true, clip: true, judge: null },
};

export const demoPhotos: LibraryPhoto[] = [rome, lake, tall].map((p, i) => ({
  id: p.id,
  width: p.width,
  height: p.height,
  group: 'needs-person',
  reason: ['a person is close to the edge', 'nobody in it', 'a little dark'][i]!,
  clueScore: 5 - i,
  place: i === 1 ? 'Lake Placid, New York' : 'Rome, Italy',
  date: i === 1 ? 'October 2021' : 'June 2019',
  people: [],
}));

/** What the face search gets. `people` null = still loading. */
export function demoFaces(name: string): { people: PersonTile[] | null; failed: boolean } {
  const many = Array.from({ length: 6 }, (_, n) =>
    demoPeople.map((p) => ({ ...p, id: p.id + n, name: n ? `${p.name} ${n + 1}` : p.name })),
  ).flat();
  const failed = name === 'phone-join-faces-failed';
  return {
    people: failed || name === 'phone-join-faces-loading' ? null : name === 'phone-join-no-faces' ? [] : many,
    failed,
  };
}
