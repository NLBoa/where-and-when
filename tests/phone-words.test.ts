import { expect, test } from 'vitest';
import { demoState } from '../client/src/demo.ts';
import { shiftFor } from '../client/src/phone/Clock.tsx';
import { headline, list, news, nextTurn, whoGot, boxNote, tidyCode } from '../client/src/phone/words.ts';

const at = (name: string) => demoState(name)!;

test('a thief and the player they robbed each see it their way', () => {
  const { game } = at('phone-waiting');
  expect(news(game, 'cam')).toEqual({ loud: true, title: 'You stole 100 from Ana!', more: 'Rome is right: +300, plus the steal' });
  expect(news(game, 'ana')).toMatchObject({ loud: true, title: 'Cam stole 100 from you!' });
  expect(news(game, 'ben')).toEqual({ loud: false, title: 'Cam: Rome is right' });
});
test('two parts stolen from one player are added up', () => {
  const { game } = at('phone-waiting');
  game.result!.steals.push({ from: 'ana', part: 'year', points: 50 });
  expect(news(game, 'ana')!.title).toBe('Cam stole 150 from you!');
  expect(news(game, 'cam')!.title).toBe('You stole 150 from Ana!');
});
test('nobody is named as up while the photo shrinks', () => {
  const { game } = at('phone-turn');
  expect(headline({ ...game, turn: null, result: null }, 'cam').text).toBe('Get ready…');
});
test('turns left', () => {
  const { game, you } = at('phone-waiting');
  expect(nextTurn(game, you!)).toBe("You're up again in 3 turns.");
  expect(nextTurn(game, { ...you!, turnsUntilUp: 1 })).toBe("You're up next!");
  expect(nextTurn(game, { ...you!, turnsUntilUp: null })).toBe('No more turns for you on this photo.');
  const late = at('phone-late');
  expect(nextTurn(late.game, late.you!)).toBe('You play from the next photo.');
});
test('open parts and lists', () => {
  const { game } = at('phone-waiting');
  expect(game.parts.map((p) => boxNote(game, p))).toEqual(['Ana got it', 'Cam got it', 'close, open', 'still open']);
  expect(whoGot(game, { ...game.parts[0]!, by: null })).toBe('came with the city');
  expect(list(['a', 'b', 'c'])).toBe('a, b and c');
});
test('from the second lap a box says it has a hint, and a close one gives it there', () => {
  const { game } = at('phone-waiting-hints-close');
  expect(game.parts.map((p) => boxNote(game, p))).toEqual(['hint', 'L, 10 letters', 'hint', '1 month off']);
});
test('the end: alone, shared and beaten', () => {
  const { game } = at('phone-won');
  expect(headline(game, 'cam').green).toBe('You win!');
  expect(headline(game, 'ana').text).toBe('You came 2nd');
  expect(news(game, 'ana')!.title).toBe('Cam wins with 2,150.');
  game.winner!.winnerIds = ['cam', 'ana'];
  expect(headline(game, 'ana').green).toBe('You share the win!');
});

test('a guess being judged is no longer someone being up', () => {
  const { game } = at('phone-waiting-judging');
  expect(headline(game, 'ben')).toEqual({ green: 'Cam', text: ' guessed' });
});
test('the clock follows what is seen of the page, and stays put otherwise', () => {
  expect(shiftFor(0, 0, 1)).toBe(0);
  expect(shiftFor(0, 40, 1)).toBe(0);
  expect(shiftFor(-30, 0, 1)).toBe(0);
  expect(shiftFor(240, 40, .5)).toBe(400);
});

test('takes a pasted room code with spaces around it', () => {
  expect(tidyCode(' snow ')).toBe('SNOW');
  expect(tidyCode('SNOWY')).toBe('SNOW');
});
