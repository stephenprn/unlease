/**
 * Searches as people type them, with the place they expect (`first`: the top row's name and
 * detail, or `among`: one of the rows), answered from the geocoders' real answers kept in
 * `fixtures/places.json` (recorded slowly, by hand, from komoot's Photon and IGN's registry).
 */
import type { PlacesRequest } from '@unlease/core/sync/places';

export interface QualityCase {
  readonly q: string;
  readonly lang: PlacesRequest['lang'];
  readonly near: PlacesRequest['near'];
  /** « name — detail » of the first place offered. */
  readonly first: string;
  /** Others that must be offered too. */
  readonly among?: readonly string[];
}

const NANTES = { lat: 47.22, lon: -1.55 };
const LYON = { lat: 45.76, lon: 4.84 };
const PARIS = { lat: 48.86, lon: 2.35 };
const BERLIN = { lat: 52.52, lon: 13.4 };

export const CASES: readonly QualityCase[] = [
  // A house OpenStreetMap lacks on a street it holds, the registry holds.
  { q: '7 Grande Rue 52200', lang: 'fr', near: null, first: '7 Grande Rue — 52200 Humes-Jorquenay, France' },
  // A venue named with its département's number, before hamlets and streets of the same name.
  { q: 'La Cigale 44', lang: 'fr', near: null, first: 'La Cigale — 44003 Nantes, France' },
  { q: 'la cigale nantes', lang: 'fr', near: null, first: 'La Cigale — 44003 Nantes, France' },
  { q: 'la cigale', lang: 'fr', near: NANTES, first: 'La Cigale — 44003 Nantes, France' },
  { q: 'Chez Paul 69', lang: 'fr', near: null, first: 'Chez Paul — 69001 Lyon, France' },
  // A house number around where one searches from.
  { q: '27 rue des hauts pavés', lang: 'fr', near: NANTES, first: '27 Rue des Hauts Pavés — 44000 Nantes, France' },
  // What is famous wins from far away.
  { q: 'tour eiffel', lang: 'fr', near: LYON, first: 'Tour Eiffel — 75007 Paris, France' },
  { q: 'lyon', lang: 'fr', near: NANTES, first: 'Lyon — Auvergne-Rhône-Alpes, France' },
  // Photon holds the station by its entrances' names.
  { q: 'gare part-dieu', lang: 'fr', near: LYON, first: 'Gare Part-Dieu - Vivier Merle — 69003 Lyon, France' },
  { q: 'rue de la paix paris', lang: 'fr', near: PARIS, first: 'Rue de la Paix — 75002 Paris, France' },
  { q: '10 downing street', lang: 'en', near: null, first: '10 Downing Street — SW1A 2AA London, United Kingdom' },
  // A number on a street the map holds without it.
  { q: 'Hauptstraße 12 Berlin', lang: 'en', near: BERLIN, first: 'Hauptstraße 12 — 12159 Berlin, Germany' },
  { q: '1600 amphitheatre parkway', lang: 'en', near: null, first: '1600 Amphitheatre Parkway — 94043 Mountain View, United States' },
];
