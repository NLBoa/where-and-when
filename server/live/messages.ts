/** Reads what a page sends over its WebSocket. Anyone at home could send anything, so every field is checked here. */
import { HAT_IDS } from '../../shared/rules.ts';
import type { GuessInput, ToServer } from '../../shared/types.ts';

type Fields = Record<string, unknown>;
type HostAction = Extract<ToServer, { type: 'host' }>['action'];

const HOST_ACTIONS: readonly HostAction[] = ['start', 'other-photos', 'next', 'never-again', 'play-again', 'restart'];

const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= 200;
const isObject = (v: unknown): v is Fields => !!v && typeof v === 'object';
const wholeNumber = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null);

/** Null for anything a page of the game wouldn't send. */
export function readMessage(text: string): ToServer | null {
  let m: unknown;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(m)) return null;
  // On a shared screen, the player the message is for.
  const as = isText(m.as) ? { as: m.as } : {};
  switch (m.type) {
    case 'hello':
      return isText(m.token) ? { type: 'hello', token: m.token } : null;
    case 'join':
      return readJoin(m);
    case 'person':
      return m.personId === null || isText(m.personId)
        ? { type: 'person', personId: m.personId, samePerson: m.samePerson === true }
        : null;
    case 'check':
      return isText(m.photoId) && typeof m.keep === 'boolean'
        ? { type: 'check', photoId: m.photoId, keep: m.keep }
        : null;
    case 'typing':
    case 'guess': {
      const guess = readGuess(m.guess);
      return guess && { type: m.type, guess, ...as };
    }
    case 'host': {
      const action = HOST_ACTIONS.find((a) => a === m.action);
      const on = isObject(m.on) && isText(m.on.photoId) ? { on: { photoId: m.on.photoId } } : {};
      return action ? { type: 'host', action, ...on } : null;
    }
    case 'leave':
      return { type: 'leave', ...as };
    case 'end-game':
      return { type: 'end-game', ...(isText(m.hostToken) ? { hostToken: m.hostToken } : {}) };
    default:
      return null;
  }
}

function readJoin(m: Fields): ToServer | null {
  const hat = HAT_IDS.find((h) => h === m.hat);
  if (!hat || !isText(m.code) || !isText(m.name)) return null;
  return {
    type: 'join',
    code: m.code,
    name: m.name,
    hat,
    hostToken: isText(m.hostToken) ? m.hostToken : undefined,
    personId: isText(m.personId) ? m.personId : null,
    samePerson: m.samePerson === true,
  };
}

/** A box that makes no sense counts as empty, so the rest of the guess still counts. */
function readGuess(g: unknown): GuessInput | null {
  if (!isObject(g)) return null;
  return {
    place: isText(g.place) ? g.place : '',
    city: isText(g.city) ? g.city : '',
    year: wholeNumber(g.year),
    month: wholeNumber(g.month),
  };
}
