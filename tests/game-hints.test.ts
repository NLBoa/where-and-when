import { describe, expect, it } from 'vitest';
import type { Answer } from '../server/contracts.ts';
import { hintFor, withHints } from '../server/game/hints.ts';
import { newBoard } from '../server/game/score.ts';
import type { PartState } from '../server/game/types.ts';
import { Gazetteer } from '../server/places/gazetteer.ts';
import { MONTHS } from '../shared/rules.ts';

const rome: Answer = { country: 'Italy', countryCode: 'IT', state: 'Lazio', city: 'Rome', lat: 41.9, lon: 12.5, year: 2019, month: 6 };
const open: PartState = { state: 'open', value: null, by: null, hint: null };
const close = (value: string): PartState => ({ state: 'close', value, by: 'Ana', hint: null });
const hint = (key: 'place' | 'city' | 'year' | 'month', more: Partial<Answer> = {}, part = open, home = false) => hintFor(key, part, { ...rome, ...more }, home, 2026);

describe('hints', () => {
  it('narrows each box down without solving it', () => {
    expect((['place', 'city', 'year', 'month'] as const).map((k) => hint(k))).toEqual(['Southern Europe', 'R, 4 letters', '2010-2019', 'Apr to Jun']);
    expect(hint('city', { city: 'New York City' })).toBe('N, 11 letters');
    expect(hint('city', { city: 'Évora' })).toBe('É, 5 letters');
    expect(hint('city', { city: 'Å' })).toBe('a very short name');
    expect([hint('year', { year: 2026 }), hint('year', { year: 2020 }), hint('year', { year: 1999 })]).toEqual(['since 2020', 'since 2020', '1990-1999']);
  });

  it('adds nothing to a close year or month, where it could pick one of the two that are left', () => {
    expect(hint('year', { year: 2020 }, close('2019'))).toBe('1 year off');
    expect(hint('month', { month: 7 }, close('June'))).toBe('1 month off');
    expect(hint('city', {}, close('Tivoli'))).toBe('R, 4 letters');
  });

  it('has a region for every country and state, never the name itself, and short enough for its box', () => {
    const towns = Gazetteer.load();
    const missing: string[] = [];
    const check = (id: string, name: string, text: string) => {
      if (text.startsWith('starts with')) missing.push(id);
      expect(text.length, name).toBeLessThanOrEqual(15);
      expect(text).not.toContain(name);
    };
    for (const c of towns.countries) check(c.id, c.name, hint('place', { country: c.name, countryCode: c.id }));
    for (const s of towns.states) check(s.id, s.name, hint('place', { country: 'United States of America', countryCode: 'US', state: s.name }, open, true));
    // Antarctica's region would be the answer, and nobody lives on the other two. By code, because Node versions spell names differently.
    expect(missing.sort()).toEqual(['AQ', 'GS', 'TF']);
    for (let m = 1; m <= 12; m++) expect(MONTHS.some((name) => hint('month', { month: m }).includes(name))).toBe(false);
  });

  it('leaves solved boxes and earlier hints alone, and the board it was given', () => {
    const board = newBoard();
    board.place = { state: 'solved', value: 'Italy', by: 'Ana', hint: null };
    board.year = { ...open, hint: 'first' };
    const next = withHints(board, rome, false, 2026);
    expect(next.place.hint).toBeNull();
    expect([next.city.hint, next.year.hint, next.month.hint]).toEqual(['R, 4 letters', 'first', 'Apr to Jun']);
    expect(board.city.hint).toBeNull();
  });
});
