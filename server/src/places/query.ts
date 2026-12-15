/**
 * What a place typed says, read before any geocoder is asked: its words, its numbers, the house
 * number among them, and the area it ends on when a French person names one by its number (a
 * postcode, « 33700 », or a département, « 33 »): the geocoders read that as one more word, so the
 * search asks again without it, near that area.
 */
import { foldText } from '@unlease/core/services/search';
import type { PlacesRequest } from '@unlease/core/sync/places';
import { DEPARTEMENTS, departementOf } from './departements';

export interface Point {
  readonly lat: number;
  readonly lon: number;
}

export interface PlaceQuery {
  /** As typed, its spaces made one. */
  readonly text: string;
  /** Its words (folded: lower case, no accents), numbers apart. */
  readonly words: readonly string[];
  /** Its numbers (« 39 », « 12b », « 33700 »), folded. */
  readonly numbers: readonly string[];
  /** The number of a house: the one it starts with, else the first short one that names no area. */
  readonly houseNumber: string | null;
  /** The area it ends on, in France: a postcode or a département, and where it lies. */
  readonly area: { readonly token: string; readonly postcode: string | null; readonly point: Point } | null;
  /** What is typed without that area, to ask near it. */
  readonly withoutArea: string;
}

/** Folded words, split where a person would: spaces, commas, apostrophes, hyphens. */
export function wordsOf(value: string): string[] {
  return foldText(value)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

const isNumber = (word: string): boolean => /^\d+[a-z]{0,3}$/.test(word);

/** France with Corsica, a little of its neighbours with it. */
export function inFrance(point: Point | null): boolean {
  return !!point && point.lat >= 41.2 && point.lat <= 51.2 && point.lon >= -5.3 && point.lon <= 9.7;
}

/** Whether the search is likely French: its language, or where it is asked from. */
export function frenchSearch(request: PlacesRequest): boolean {
  return request.near ? inFrance(request.near) : request.lang === 'fr';
}

export function readQuery(request: PlacesRequest): PlaceQuery {
  const text = request.q.replace(/\s+/g, ' ').trim();
  const tokens = wordsOf(text);
  const words = tokens.filter(word => !isNumber(word));
  const numbers = tokens.filter(isNumber);
  // The area: the last token, after a word, a postcode or a département, when the search is French.
  let area: PlaceQuery['area'] = null;
  const last = tokens.at(-1);
  if (last && tokens.length > 1 && words.length > 0 && frenchSearch(request)) {
    const upper = last.toUpperCase();
    const departement = departementOf(last) ?? (/^(\d{2,3}|2[ab])$/i.test(last) && upper in DEPARTEMENTS && upper !== '20' ? upper : null);
    if (departement) {
      const [lat, lon] = DEPARTEMENTS[departement]!;
      area = { token: last, postcode: /^\d{5}$/.test(last) ? last : null, point: { lat, lon } };
    }
  }
  const first = tokens[0];
  const houseNumber = first && isNumber(first) && words.length > 0 ? first : (numbers.find(number => number !== area?.token && number.length <= 4) ?? null);
  const withoutArea = area ? text.replace(new RegExp(`[\\s,]*${area.token}\\s*$`, 'i'), '').trim() : text;
  return { text, words, numbers, houseNumber, area, withoutArea };
}

/** Kilometres between two points, on a round Earth. */
export function distanceKm(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12_742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
