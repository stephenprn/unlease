/**
 * Places found as they are typed (`GET /api/places`, `core/sync/places`), asked of the server with a
 * short pause after the last key, each answer kept for the page's life so typing back finds it again.
 * The search looks near where this browser's person picks places (`nearOf`): the points of the last
 * places picked, kept on the device for every web app (`<device>.placesNear`), never synced.
 */
import { getLocale } from '@unlease/core/i18n';
import { isPlacesResponse, nearOf, PLACE_QUERY_MIN, PLACES_PATH, placesQuery, readPlaces, readPoints, withPicked, type Place } from '@unlease/core/sync/places';

import { getDeviceName } from './env';
import type { ServerConfig } from './store/settings';
import { getJson } from './sync/transport';

const kept = new Map<string, readonly Place[]>();

const pointsKey = (): string => `${getDeviceName()}.placesNear`;

function readNear(): ReturnType<typeof nearOf> {
  try {
    return nearOf(readPoints(JSON.parse(localStorage.getItem(pointsKey()) ?? '[]')));
  } catch {
    return null;
  }
}

/** A place picked from the list: the next searches look near it, and near those before. */
export function rememberPicked(place: Place): void {
  if (place.lat === null || place.lon === null) return;
  try {
    const points = readPoints(JSON.parse(localStorage.getItem(pointsKey()) ?? '[]'));
    localStorage.setItem(pointsKey(), JSON.stringify(withPicked(points, place)));
  } catch {
    // Storage blocked: the search only looks nowhere in particular.
  }
}

const keyOf = (typed: string): string => {
  const near = readNear();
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
  const places = await getJson(config, `${PLACES_PATH}?${placesQuery({ q, lang: getLocale(), near: readNear() })}`, value => (isPlacesResponse(value) ? readPlaces(value) : null), signal);
  if (kept.size > 300) kept.delete(kept.keys().next().value!);
  kept.set(key, places);
  return places;
}
