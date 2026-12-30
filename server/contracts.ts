/** What the parts of the server promise each other. Server only: this holds answers. */
import type {
  GuessInput,
  LibraryPhoto,
  LibraryStatus,
  MatchCount,
  PhotoGroup,
  PhotoFilter,
  PersonTile,
} from '../shared/types.ts';

export interface Answer {
  country: string;
  /** ISO code, e.g. "IT". */
  countryCode: string;
  state: string | null;
  city: string;
  lat: number | null;
  lon: number | null;
  year: number;
  /** 1 to 12. */
  month: number;
}
/** A photo from the home country asks for the state. Without a known state it falls back to the country. */
export const isHome = (a: Answer, home: string) => a.countryCode === home && !!a.state;

/** `people`: Immich ids of everyone with a name in it. Like the answer, never sent to a screen. */
export interface PlayPhoto {
  id: string;
  width: number;
  height: number;
  answer: Answer;
  people: string[];
}

export type PlaceVerdict =
  /** Two countries in one guess: the player keeps the turn and is asked to pick one. */
  | { kind: 'pick-one-country'; message: string }
  /**
   * null = that box was empty. Each box is judged by itself, so a city can be right next to a wrong or empty place.
   * `cityInPlace`: the close town lies in the right country or state, so calling it close gives that away.
   */
  | {
      kind: 'judged';
      place: 'exact' | 'wrong' | null;
      city: 'exact' | 'close' | 'wrong' | null;
      cityInPlace?: boolean;
      by: 'plain' | 'ai';
    };

/** Judges place names only. The engine judges the year and month itself. Must answer within RULES.judgeTimeoutMs. */
export interface Judge {
  judge(guess: Pick<GuessInput, 'place' | 'city'>, answer: Answer, home: boolean): Promise<PlaceVerdict>;
  /** The local model in use, or null while only plain matching works. */
  readonly model: string | null;
  close(): Promise<void>;
}
export interface Places {
  suggest(kind: 'country' | 'state' | 'city', q: string, within?: string): string[];
}

export interface FullPhoto {
  data: Buffer;
  type: string;
  ending: string;
}

/** The photo pool. Two make one: the real library (Immich) and the sample one. */
export interface Library {
  status(): LibraryStatus;
  people(): Promise<PersonTile[]>;
  /** One of `people()`, or null. */
  person(id: string): { id: string; name: string } | null;
  face(personId: string): Promise<Buffer | null>;
  match(filter: PhotoFilter): MatchCount;
  /**
   * Photos for players to check: sorted "ready", matching, nobody has decided yet, those of whoever has the fewest
   * first, then best clues first. Never ones in `except`.
   */
  deal(
    filter: PhotoFilter,
    count: number,
    except: ReadonlySet<string>,
  ): { id: string; width: number; height: number }[];
  decide(id: string, decision: 'approved' | 'tossed' | 'held' | 'needs-person'): void;
  /**
   * Approved photos only. Unplayed first, then as many of each of the filter's people as can be, then those approved
   * before `lobbySince`, then variety of place.
   */
  pick(filter: PhotoFilter, count: number, lobbySince: number): PlayPhoto[];
  markPlayed(id: string): void;
  /** JPEG, upright, no metadata, longest side at most about 1600. */
  picture(id: string): Promise<Buffer>;
  /**
   * The full-size file from Immich, place and date inside it included, so never before the game is over. Null when only
   * `picture` can be had.
   */
  original(id: string): Promise<FullPhoto | null>;
  photos(group: PhotoGroup, offset: number, limit: number): { total: number; photos: LibraryPhoto[] };
  close(): Promise<void>;
}
/**
 * What the library page's buttons do. `connect` throws a ConnectError (server/library/index.ts) that says which box is
 * wrong.
 */
export interface ManagedLibrary extends Library {
  connect(url: string, key: string): Promise<LibraryStatus>;
  sorting(action: 'start' | 'pause'): void;
}
export type { PhotoFilter };
