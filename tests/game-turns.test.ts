import { describe, expect, it } from 'vitest';
import { lapOf, nextSlot, turnOrder, turnsUntilUp } from '../server/game/turns.ts';
import { winnerView } from '../server/game/winner.ts';

const order = ['ana', 'ben', 'cam'];
const without = (...dropped: string[]) => (id: string) => !dropped.includes(id);
/** Every slot played on a photo. */
const play = (connected: (id: string) => boolean) => {
  const slots: number[] = [];
  for (let s = nextSlot(order, -1, 2, connected); s !== null; s = nextSlot(order, s, 2, connected)) slots.push(s);
  return slots;
};

describe('turn order', () => {
  const list = (dropped: string[], inPhoto: string[] = []) => order.map((id) => ({ id, connected: !dropped.includes(id), inPhoto: inPhoto.includes(id) }));
  const none = new Map<string, number>();
  /** Plays photo after photo, each with these players in it, and gives everyone's order. */
  const night = (photos: string[][]) => {
    const started = new Map<string, number>();
    return photos.map((inPhoto, i) => { const o = turnOrder(list([], inPhoto), started); started.set(o[0]!, i + 1); return o.map((id) => id[0]).join(''); });
  };
  it('moves the first turn on by one, and wraps', () => {
    expect(night([[], [], [], []])).toEqual(['abc', 'bca', 'cab', 'abc']);
  });
  it('puts whoever is in the photo last, in their normal order', () => {
    expect(turnOrder(list([], ['ana']), none)).toEqual(['ben', 'cam', 'ana']);
    expect(turnOrder(list([], ['ana', 'ben']), none)).toEqual(['cam', 'ana', 'ben']);
    expect(turnOrder(list([], order), none)).toEqual(['ana', 'ben', 'cam']);
  });
  it('gives a player who missed their start the next photo they aren’t in', () => {
    expect(night([['ana'], [], [], []])).toEqual(['bca', 'abc', 'cab', 'bca']);
    // Ana is in every photo, so the others take turns starting.
    expect(night([['ana'], ['ana'], ['ana'], []])).toEqual(['bca', 'cba', 'bca', 'abc']);
  });
  it('never starts with a dropped player, but keeps them in', () => {
    expect(turnOrder(list(['ben']), new Map([['ana', 1]]))).toEqual(['cam', 'ana', 'ben']);
    expect(turnOrder(list(['ana']), none)).toEqual(['ben', 'cam', 'ana']);
    // Only people in the photo are here: Ben would go before them if he came back.
    expect(turnOrder(list(['ben'], ['ana', 'cam']), new Map([['ana', 1]]))).toEqual(['ben', 'cam', 'ana']);
  });
  it('copes with nobody connected and no players', () => {
    expect(turnOrder(list(order), new Map([['ana', 1]]))).toEqual(['ben', 'cam', 'ana']);
    expect(turnOrder([], none)).toEqual([]);
  });
});

describe('turns', () => {
  it('gives everyone two laps', () => {
    expect(play(without())).toEqual([0, 1, 2, 3, 4, 5]);
    expect([-1, 0, 2, 3, 5].map((s) => lapOf(s, 3))).toEqual([1, 1, 1, 2, 2]);
  });
  it('skips a dropped player in the middle', () => {
    expect(play(without('ben'))).toEqual([0, 2, 3, 5]);
    expect(turnsUntilUp(order, 0, 2, without('ben'), 'cam', true)).toBe(1);
    expect(turnsUntilUp(order, 0, 2, without('ben'), 'ben', true)).toBeNull();
  });
  it('gives a player who is back in lap 2 their turn', () => {
    expect(nextSlot(order, 0, 2, without('ben'))).toBe(2);
    expect(nextSlot(order, 3, 2, without())).toBe(4);
    expect(turnsUntilUp(order, 2, 2, without(), 'ben', true)).toBe(2);
  });
  it('lets the only connected player take both laps', () => {
    expect(play(without('ana', 'cam'))).toEqual([1, 4]);
    expect(turnsUntilUp(order, 1, 2, without('ana', 'cam'), 'ben', false)).toBe(1);
  });
  it('has no turns when nobody is connected', () => {
    expect(play(without(...order))).toEqual([]);
    expect(turnsUntilUp(order, -1, 2, without(...order), 'ana', false)).toBeNull();
  });
  it('counts turns until up, live or between turns', () => {
    const until = (slot: number, live: boolean) => order.map((id) => turnsUntilUp(order, slot, 2, without(), id, live));
    expect(until(-1, false)).toEqual([1, 2, 3]);
    expect(until(0, true)).toEqual([0, 1, 2]);
    expect(until(0, false)).toEqual([3, 1, 2]);
    expect(until(4, true)).toEqual([null, 0, 1]);
    expect(turnsUntilUp(order, 0, 2, without('ana'), 'ana', true)).toBe(0); // dropped during their own turn
    expect(turnsUntilUp(order, 0, 2, without(), 'gone', true)).toBeNull();
  });
});

describe('winner', () => {
  const players = [{ id: 'ana', name: 'Ana', score: 900 }, { id: 'ben', name: 'Ben', score: 2000 }, { id: 'cam', name: 'Cam', score: 2000 }];
  it('shares the top rank on a tie, in joining order', () => {
    const view = winnerView(players, [], []);
    expect(view.winnerIds).toEqual(['ben', 'cam']);
    expect(view.ranking).toEqual([{ playerId: 'ben', rank: 1 }, { playerId: 'cam', rank: 1 }, { playerId: 'ana', rank: 3 }]);
    expect(view.highlights).toEqual([]);
  });
  it('picks the first of the best feats', () => {
    const view = winnerView(players,
      [{ playerId: 'cam', points: 100, from: 'ana' }, { playerId: 'ben', points: 100, from: 'cam' }],
      [{ playerId: 'ben', points: 300 }, { playerId: 'ana', points: 1000 }]);
    expect(view.highlights).toEqual([
      { title: 'Biggest steal', text: 'Cam took 100 from Ana' },
      { title: 'Best single guess', text: 'Ana, 1,000 points' },
    ]);
  });
  it('leaves out feats of players who left, and feats worth nothing', () => {
    const view = winnerView(players, [{ playerId: 'cam', points: 100, from: 'gone' }], [{ playerId: 'gone', points: 700 }, { playerId: 'ana', points: 0 }]);
    expect(view.highlights).toEqual([]);
  });
});
