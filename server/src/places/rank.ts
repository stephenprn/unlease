/**
 * The places offered, from every geocoder's candidates: each scored on what was typed (every word
 * found, the name not much longer than what was typed, the house number and the postcode or
 * département typed), how near it lies to where the search is asked from (or the area typed), what
 * it is (a venue or an address before a hamlet or a bus stop) and how high its geocoder put it;
 * twins once. A house number OpenStreetMap does not hold is offered on its street, the street's
 * point standing in, so « 12 Hauptstraße » is never only « Hauptstraße ».
 */
import { placeDetail, type Place } from '@unlease/core/sync/places';
import { departementOf } from './departements';
import { distanceKm, wordsOf, type PlaceQuery, type Point } from './query';
import { numberedStreet, type Candidate, type PlaceKind } from './sources';

const KIND_PRIOR: Readonly<Record<PlaceKind, number>> = {
  venue: 0.3,
  station: 0.4,
  stop: -0.5,
  address: 0.3,
  street: 0.15,
  town: 0.5,
  locality: 0,
  region: 0.1,
};

const isNumber = (word: string): boolean => /^\d+[a-z]{0,3}$/.test(word);

/** At most one letter apart (one changed, added or left out), for words long enough to be mistyped. */
function oneApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

/** A word typed found in a place's word: its start, or, from five letters, its start mistyped by a letter (as Photon forgives). */
function found(typed: string, word: string): boolean {
  if (word.startsWith(typed)) return true;
  return typed.length >= 5 && (oneApart(typed, word.slice(0, typed.length)) || oneApart(typed, word.slice(0, typed.length + 1)) || oneApart(typed, word.slice(0, typed.length - 1)));
}

/** The share of the words typed a candidate holds. */
function coverageOf(candidate: Candidate, query: PlaceQuery): { readonly coverage: number; readonly missing: number } {
  const { place } = candidate;
  // A region or a country counts only typed whole: « hauts » is no « Hauts-de-France ».
  const whole = [place.region, place.country].map(wordsOf).filter(words => words.length > 0 && words.every(word => query.words.includes(word)));
  const all = [...wordsOf([place.name, place.street, candidate.streetName, place.city].join(' ')), ...whole.flat()];
  const missing = query.words.filter(word => !all.some(each => found(word, each))).length;
  return { coverage: query.words.length ? 1 - missing / query.words.length : 1, missing };
}

/** How well a candidate answers what was typed; higher is better. */
export function scoreCandidate(candidate: Candidate, query: PlaceQuery, bias: Point | null): number {
  const { place } = candidate;
  const nameWords = wordsOf(place.name).filter(word => !isNumber(word));
  // Every word typed is found at a word's start; one missing weighs.
  const { coverage, missing } = coverageOf(candidate, query);
  // How much of its name was typed: « La Croix Blanche » answers « la croix blanche » better than « Rue de la Croix Blanche ».
  const tight = nameWords.length ? nameWords.filter(each => query.words.some(word => found(word, each))).length / nameWords.length : 0;
  let numbers = 0;
  const postcode = place.postalCode.replace(/\s+/g, '').toLowerCase();
  const area = query.area;
  for (const number of query.numbers) {
    // A house of that number; less when the number is more likely the département typed.
    if (candidate.houseNumber && candidate.houseNumber === number) numbers += candidate.built ? 1.2 : area?.token === number && !area.postcode ? 0.8 : 2;
    else if (postcode && postcode === number) numbers += 1.5;
    else if (area?.token === number && postcode) {
      // The area typed: its département found counts (the postcode typed in full counts more, above), another one weighs.
      const departement = departementOf(postcode);
      const typed = area.postcode ? departementOf(area.postcode) : number.toUpperCase();
      numbers += departement === typed ? (area.postcode ? 0.3 : 1) : -0.5;
    } else if (number === query.houseNumber && candidate.houseNumber) numbers -= 1.5;
  }
  const from = query.area?.point ?? bias;
  const near = from && place.lat !== null && place.lon !== null ? 0.8 * Math.exp(-distanceKm(from, { lat: place.lat, lon: place.lon }) / 20) : 0;
  const prior = candidate.confidence !== null ? 1.5 * candidate.confidence : 1.5 * Math.max(0, 1 - candidate.order / 10);
  return 4 * coverage - 1.5 * missing + tight + numbers + near + KIND_PRIOR[candidate.kind] + prior;
}

/** The streets that may hold the house number typed, each with that number: when no candidate already is that house. */
export function builtAddresses(candidates: readonly Candidate[], query: PlaceQuery): Candidate[] {
  const number = query.houseNumber;
  if (!number) return [];
  const fold = (value: string): string => wordsOf(value).join(' ');
  const houses = new Set(candidates.filter(each => each.houseNumber === number).map(each => `${fold(each.streetName)}|${fold(each.place.city)}`));
  const built: Candidate[] = [];
  const seen = new Set<string>();
  for (const street of candidates) {
    if (street.kind !== 'street' || built.length >= 3) continue;
    const name = street.streetName || street.place.name;
    const key = `${fold(name)}|${fold(street.place.city)}`;
    if (houses.has(key) || seen.has(key)) continue;
    seen.add(key);
    const line = numberedStreet(name, number, street.countryCode);
    const { postalCode, city, region, country } = street.place;
    const town = [postalCode, city].filter(Boolean).join(' ');
    const place: Place = { ...street.place, label: [line, town].filter(Boolean).join(', '), name: line, detail: placeDetail({ postalCode, city, region, country }, line), street: line };
    built.push({ ...street, place, kind: 'address', houseNumber: number, streetName: name, built: true });
  }
  return built;
}

/** The places to offer, best first, each once. */
export function rankPlaces(lists: readonly (readonly Candidate[])[], query: PlaceQuery, bias: Point | null, limit: number): Place[] {
  const all = lists.flat();
  // What holds half the words typed or fewer is offered only when nothing holds more.
  const covered = all.filter(candidate => coverageOf(candidate, query).coverage > 0.5);
  const candidates = covered.length > 0 ? covered : all;
  const scored = [...candidates, ...builtAddresses(candidates, query)].map(candidate => ({ candidate, score: scoreCandidate(candidate, query, bias) }));
  scored.sort((a, b) => b.score - a.score);
  const places: Place[] = [];
  const seen = new Set<string>();
  for (const { candidate } of scored) {
    const { place } = candidate;
    // Twins: the same line, or the same name and detail (a street's pieces, a town and its boundary).
    const keys = [wordsOf(place.label).join(' '), `${wordsOf(place.name).join(' ')}|${wordsOf(place.detail).join(' ')}`];
    if (keys.some(key => seen.has(key))) continue;
    keys.forEach(key => seen.add(key));
    places.push(place);
    if (places.length >= limit) break;
  }
  return places;
}
