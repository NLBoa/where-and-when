/** Runs Apple's on-device language model for the judge, through a small Swift helper. */
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { PlaceModel } from './types.ts';

export interface AppleOptions {
  /** Run this in place of the compiled helper. For tests. */
  command?: string[];
  /** Where the compiled helper is kept. */
  dataDir?: string;
}
interface Reply {
  id?: number;
  ready?: boolean;
  why?: string;
  same?: unknown;
}

const source = join(import.meta.dirname, 'helper.swift');
const MOST_DEATHS = 5;
const COMPILE_MS = 180_000;
const START_MS = 60_000;

/** Apple's own language model, asked through a small Swift helper that stays running. Nothing leaves the computer. */
export function createAppleModel(options: AppleOptions = {}): PlaceModel {
  const data = options.dataDir ?? join(import.meta.dirname, '../../data');
  let compiling: ChildProcess | undefined;
  let helper: ChildProcess | undefined;
  let up = false;
  let off = false;
  let deaths = 0;
  let lastId = 0;
  let restart: NodeJS.Timeout | undefined;
  const waiting = new Map<number, (reply: Reply | null) => void>();
  const settled = Promise.withResolvers<void>();

  function dropAll() {
    up = false;
    for (const answer of [...waiting.values()]) answer(null);
  }

  /** Stops for good. */
  function turnOff(why?: string) {
    if (off) return;
    off = true;
    clearTimeout(restart);
    dropAll();
    helper?.kill('SIGKILL');
    compiling?.kill('SIGINT'); // the only signal swiftc passes on to the programs it starts
    if (why) console.warn(`Apple on-device model is off: ${why}`);
    settled.resolve();
  }

  function start(command: string[]) {
    if (off) return;
    const child = spawn(command[0], command.slice(1), { stdio: ['pipe', 'pipe', 'ignore'] });
    helper = child;
    const slow = setTimeout(() => turnOff('it took too long to start'), START_MS);
    let gone = false;
    const died = () => {
      if (gone) return;
      gone = true;
      clearTimeout(slow);
      dropAll();
      if (off) return;
      if (++deaths >= MOST_DEATHS) return turnOff(`the helper stopped ${deaths} times in a row`);
      restart = setTimeout(() => start(command), 100 * deaths ** 2);
    };
    child.on('error', died);
    child.on('exit', died);
    child.stdin.on('error', () => {}); // it died while being asked; 'exit' deals with it
    createInterface({ input: child.stdout }).on('line', (text) => {
      if (gone || off) return;
      let reply: Reply;
      try {
        reply = JSON.parse(text);
      } catch {
        return;
      }
      if (reply.ready === false) return turnOff(reply.why ?? 'not available');
      if (reply.ready) {
        clearTimeout(slow);
        up = true;
        settled.resolve();
      } else if (reply.id !== undefined) {
        deaths = 0;
        waiting.get(reply.id)?.(reply); // nobody is waiting for a late one
      }
    });
  }

  function ask(question: object, ms: number): Promise<Reply | null> {
    if (!up || !helper?.stdin) return Promise.resolve(null);
    const id = ++lastId;
    const { promise, resolve } = Promise.withResolvers<Reply | null>();
    const done = (reply: Reply | null) => {
      clearTimeout(timer);
      waiting.delete(id);
      resolve(reply);
    };
    const timer = setTimeout(done, ms, null);
    waiting.set(id, done);
    helper.stdin.write(`${JSON.stringify({ id, ...question })}\n`);
    return promise;
  }

  /** The helper's path, compiled unless this exact source was compiled before. */
  async function compile(): Promise<string> {
    const hash = createHash('sha256')
      .update(await readFile(source))
      .digest('hex')
      .slice(0, 12);
    const path = join(data, `judge-helper-${hash}`);
    if (
      await access(path).then(
        () => true,
        () => false,
      )
    )
      return path;
    await mkdir(data, { recursive: true });
    const partial = `${path}.${process.pid}.partial`;
    try {
      if (off) throw new Error('closed');
      await new Promise<void>((resolve, reject) => {
        const child = spawn('swiftc', ['-O', '-parse-as-library', source, '-o', partial], { stdio: 'ignore' });
        compiling = child;
        const slow = setTimeout(() => turnOff('compiling the helper took too long'), COMPILE_MS);
        child.on('close', () => clearTimeout(slow));
        child.on('error', reject);
        child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('swiftc could not compile the helper'))));
      });
      await rename(partial, path);
    } finally {
      compiling = undefined;
      await rm(partial, { force: true });
    }
    return path;
  }

  const starting = (async () => {
    if (options.command) return start(options.command);
    if (process.platform !== 'darwin') return turnOff('it needs a Mac');
    start([await compile()]);
  })().catch((e: Error) => turnOff(e.message));

  return {
    get name() {
      return up ? 'Apple on-device model' : null;
    },
    ready: () => settled.promise,
    async same(kind, typed, answer, ms) {
      const reply = await ask({ kind, typed, answer }, ms);
      return typeof reply?.same === 'boolean' ? reply.same : null;
    },
    async close() {
      turnOff();
      await starting;
      if (helper?.pid && helper.exitCode === null && helper.signalCode === null)
        await new Promise((resolve) => helper!.once('exit', resolve));
    },
  };
}
