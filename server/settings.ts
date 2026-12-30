/** What the owner of a copy may set. Everything has a default, so none of it is needed. docs/settings.md explains each one. */
import { accessSync, constants, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEnv } from './immich/setup.ts';
import { door, type Door } from './net/home.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

export interface Folders {
  envFile: string;
  dataDir: string;
  modelsDir: string;
}

/**
 * Everything the game keeps. DATA_DIR moves all of it, and has to come from the environment, since the .env file is in
 * there. MODELS_DIR is for the container, which brings the picture model along instead of fetching it. Throws in plain
 * words if nothing can be saved.
 */
export function folders(env: NodeJS.ProcessEnv = process.env): Folders {
  const base = env.DATA_DIR?.trim() ? resolve(env.DATA_DIR.trim()) : ROOT;
  try {
    mkdirSync(base, { recursive: true });
    accessSync(base, constants.W_OK);
  } catch {
    const user = process.getuid?.();
    throw new Error(
      `The game can’t save anything in ${base}. Let ${user === undefined ? 'its user' : `user ${user}`} write there, for example with: sudo chown -R ${user ?? '<user>'} <that folder>`,
    );
  }
  return {
    envFile: join(base, '.env'),
    dataDir: join(base, 'data'),
    modelsDir: env.MODELS_DIR?.trim() || join(base, 'models'),
  };
}

export interface Settings extends Folders {
  port: number;
  /** The address to show players, if the owner chose one. */
  gameUrl: string | null;
  /** Who gets in, and under which names. */
  door: Door;
  /**
   * The owner gave the game a name of its own, so there may be a proxy on this computer. Some proxies pass requests on
   * as if they came from this computer itself.
   */
  hasOwnName: boolean;
  /** In a container the game only sees the container's own network address, which phones can't reach. */
  inContainer: boolean;
}

/** From the environment or the .env file. The environment wins. Throws in plain words if a value can't be used. */
export function readSettings(env: NodeJS.ProcessEnv = process.env): Settings {
  const kept = folders(env);
  const file = settingsFile(kept.envFile);
  const get = (name: string) => env[name]?.trim() || file[name]?.trim() || '';
  const list = (name: string) =>
    get(name)
      .split(/[\s,]+/)
      .filter(Boolean);
  const gameUrl = get('GAME_URL') ? origin(get('GAME_URL')) : null;
  const hosts = [...list('ALLOWED_HOSTS'), ...(gameUrl ? [new URL(gameUrl).hostname] : [])];
  return {
    ...kept,
    gameUrl,
    hasOwnName: hosts.length > 0,
    port: portNumber(env.PORT?.trim() || '4790'),
    door: door({ hosts, visitors: list('ALLOWED_VISITORS') }),
    inContainer: env.IN_CONTAINER === 'yes',
  };
}

function settingsFile(envFile: string) {
  try {
    return readEnv(envFile);
  } catch (e) {
    throw new Error(`The game can’t read its settings in ${envFile}: ${(e as Error).message}`);
  }
}

/** A typo must not quietly become the usual port, since the owner would look for the game at the one they typed. */
function portNumber(typed: string): number {
  const port = Number(typed);
  if (/^\d+$/.test(typed) && port >= 1 && port <= 65535) return port;
  throw new Error(`PORT should be a whole number from 1 to 65535, and "${typed}" isn’t one.`);
}

function origin(typed: string): string {
  try {
    const url = new URL(typed);
    if (/^https?:$/.test(url.protocol) && url.pathname === '/' && !url.search && !url.username) return url.origin;
  } catch {
    /* said below */
  }
  throw new Error('GAME_URL should be a whole address without a path, such as http://photos.example.com:4790.');
}
