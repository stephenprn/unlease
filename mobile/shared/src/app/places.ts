/**
 * Places found as they are typed (`GET /api/places`, `core/sync/places`), asked of the server; each
 * answer kept while the app runs, so typing back finds it again. The search looks near where this
 * phone's person picks places (`nearOf`): the points of the last places picked, kept in the app's
 * preferences (`placesNear`), never synced.
 */
import { getLocale } from '@unlease/core/i18n';
import { isPlacesResponse, nearOf, PLACE_QUERY_MIN, PLACES_PATH, placesQuery, readPlaces, readPoints, withPicked, type Place } from '@unlease/core/sync/places';

import { readPreferences, writePreference } from '@shared/data/repositories/stateRepository';
import type { ServerConfig } from './store/settingsStore';
import { getFromServer } from './sync/transport';

const kept = new Map<string, readonly Place[]>();
const POINTS_KEY = 'placesNear';

let points: ReturnType<typeof readPoints> | null = null;

function pointsNow(): ReturnType<typeof readPoints> {
  if (points === null) {
    try {
      points = readPoints(readPreferences()[POINTS_KEY]);
    } catch {
      points = [];
    }
  }
  return points;
}

/** A place picked from the list: the next searches look near it, and near those before. */
export function rememberPicked(place: Place): void {
  const next = withPicked(pointsNow(), place);
  if (next === points) return;
  points = next;
  try {
    writePreference(POINTS_KEY, next);
  } catch {
    // Kept for this run only.
  }
}

const keyOf = (typed: string): string => {
  const near = nearOf(pointsNow());
  return `${getLocale()}|${near ? `${near.lat},${near.lon}` : ''}|${typed.replace(/\s+/g, ' ').trim().toLowerCase()}`;
};

/** The places already found for what is typed; undefined until asked. */
export function placesFound(typed: string): readonly Place[] | undefined {
  return kept.get(keyOf(typed));
}

/** The places that answer what is typed (nothing under three letters). */
export async function findPlaces(config: ServerConfig, typed: string, signal?: AbortSignal): Promise<readonly Place[]> {
  const q = typed.replace(/\s+/g, ' ').trim();
  if (q.length < PLACE_QUERY_MIN) return [];
  const key = keyOf(q);
  const known = kept.get(key);
  if (known) return known;
  const near = nearOf(pointsNow());
  const places = await getFromServer(config, `${PLACES_PATH}?${placesQuery({ q, lang: getLocale(), near })}`, value => (isPlacesResponse(value) ? readPlaces(value) : null), signal, 12_000);
  if (kept.size > 300) kept.delete(kept.keys().next().value!);
  kept.set(key, places);
  return places;
}
