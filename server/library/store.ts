/** The photo library's database file. */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

/**
 * What the game keeps about photos. `photos` and `people` are copied from Immich and replaced each time. `checks`,
 * `decisions` and `plays` are the game's own, and stay even when a photo is gone for a while.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, name TEXT NOT NULL, hidden INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY, version TEXT NOT NULL, city TEXT NOT NULL, state TEXT, country TEXT NOT NULL, country_code TEXT NOT NULL,
  lat REAL, lon REAL, taken TEXT NOT NULL, trusted INTEGER NOT NULL, favorite INTEGER NOT NULL, duplicate_id TEXT
);
CREATE TABLE IF NOT EXISTS photo_people (photo_id TEXT NOT NULL, person_id TEXT NOT NULL, PRIMARY KEY (photo_id, person_id));
CREATE TABLE IF NOT EXISTS checks (
  photo_id TEXT PRIMARY KEY, version TEXT NOT NULL, sorter INTEGER NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, looks TEXT NOT NULL,
  verdict TEXT NOT NULL, reason TEXT, sensitive INTEGER NOT NULL, clue INTEGER NOT NULL, worth REAL NOT NULL
);
-- A yes counts only for the version of the picture that was looked at.
CREATE TABLE IF NOT EXISTS decisions (photo_id TEXT PRIMARY KEY, decision TEXT NOT NULL, version TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS plays (photo_id TEXT PRIMARY KEY, at INTEGER NOT NULL);
PRAGMA user_version = 1;
`;

/** What to tell people when an error means that nothing can be saved, such as on a full disk, or null for another error. */
export function savingProblem(error: unknown): string | null {
  const { code, errcode } = (error ?? {}) as { code?: string; errcode?: number };
  // SQLite's own numbers: may not write, disk trouble, full, and can't open. The rest of the number says more about it.
  const sqlite = code === 'ERR_SQLITE_ERROR' && [8, 10, 13, 14].includes((errcode ?? 0) & 0xff);
  const file = ['ENOSPC', 'EDQUOT', 'EROFS', 'EACCES', 'EPERM', 'EIO'].includes(code ?? '');
  return sqlite || file
    ? 'The game can’t save anything right now. The disk of the computer it runs on may be full. Make some room, then try again.'
    : null;
}

export class Store {
  readonly db: DatabaseSync;

  /** Throws in plain words when the file can't be used, because the game shows them to its owner as it starts. */
  constructor(dir: string) {
    const file = join(dir, 'library.sqlite');
    try {
      // Only this user may look inside.
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      this.db = new DatabaseSync(file);
      this.db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; ${SCHEMA}`);
    } catch (error) {
      throw new Error(
        `The game can’t use its photo list, ${file}: ${(error as Error).message}. Make sure the disk isn’t full and the game may write in that folder. If the file is damaged, put back a backup, or move it away to start a new one.`,
      );
    }
  }

  all<T>(sql: string, ...values: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...values) as T[];
  }
  run(sql: string, ...values: SQLInputValue[]): void {
    this.db.prepare(sql).run(...values);
  }
  meta(key: string): string | null {
    return this.all<{ value: string }>('SELECT value FROM meta WHERE key = ?', key)[0]?.value ?? null;
  }
  setMeta(key: string, value: string): void {
    this.run('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', key, value);
  }
  /** All of it or nothing. */
  transaction(work: () => void): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      work();
      this.db.exec('COMMIT');
    } catch (error) {
      // A full disk has already undone it, and undoing it twice would hide what was wrong.
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw error;
    }
  }
}
