/** What the judge asks of the local text model. Server only. */
export type PlaceKind = 'country' | 'state' | 'town';

export interface PlaceModel {
  /** Its name once it is ready to answer, or null. */
  readonly name: string | null;
  /** Settles when the model is ready or clearly won't be. Never rejects. */
  ready(): Promise<void>;
  /** Do both mean the same place? null when it can't say within `ms`. Never rejects. */
  same(kind: PlaceKind, typed: string, answer: string, ms: number): Promise<boolean | null>;
  close(): Promise<void>;
}
