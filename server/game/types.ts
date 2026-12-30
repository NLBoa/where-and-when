/** Shapes shared inside the game engine. Server only. */
import type { GuessResult, PartKey } from '../../shared/types.ts';

export const PART_KEYS: PartKey[] = ['place', 'city', 'year', 'month'];

/**
 * One part of the photo on screen. `value` is what players see: the right answer once solved, the typed guess while
 * close. `hint` is for a box nobody has solved by the second lap; solving it clears the hint.
 */
export interface PartState {
  state: 'open' | 'solved' | 'close';
  value: string | null;
  by: string | null;
  hint: string | null;
}
export type Board = Record<PartKey, PartState>;

/** What the judge said about the places, after the engine has filled in an already solved place. */
export interface PlaceCall {
  place: 'exact' | 'wrong' | null;
  city: 'exact' | 'close' | 'wrong' | null;
  cityInPlace?: boolean;
}

/** A scored guess. The board that comes with it is new; the old one is untouched. */
export interface Scored extends Omit<GuessResult, 'id' | 'playerId'> {
  board: Board;
}
