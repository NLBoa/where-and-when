import { describe, expect, it } from 'vitest';
import type { Answer } from '../server/contracts.ts';
import { createJudge } from '../server/judge/judge.ts';
import type { PlaceModel } from '../server/judge/types.ts';
import { Gazetteer } from '../server/places/gazetteer.ts';

const towns = Gazetteer.load();
const rome: Answer = { country: 'Italy', countryCode: 'IT', state: 'Lazio', city: 'Rome', lat: 41.89, lon: 12.51, year: 2019, month: 6 };
const placid: Answer = { country: 'United States', countryCode: 'US', state: 'New York', city: 'Lake Placid', lat: 44.28, lon: -73.98, year: 2021, month: 10 };
const newYork: Answer = { ...placid, city: 'New York City', lat: 40.71, lon: -74.01 };

/** Stands in for Apple's model, and remembers what it was asked. */
function fake(same: boolean | null) {
  const asked: string[] = [];
  const model: PlaceModel = {
    name: 'fake', ready: async () => {}, close: async () => {},
    same: async (_kind, typed) => { asked.push(typed); return same; },
  };
  return { asked, judge: createJudge(towns, model) };
}
const plain = fake(null).judge;
const verdict = async (place: string, city: string, answer: Answer, judge = plain) => {
  const v = await judge.judge({ place, city }, answer, answer.countryCode === 'US');
  return v.kind === 'judged' ? [v.place, v.city] : v.kind;
};

describe('without the model', () => {
  it.each([
    ['Italy', 'Roma', rome, ['exact', 'exact']],
    ['italia', 'rome', rome, ['exact', 'exact']],
    ['Itlay', 'Rmoe', rome, ['exact', 'exact']],
    ['Italy', 'Tivoli', rome, ['exact', 'close']],
    ['Italy', 'Vatican City', rome, ['exact', 'close']],
    ['Italy', 'Florence', rome, ['exact', 'wrong']],
    ['Italy', 'Paris', rome, ['exact', 'wrong']],
    ['Italy', 'Italy', rome, ['exact', 'wrong']],
    ['France', 'Rome', rome, ['wrong', 'exact']],
    ['Italy', '', rome, ['exact', null]],
    ['', 'Rome', rome, [null, 'exact']],
    ['Rome, Italy', 'Rome, Italy', rome, ['exact', 'exact']],
    ['Italy', 'Florence or Rome', rome, ['exact', 'wrong']],
    ['NY', 'Lake Plasid', placid, ['exact', 'exact']],
    ['New York, USA', 'Saranac Lake', placid, ['exact', 'close']],
    ['New York', 'NYC', newYork, ['exact', 'exact']],
    ['New York', 'New York', newYork, ['exact', 'exact']],
    ['Vermont', 'Lake Placid', placid, ['wrong', 'exact']],
    ['', 'Paris, France', rome, [null, 'wrong']],
    ['United States', '', placid, ['wrong', null]],
  ])('%s / %s', async (place, city, answer, expected) => {
    expect(await verdict(place, city, answer)).toEqual(expected);
  });

  it.each([
    ['Italy or France', '', rome], ['Italy, Spain', 'Rome', rome], ['Italy', 'Paris, France', rome], ['Vermont / New York', '', placid],
  ])('asks to pick one: %s / %s', async (place, city, answer) => {
    expect(await verdict(place, city, answer)).toBe('pick-one-country');
  });

  it('knows nicknames and old names', async () => {
    const at = (countryCode: string, city = 'Nowhere'): Answer => ({ ...rome, country: towns.countryName(countryCode), countryCode, state: null, city, lat: null, lon: null });
    expect(await verdict('Nippon', 'Edo', at('JP', 'Tokyo'))).toEqual(['exact', 'exact']);
    expect(await verdict('land of the rising sun', '', at('JP'))).toEqual(['exact', null]);
    expect(await verdict('nam', 'saigon', at('VN', 'Ho Chi Minh City'))).toEqual(['exact', 'exact']);
    expect(await verdict('the Empire State', 'the city that never sleeps', newYork)).toEqual(['exact', 'exact']);
    // Two letters from California's Golden State, but another state.
    expect(await verdict('garden state', '', { ...placid, state: 'California' })).toEqual(['wrong', null]);
  });

  it('counts a country that broke up for each one it became', async () => {
    const typed = async (countryCode: string) => (await verdict('Checoslovakia', '', { ...rome, countryCode }))[0];
    expect([await typed('CZ'), await typed('SK'), await typed('AT')]).toEqual(['exact', 'exact', 'wrong']);
  });

  it('says whether a near town lies in the right country or state', async () => {
    const within = async (city: string, answer: Answer) => { const v = await plain.judge({ place: '', city }, answer, answer.countryCode === 'US'); return v.kind === 'judged' && v.city === 'close' && !!v.cityInPlace; };
    expect([await within('Tivoli', rome), await within('Saranac Lake', placid), await within('Yonkers', newYork)]).toEqual([true, true, true]);
    expect([await within('Vatican City', rome), await within('Jersey City', newYork)]).toEqual([false, false]);
  });

  it('knows a country whose name holds "and"', async () => {
    const tobago = { ...rome, country: 'Trinidad and Tobago', countryCode: 'TT', city: 'Scarborough' };
    expect(await verdict('Trinidad and Tobago', '', tobago)).toEqual(['exact', null]);
  });
});

describe('with the model', () => {
  it('asks it only about names the list does not know', async () => {
    const { judge, asked } = fake(true);
    await verdict('Italy', 'Tivoli', rome, judge);
    expect(asked).toEqual([]);
    expect(await judge.judge({ place: 'Italy', city: 'where the pope lives' }, rome, false)).toEqual({ kind: 'judged', place: 'exact', city: 'exact', by: 'ai' });
    expect(asked).toEqual(['where the pope lives']);
  });

  it('never asks it about words that are not a place', async () => {
    const { judge, asked } = fake(true);
    expect(await verdict('Italy', 'same as the answer', rome, judge)).toEqual(['exact', 'wrong']);
    expect(asked).toEqual([]);
  });
});
