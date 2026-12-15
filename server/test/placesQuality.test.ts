/**
 * The place search on real answers: komoot's Photon and IGN's address registry, as they answered
 * these searches (`fixtures/places.json`), ranked as the server ranks them (`placesQuality.cases.ts`).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlaceFinder } from '../src/places/finder';
import { CASES } from './placesQuality.cases';

const answers = JSON.parse(readFileSync(new URL('./fixtures/places.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const recorded: typeof fetch = async input => {
  const url = String(input);
  if (!(url in answers)) throw new Error(`No answer kept for ${url}`);
  return new Response(JSON.stringify(answers[url]), { status: 200 });
};

describe('the place search on real answers', () => {
  const finder = new PlaceFinder({ photon: 'https://photon.komoot.io', registry: 'https://data.geopf.fr/geocodage' }, Date.now, recorded);
  for (const each of CASES) {
    it(`« ${each.q} »${each.near ? ' near where one searches' : ''} offers ${each.first} first`, async () => {
      const { places } = await finder.find({ q: each.q, lang: each.lang, near: each.near });
      const rows = places.map(place => `${place.name} — ${place.detail}`);
      expect(rows[0]).toBe(each.first);
      for (const other of each.among ?? []) expect(rows).toContain(other);
      // Each row once.
      expect(new Set(rows).size).toBe(rows.length);
    });
  }
});
