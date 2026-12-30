/** Keeps a helper program running beside the game, and starts it again when it falls over. */
import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';

const PATIENCE = 20_000;

interface Message<T> {
  ready?: boolean;
  id?: number;
  seen?: T | null;
}

/**
 * A program beside the game that looks at photos: one JSON line in for each, one line back. The first thing it says is
 * whether it can. If it falls over, only the photo it was looking at stays unjudged.
 */
export class Helper<T> {
  works = true;
  /** It said itself that it can't work on this computer. */
  refused = false;
  private helper: ChildProcess | null = null;
  private looked = 0;
  private falls = 0;
  private serial = 0;
  private stopped = false;
  private line: Promise<unknown> = Promise.resolve();
  private answer: ((message: Message<T> | null) => void) | null = null;
  private readonly command: string[];
  private readonly lasts: number;

  /** A fresh one takes over after so many photos, which keeps its memory small. */
  constructor(command: string[], lasts = Infinity) {
    this.command = command;
    this.lasts = lasts;
  }

  look(photo: Buffer): Promise<T | null> {
    // One at a time.
    const turn = this.line.then(() => this.ask(photo));
    this.line = turn.catch(() => {});
    return turn;
  }

  /** Starts it ahead of time, which shows whether it can work here. */
  wake(): Promise<void> {
    const turn = this.line.then(async () => {
      if (this.works && !this.stopped && !this.helper) await this.begin();
    });
    this.line = turn.catch(() => {});
    return turn;
  }

  private async ask(photo: Buffer): Promise<T | null> {
    if (!this.works || this.stopped) return null;
    if (this.looked >= this.lasts) this.end();
    if (!this.helper && !(await this.begin())) return null;
    const id = ++this.serial;
    this.looked++;
    const reply = this.next();
    this.helper!.stdin!.write(`${JSON.stringify({ id, image: photo.toString('base64') })}\n`);
    const message = await reply;
    if (!message || message.id !== id) {
      this.end();
      if (++this.falls >= 5) this.works = false;
      return null;
    }
    this.falls = 0;
    return message.seen ?? null;
  }

  private async begin(): Promise<boolean> {
    const [program, ...args] = this.command;
    const helper = spawn(program!, args, { stdio: ['pipe', 'pipe', 'ignore'] });
    this.helper = helper;
    this.looked = 0;
    const gone = () => {
      if (this.helper === helper) {
        this.helper = null;
        this.answer?.(null);
      }
    };
    helper.on('error', gone);
    helper.on('exit', gone);
    helper.stdin.on('error', () => {});
    createInterface(helper.stdout).on('line', (text) => {
      if (this.helper !== helper) return;
      try {
        this.answer?.(JSON.parse(text));
      } catch {
        this.answer?.(null);
      }
    });
    const hello = await this.next();
    if (hello?.ready) return true;
    this.end();
    // One that can't work here says so at once, and asking again won't help.
    this.refused = !!hello;
    if (hello || ++this.falls >= 5) this.works = false;
    return false;
  }

  private next(): Promise<Message<T> | null> {
    return new Promise((done) => {
      const timer = setTimeout(() => this.answer?.(null), PATIENCE);
      this.answer = (message) => {
        clearTimeout(timer);
        this.answer = null;
        done(message);
      };
    });
  }

  private end(): void {
    const helper = this.helper;
    this.helper = null;
    helper?.kill();
  }

  stop(): void {
    this.stopped = true;
    this.end();
    this.answer?.(null);
  }
}
