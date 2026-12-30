import { describe, expect, it } from 'vitest';
import { Gazetteer } from '../server/places/gazetteer.ts';
import { createPlaces } from '../server/places/suggest.ts';

const towns = Gazetteer.load();
const { suggest } = createPlaces(towns);
const first = (text: string, near?: { country?: string; region?: string }) => towns.named(text, near)[0]?.town.name;

describe('town list', () => {
  it('knows countries in other languages, but not everyday words', () => {
    expect(['Italia', 'Deutschland', 'Holland', 'U.S.A.', 'the Netherlands', 'IT'].map((t) => towns.country(t)))
      .toEqual(['IT', 'DE', 'NL', 'US', 'NL', 'IT']);
    expect(['it', 'in', 'CA', 'EU', 'Lisbon'].map((t) => towns.country(t))).toEqual(Array(5).fill(undefined));
    expect(towns.countryLike('Grmany')[0]).toBe('DE');
  });

  it('knows states by name, postal code and nickname', () => {
    expect(['new york', 'ny', 'D.C.', 'Washington, DC', 'Ontario'].map((t) => towns.state(t)))
      .toEqual(['New York', 'New York', 'District of Columbia', 'District of Columbia', undefined]);
    expect(towns.stateLike('Pensylvania')).toEqual(['Pennsylvania']);
  });

  it('finds towns by nickname, other language and plain letters', () => {
    expect(['New York', 'NYC', 'Philly', 'Lisboa', 'sao paulo'].map((t) => first(t)))
      .toEqual(['New York City', 'New York City', 'Philadelphia', 'Lisbon', 'São Paulo']);
    expect(first('Roma', { country: 'IT' })).toBe('Rome');
    expect(first('LA', { country: 'US' })).toBe('Los Angeles');
    // Nola in Italy is a real town, so it comes before the nickname.
    expect(towns.named('Nola')[0]).toMatchObject({ own: true });
    expect(first('Nola', { country: 'US' })).toBe('New Orleans');
  });

  it('keeps small towns, and the area they are in', () => {
    expect(towns.named('Lake Placid', { country: 'US', region: 'New York' }))
      .toMatchObject([{ own: true, town: { region: 'New York', lat: 44.2796, lon: -73.982 } }]);
    expect(first('Saranac Lake')).toBe('Saranac Lake');
    expect(towns.named('Lake Placid', { country: 'FR' })).toEqual([]);
  });

  it('forgives slips, even in the first letter', () => {
    expect(towns.like('Lisbno')[0]).toMatchObject({ slips: 1, town: { name: 'Lisbon', country: 'PT' } });
    expect(towns.like('Warseille', { country: 'FR' })[0]?.town.name).toBe('Marseille');
    expect(towns.like('Sarnac Lake', { country: 'US', region: 'New York' }).map((t) => t.town.name)).toEqual(['Saranac Lake']);
    expect(towns.like('Rme')).toEqual([]);
  });
});

describe('suggestions', () => {
  it('puts names that start this way first, then other names', () => {
    expect(suggest('country', 'ital')[0]).toBe('Italy');
    expect(suggest('country', 'holl')[0]).toBe('Netherlands');
    expect(suggest('state', 'new')).toEqual(['New York', 'New Jersey', 'New Mexico', 'New Hampshire']);
    expect(suggest('city', 'st')).toContain('Stockholm');
    expect(suggest('city', 'nyc')).toEqual(['New York City']);
  });

  it('looks in the country or state typed so far, misspelled or not', () => {
    expect(suggest('city', 'lake pl', 'New York')[0]).toBe('Lake Placid');
    expect(suggest('city', 'marsiel', 'Frnace')[0]).toBe('Marseille');
    expect(suggest('city', 'tokyo', 'France')[0]).toBe('Tokyo');
    expect(suggest('city', 'lisb', 'zzzzz')[0]).toBe('Lisbon');
  });

  it('gives at most six, without repeats, and nothing for empty or endless text', () => {
    const names = suggest('city', 's');
    expect(names).toHaveLength(6);
    expect(new Set(names).size).toBe(6);
    expect(suggest('city', ' ')).toEqual([]);
    expect(suggest('city', 'a'.repeat(61))).toEqual([]);
  });
});
