import { describe, expect, it } from 'vitest';
import type { GuessInput } from '../shared/types.ts';
import type { Answer } from '../server/contracts.ts';
import type { Board, PlaceCall } from '../server/game/types.ts';
import { answerTitle, cleanGuess, fillSolved, formatGuess, newBoard, rightValue, scoreGuess, solved } from '../server/game/score.ts';

const rome: Answer = { country: 'Italy', countryCode: 'IT', state: 'Lazio', city: 'Rome', lat: null, lon: null, year: 2019, month: 6 };
const lake: Answer = { country: 'United States', countryCode: 'US', state: 'New York', city: 'Lake Placid', lat: null, lon: null, year: 2021, month: 10 };
const g = (place = '', city = '', year: number | null = null, month: number | null = null): GuessInput => ({ place, city, year, month });
const play = (board: Board, who: string, guess: GuessInput, place: PlaceCall['place'], city: PlaceCall['city'] = null, a = rome, home = false) =>
  scoreGuess(board, who, guess, { place, city }, a, home, id => id);

const ana = () => play(newBoard(), 'Ana', g('Italy', 'Tivoli'), 'exact', 'close');

describe('scoreGuess', () => {
  it('plays the spec example: close city, close year, then a steal', () => {
    const one = ana();
    expect(one).toMatchObject({ kind: 'correct', text: 'Italy is right', gained: 200, steals: [], bonus: 0 });
    expect(one.board.city).toEqual({ state: 'close', value: 'Tivoli', by: 'Ana', hint: null });
    const two = play(one.board, 'Ben', g('Italy', 'Florence', 2018), 'exact', 'wrong');
    expect(two).toMatchObject({ kind: 'close', text: '2018 is close', gained: 50, parts: [{ key: 'year', verdict: 'close', points: 50 }] });
    const three = play(two.board, 'Cam', g('Italy', 'Rome'), 'exact', 'exact');
    expect(three).toMatchObject({
      kind: 'steal', text: 'Rome is right', gained: 400,
      steals: [{ from: 'Ana', part: 'city', points: 100 }], parts: [{ key: 'city', verdict: 'exact', points: 300 }],
    });
    expect(three.board.city).toEqual({ state: 'solved', value: 'Rome', by: 'Cam', hint: null });
    expect(three.board.year.by).toBe('Ben');
  });

  it('pays 1,000 for a perfect first guess, and no bonus once something is solved', () => {
    const all = g('Italy', 'Rome', 2019, 6), perfect = play(newBoard(), 'Ana', all, 'exact', 'exact');
    expect(perfect).toMatchObject({ kind: 'correct', text: 'Perfect guess!', gained: 1000, bonus: 100 });
    expect(solved(perfect.board)).toBe(true);
    const italy = play(newBoard(), 'Ana', g('Italy'), 'exact');
    expect(play(italy.board, 'Ben', all, 'exact', 'exact')).toMatchObject({ gained: 800, bonus: 0, text: 'Rome and June are right' });
  });

  it('scores each right box by itself, in any order', () => {
    const month = play(newBoard(), 'Ana', g('', '', null, 6), null);
    expect(month).toMatchObject({ kind: 'correct', text: 'June is right', gained: 300, bonus: 0 });
    const year = play(month.board, 'Ben', g('Spain', '', 2019), 'wrong');
    expect(year).toMatchObject({ text: '2019 is right', gained: 200 });
    expect(year.board.place).toEqual({ state: 'open', value: null, by: null, hint: null });
    expect(play(year.board, 'Cam', g('Italy'), 'exact')).toMatchObject({ gained: 100, parts: [{ key: 'place' }] });
  });

  it('gives the country to whoever names the city, unless they named a wrong one', () => {
    const blank = play(newBoard(), 'Ana', g('', 'Rome'), null, 'exact');
    expect(blank).toMatchObject({ gained: 400, text: 'Rome and Italy are right' });
    expect(blank.board.place).toMatchObject({ state: 'solved', value: 'Italy', by: 'Ana' });
    const wrong = play(newBoard(), 'Ana', g('Spain', 'Rome'), 'wrong', 'exact');
    expect(wrong).toMatchObject({ gained: 300, text: 'Rome is right', parts: [{ key: 'city' }] });
    expect(wrong.board.place).toEqual({ state: 'solved', value: 'Italy', by: null, hint: null });
    // Nobody is paid for Italy after that.
    expect(play(wrong.board, 'Ben', g('Italy'), 'exact')).toMatchObject({ gained: 0, parts: [] });
    expect(play(newBoard(), 'Ana', g('', 'Rome', 2019, 6), null, 'exact').gained).toBe(1000);
    expect(play(newBoard(), 'Ana', g('Spain', 'Rome', 2019, 6), 'wrong', 'exact')).toMatchObject({ gained: 800, bonus: 0 });
  });

  it('does the same for a near town, but only one in the right country', () => {
    const near = (cityInPlace: boolean, place = '') => scoreGuess(newBoard(), 'Ana', g(place, 'Tivoli'), { place: place ? 'wrong' : null, city: 'close', cityInPlace }, rome, false, id => id);
    expect(near(true)).toMatchObject({ gained: 200, board: { place: { state: 'solved', by: 'Ana' }, city: { state: 'close' } } });
    expect(near(true, 'Spain')).toMatchObject({ gained: 100, board: { place: { state: 'solved', by: null } } });
    expect(near(false)).toMatchObject({ gained: 100, board: { place: { state: 'open' }, city: { state: 'close' } } });
  });

  it('keeps a hint on a box until it is solved', () => {
    const board = newBoard();
    board.year.hint = 'after 2010'; board.month.hint = 'summer';
    const { board: after } = play(board, 'Ana', g('', '', 2018, 6), null);
    expect(after.year).toEqual({ state: 'close', value: '2018', by: 'Ana', hint: 'after 2010' });
    expect(after.month.hint).toBeNull();
  });

  it('says so in short when all four boxes are wrong', () => {
    expect(play(newBoard(), 'Ana', g('Spain', 'Oslo', 1990, 1), 'wrong', 'wrong')).toMatchObject({ kind: 'wrong', text: 'None of that is right', gained: 0 });
  });

  it('pays nothing for a second close guess, and the holder stays', () => {
    const { board } = ana(), second = play(board, 'Ben', g('', 'Ostia'), null, 'close');
    expect(second).toMatchObject({ kind: 'close', text: 'Close, but Ana has it already', gained: 0, parts: [] });
    expect(second.board).toEqual(board);
  });

  it('pays only the difference for improving your own close part', () => {
    expect(play(ana().board, 'Ana', g('', 'Rome'), null, 'exact'))
      .toMatchObject({ kind: 'correct', gained: 200, steals: [], parts: [{ key: 'city', verdict: 'exact', points: 200 }] });
  });

  it('treats December and January as neighbours', () => {
    const jan = { ...rome, month: 1 }, dec = { ...rome, month: 12 };
    expect(play(newBoard(), 'Ana', g('Italy', '', null, 12), 'exact', null, jan).board.month).toEqual({ state: 'close', value: 'December', by: 'Ana', hint: null });
    expect(play(newBoard(), 'Ana', g('Italy', '', null, 1), 'exact', null, dec).gained).toBe(200);
    expect(play(newBoard(), 'Ana', g('Italy', '', null, 11), 'exact', null, jan).gained).toBe(100);
  });

  it('never takes or pays a solved part again', () => {
    const { board } = play(newBoard(), 'Ana', g('Italy', 'Rome'), 'exact', 'exact');
    const again = play(board, 'Ben', g('Spain', 'Rome', 2010), 'wrong', 'exact');
    expect(again).toMatchObject({ kind: 'wrong', text: 'Not 2010', gained: 0, steals: [], parts: [] });
    expect(again.board).toEqual(board);
  });

  it('names what missed once the country is known', () => {
    const { board } = play(newBoard(), 'Ana', g('Italy'), 'exact');
    expect(play(board, 'Ben', g('', 'Florence', 2010), null, 'wrong').text).toBe('Not Florence or 2010');
  });

  it('uses the state for a home photo', () => {
    const r = play(newBoard(), 'Ana', g('NY', 'Saranac Lake'), 'exact', 'close', lake, true);
    expect(r).toMatchObject({ text: 'New York is right', gained: 200 });
    expect(r.board.place.value).toBe('New York');
    expect(answerTitle(lake, true)).toBe('Lake Placid, New York · October 2021');
    expect(rightValue('place', lake, false)).toBe('United States');
  });

  it('leaves the old board alone', () => {
    const { board } = ana(), before = structuredClone(board);
    const { board: after } = play(board, 'Cam', g('', 'Rome', 2018, 6), null, 'exact');
    expect(board).toEqual(before);
    expect(after).not.toEqual(before);
  });
});

describe('guess text', () => {
  it('cleans hostile input', () => {
    const bad = (v: unknown) => cleanGuess(v as GuessInput);
    expect(bad({ place: ' New\u0000\n\t York ', city: 'x'.repeat(500), year: 2019, month: 6, extra: 1 })).toEqual(g('New York', 'x'.repeat(60), 2019, 6));
    expect(bad({ place: { a: 1 }, city: 7, year: '2019', month: 6.5 })).toEqual(g());
    expect(bad({ place: 'a\u202Eb', year: 1799, month: 13 })).toEqual(g('a b'));
    expect(bad({ year: NaN, month: 0 })).toEqual(g());
    expect(bad(null)).toEqual(g());
  });

  it('writes guesses and answers', () => {
    expect([g('Italy', 'Rome', 2019, 6), g('Italy', '', 2018), g('', '', null, 6), g()].map(formatGuess))
      .toEqual(['Italy, Rome, June 2019', 'Italy, 2018', 'June', '']);
    expect(answerTitle(rome, false)).toBe('Rome, Italy · June 2019');
    expect(fillSolved(g('Spain', 'Oslo', 2018), ana().board, rome, false)).toEqual(g('Italy', 'Oslo', 2018));
  });
});
