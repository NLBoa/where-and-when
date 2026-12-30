/** The library page's password. */
import { randomInt } from 'node:crypto';
import { parseEnv } from 'node:util';
import { envLine, readConnection, readEnv, saveEnv } from '../immich/setup.ts';

/**
 * Small letters only, so a phone's keyboard never has to switch, and none that look like another (i l o, u v, m and
 * rn).
 */
const LETTERS = 'abcdefghjknpqrstwxyz';
/** 20 letters, 12 times: about 52 bits. */
const LENGTH = 12;
const SHORTEST = 8;
const LONGEST = 100;

/**
 * The library page's password from the .env file, or null while the owner hasn't chosen one on the setup page. With
 * Immich already connected one is made up and saved instead, so a stranger can't choose it and see the family's photos.
 * Read again on every call, so a change made by hand counts at once.
 */
export function libraryPassword(envFile: string): string | null {
  const saved = readEnv(envFile).LIBRARY_PASSWORD?.trim();
  if (saved) return saved;
  if (!readConnection(envFile)) return null;
  const made = Array.from({ length: LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  saveEnv(envFile, { LIBRARY_PASSWORD: made });
  return made;
}

/**
 * Saves the password the owner chose. Returns what is wrong with it, in words for the setup page, or null when it is
 * saved.
 */
export function choosePassword(envFile: string, typed: string): string | null {
  const password = typed.trim();
  if (password.length < SHORTEST) return `Use at least ${SHORTEST} characters.`;
  if (password.length > LONGEST) return `Use at most ${LONGEST} characters.`;
  if (!survivesSaving(password))
    return 'The game can’t save one of those characters. Try it without quote marks or backslashes.';
  saveEnv(envFile, { LIBRARY_PASSWORD: password });
  return null;
}

/**
 * The .env format can't hold every mix of quote marks, and a password that is read back differently would lock its
 * owner out.
 */
function survivesSaving(password: string): boolean {
  try {
    return parseEnv(envLine('LIBRARY_PASSWORD', password)).LIBRARY_PASSWORD === password;
  } catch {
    return false;
  }
}
