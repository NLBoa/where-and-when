/**
 * Whose turn it is. A slot counts through one photo's turns:
 * slot s is player order[s % order.length] in lap floor(s / order.length) + 1. Slot -1 is before the first turn.
 */
type IsConnected = (id: string) => boolean;

export interface Seated {
  id: string;
  connected: boolean;
  inPhoto: boolean;
}

/**
 * Join order, rotated to the player who starts, with everyone who is in the photo moved behind those who aren't. Of
 * those who may start, it is whoever has waited longest: `started` holds the number of the last photo each player
 * started. So a player who is in the photo when it's their turn to start gets the next one they aren't in. Dropped
 * players stay in: they may come back.
 */
export function turnOrder(players: Seated[], started: ReadonlyMap<string, number>): string[] {
  const here = players.filter((p) => p.connected);
  const out = here.filter((p) => !p.inPhoto);
  const may = out.length ? out : here.length ? here : players;
  const since = (p: Seated) => started.get(p.id) ?? 0;
  const start = players.indexOf(may.reduce((a, b) => (since(b) < since(a) ? b : a), may[0]!));
  const turned = [...players.slice(start), ...players.slice(0, start)];
  return [...turned.filter((p) => !p.inPhoto), ...turned.filter((p) => p.inPhoto)].map((p) => p.id);
}

/** The next slot whose player is connected, or null when none is left on this photo. */
export function nextSlot(order: string[], slot: number, laps: number, connected: IsConnected): number | null {
  for (let s = slot + 1; s < order.length * laps; s++) if (connected(order[s % order.length]!)) return s;
  return null;
}

/** The lap a slot belongs to, counted from 1. */
export function lapOf(slot: number, players: number): number {
  return players > 0 ? Math.max(1, Math.floor(slot / players) + 1) : 1;
}

/**
 * Turns until a player is up. `live`: the player at `slot` is up now, so they get 0 and whoever is next gets 1.
 * Not live: nobody is up, and the next connected player gets 1. null: no turn left on this photo.
 */
export function turnsUntilUp(
  order: string[],
  slot: number,
  laps: number,
  connected: IsConnected,
  playerId: string,
  live: boolean,
): number | null {
  if (live && slot >= 0 && order[slot % order.length] === playerId) return 0;
  let turns = 0;
  for (let s = nextSlot(order, slot, laps, connected); s !== null; s = nextSlot(order, s, laps, connected)) {
    turns++;
    if (order[s % order.length] === playerId) return turns;
  }
  return null;
}
