/** Starts the game: reads the settings, joins the parts together and opens the port. */
import { createApp } from './app.ts';
import { createAppleModel } from './judge/apple.ts';
import { createJudge } from './judge/judge.ts';
import { openLibrary } from './library/index.ts';
import { Hub } from './live/hub.ts';
import { isLoopback, libraryRoutes } from './live/library-routes.ts';
import { gameRoutes } from './live/routes.ts';
import { addressFor } from './net/home.ts';
import { choosePassword, libraryPassword } from './net/password.ts';
import { Gazetteer } from './places/gazetteer.ts';
import { createPlaces } from './places/suggest.ts';
import { readSettings, type Settings } from './settings.ts';

/** What went wrong, without the code around it, for whoever reads the log. */
function giveUp(e: unknown): never {
  console.error((e as Error).message);
  process.exit(1);
}

let settings: Settings;
try {
  settings = readSettings();
} catch (e) {
  giveUp(e);
}
const { port, gameUrl, envFile, dataDir, modelsDir, door, inContainer, hasOwnName } = settings;
const address = (page?: string) => addressFor({ port, gameUrl, ...(inContainer && { lan: () => 'localhost' }) }, page);

const towns = Gazetteer.load();
const judge = createJudge(towns, createAppleModel({ dataDir }));
const library = await openLibrary({ envFile, dataDir, modelsDir }).catch(giveUp);
const hub = new Hub({ library, judge, address, door });

const server = createApp(
  (app) => {
    gameRoutes(app, { hub, library, places: createPlaces(towns) });
    libraryRoutes(
      app,
      {
        library,
        password: () => libraryPassword(envFile),
        choosePassword: (typed) => choosePassword(envFile, typed),
        judgeModel: () => judge.model,
        busy: () => (hub.busy() ? 'A game is going on. Connect when it is over.' : null),
        // Another library has other photo ids, so a game made with the old one can't go on.
        onConnected: () => hub.endGame(),
        onDecision: (id, decision) => hub.room?.decided(id, decision),
      },
      // The owner needs no password on this very computer, unless a proxy there could be passing on somebody else.
      hasOwnName ? () => false : isLoopback,
    );
  },
  { door },
);
hub.attach(server);
server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is taken. Is the game already running?` : e.message);
  process.exit(1);
});
server.listen(port, () => {
  console.log('Where and When is running.');
  if (!libraryPassword(envFile)) console.log(`  Set it up:     ${address()}/setup`);
  console.log(`  TV:            ${address()}/tv`);
  console.log(`  Photo library: ${address()}/library (npm run library-password shows its password)`);
  console.log(`  All screens:   ${address()}/demo`);
});

// Stops in order when asked to, so nothing is left running or half saved.
let stopping = false;
for (const s of ['SIGINT', 'SIGTERM'] as const)
  process.on(s, async () => {
    if (stopping) return;
    stopping = true;
    // Whatever hangs, the port is free again soon.
    setTimeout(() => process.exit(1), 5000).unref();
    hub.close();
    server.closeAllConnections();
    await Promise.allSettled([new Promise((done) => server.close(done)), judge.close(), library.close()]);
    process.exit(0);
  });
