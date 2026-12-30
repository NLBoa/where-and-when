import { expect, test } from 'vitest';
import { findPeople, likelyFirst, shortName } from '../client/src/phone/me.ts';
import { place, whyLast } from '../client/src/tv/order.ts';
import { demoState } from '../client/src/demo.ts';

const people = ['Dee Ana', 'Ben', 'Anaïs', 'Hannah', 'Cam'].map((name) => ({ id: name, name, faceUrl: '', photos: 1 }));
const find = (text: string) => findPeople(people, text).map((p) => p.name);

test('the search finds names without accents or capitals, the closest first', () => {
  expect(find('ANAI')).toEqual(['Anaïs']);
  expect(find('an')).toEqual(['Anaïs', 'Dee Ana', 'Hannah']);
  expect(find('  ')).toHaveLength(5);
  expect(find('zoe')).toEqual([]);
});
test('faces called what they typed as their name come first, and nobody is left out', () => {
  const names = (typed: string) => likelyFirst(people, typed).map((p) => p.name);
  expect(names('Cam')).toEqual(['Cam', 'Dee Ana', 'Ben', 'Anaïs', 'Hannah']);
  expect(names('Zoe')).toEqual(people.map((p) => p.name));
});
test('a first name goes in the name box when it fits', () => {
  expect(shortName('Cam Sample')).toBe('Cam');
  expect(shortName('Bartholomews Sample')).toBe('');
});
test('the TV says who goes when, and why someone goes last', () => {
  const g = demoState('tv-reveal-in-photo')!.game;
  expect(['cam', 'dee', 'ana', 'ben', 'gone'].map((id) => place(g, id))).toEqual(['1st', '2nd', '3rd, in photo', '4th, in photo', null]);
  expect(whyLast(g)).toBe('Ana and Ben are in the photo and go last');
  // With everyone in it, nobody was moved.
  const all = { ...g, inPhoto: [...g.order] };
  expect([place(all, 'ana'), whyLast(all)]).toEqual(['3rd', null]);
  const alone = { ...g, inPhoto: ['ana'], players: g.players.map((p) => (p.id === 'dee' ? { ...p, connected: false } : p)) };
  expect([place(alone, 'dee'), place(alone, 'ana'), whyLast(alone)]).toEqual([null, '2nd, in photo', 'Ana is in the photo and goes last']);
});
