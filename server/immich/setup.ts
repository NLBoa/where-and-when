/** Tidies the Immich address and key someone typed, and keeps settings in the .env file. */
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const QUOTES = `"'“”„‟‘’‚‛\``;
const AROUND = new RegExp(`^[\\s<>${QUOTES}]+|[\\s<>${QUOTES}]+$`, 'g');
const QUOTE_IN_HOST = new RegExp(`^(?:https?://)?[^/?#]*[${QUOTES}]`, 'i');

/**
 * What was meant, without the quotes and the "IMMICH_API_KEY=" that come along when a line of the .env file is copied.
 */
function bare(pasted: string, name: 'IMMICH_URL' | 'IMMICH_API_KEY'): string {
  return pasted
    .replace(AROUND, '')
    .replace(new RegExp(`^(?:export\\s+)?${name}\\s*=`, 'i'), '')
    .replace(AROUND, '');
}

/**
 * Turns what someone typed or pasted into Immich's own address: "192.168.1.20:2283/photos/" becomes
 * "http://192.168.1.20:2283". Immich always lives at the top of its address, so the rest can go.
 */
export function tidyAddress(typed: string): { url: string } | { problem: string } {
  const text = bare(typed, 'IMMICH_URL').replace(/^(https?):[\\/]+/i, '$1://');
  if (!text) return { problem: 'Type the address you open Immich with.' };
  if (QUOTE_IN_HOST.test(text)) return { problem: 'Leave the quote marks out of the address.' };
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`);
  } catch {
    return { problem: 'That address doesn’t look right. It often looks like http://192.168.1.20:2283.' };
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname)
    return { problem: 'The address should start with http:// or https://.' };
  if (url.username || url.password) return { problem: 'Leave the name and password out of the address.' };
  // Never repeated back, in case it is the key.
  if (!/[.:\]]/.test(url.host) && url.hostname.length > 30)
    return { problem: 'That looks like a key. The first box is for the address you open Immich with.' };
  // Without this, "http//nas" would be a computer named "http".
  if (/^https?\W*$/.test(url.hostname))
    return {
      problem: 'The start of the address doesn’t look right. It should start with http:// or https://, only once.',
    };
  if (!/^[\w.-]+$|^\[/.test(url.hostname))
    return { problem: 'That address doesn’t look right. It often looks like http://192.168.1.20:2283.' };
  return { url: url.origin };
}

export function tidyKey(typed: string): { key: string } | { problem: string } {
  const key = bare(typed, 'IMMICH_API_KEY');
  if (!key) return { problem: 'Paste the key from Immich.' };
  if (/^https?:\/\//i.test(key)) return { problem: 'That looks like an address. This box is for the key from Immich.' };
  if (!/^[\x21-\x7e]{8,200}$/.test(key))
    return { problem: 'That doesn’t look like an Immich key. Copy it again, on its own, and paste it here.' };
  return { key };
}

export interface Connection {
  url: string;
  key: string;
}

/** The address and key saved in the .env file, or null if either is missing. */
export function readConnection(envFile: string): Connection | null {
  const saved = readEnv(envFile);
  const url = saved.IMMICH_URL?.trim();
  const key = saved.IMMICH_API_KEY?.trim();
  if (!url || !key) return null;
  // Someone may have typed it into the file by hand. One that can't be tidied is kept, so trying it says what is wrong.
  const tidy = tidyAddress(url);
  return { url: 'url' in tidy ? tidy.url : url, key };
}

export const saveConnection = (envFile: string, { url, key }: Connection): void =>
  saveEnv(envFile, { IMMICH_URL: url, IMMICH_API_KEY: key });

export const readEnv = (envFile: string) => parseEnv(contents(envFile));

/**
 * Changes only these lines. The file is swapped in whole, so a crash can't leave half of it, and only this user can
 * read it.
 */
export function saveEnv(envFile: string, values: Record<string, string>): void {
  let text = contents(envFile);
  for (const [name, value] of Object.entries(values)) text = withLine(text, name, value);
  const part = `${envFile}.${process.pid}.${Date.now()}.tmp`;
  try {
    writeFileSync(part, text, { mode: 0o600, flag: 'wx' });
    renameSync(part, envFile);
  } catch (error) {
    rmSync(part, { force: true });
    throw error;
  }
}

function contents(envFile: string): string {
  try {
    return readFileSync(envFile, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return '';
    throw error;
  }
}

/** Puts the value where the name was first set, or at the end. Later lines with the same name would win, so they go. */
function withLine(text: string, name: string, value: string): string {
  const line = envLine(name, value);
  const old = new RegExp(`^[ \\t]*(?:export[ \\t]+)?${name}[ \\t]*=[^\\r\\n]*(?:\\r?\\n|$)`, 'gm');
  let placed = false;
  const next = text.replace(old, (was) => {
    if (placed) return '';
    placed = true;
    return line + (/\r?\n$/.exec(was)?.[0] ?? '\n');
  });
  return placed ? next : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`;
}

/** One line of an .env file. Throws if the value can't be written in one. */
export const envLine = (name: string, value: string): string => `${name}=${quoted(name, value)}`;

function quoted(name: string, value: string): string {
  if (/^[\w.:/[\]-]+$/.test(value)) return value;
  const mark = [`'`, '`', '"'].find((q) => !value.includes(q));
  // The value isn't repeated, in case it is the key.
  if (!mark || /[\r\n]/.test(value)) throw new Error(`${name} has characters that can't be saved.`);
  return mark + value + mark;
}
