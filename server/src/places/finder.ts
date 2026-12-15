/**
 * Places found as they are typed (`GET /api/places`, `core/sync/places`), for an event's place and a
 * contact's address. The server asks, so no device talks to a geocoder: Photon (komoot's, on
 * OpenStreetMap's data, no key; or one's own, from `UNLEASE_PLACES_URL`, which may be on the LAN:
 * its address is the server's own setting, never a device's, so the guarded reader is not needed)
 * near where the device searches from, and, for a French search, France's address registry
 * (`UNLEASE_PLACES_FR_URL`), which holds the house numbers OpenStreetMap lacks. A search ending on a
 * French postcode or département (« La Croix Blanche 33 ») is asked again without it, near it. The
 * answers are ranked together (`rank.ts`). Each answer is kept a day; the same question asked twice
 * at once is asked once; a geocoder that fails leaves the others' places.
 */
import type { Place, PlacesRequest, PlacesResponse } from '@unlease/core/sync/places';
import { frenchSearch, readQuery } from './query';
import { rankPlaces } from './rank';
import { askPhoton, askRegistry, photonCandidate, PlacesUnreachable, type Candidate } from './sources';

export { PlacesUnreachable };

const TTL_MS = 24 * 3_600_000;
const KEPT_MAX = 1000;
const LIMIT = 6;
/** Asked of each geocoder: more than shown, for the ranking to choose from. */
const ASKED = 10;
/** Photon's zoom near an area typed: a département's breadth, its main town first. */
const AREA_ZOOM = 12;

/** A place from one of Photon's features; null when it says nothing usable. */
export function placeFromFeature(feature: unknown): Place | null {
  return photonCandidate(feature, 0)?.place ?? null;
}

export interface PlaceSources {
  /** Photon's address (`https://photon.komoot.io`); null when the search is off. */
  readonly photon: string | null;
  /** The French address registry's (`https://data.geopf.fr/geocodage`); null when it is not asked. */
  readonly registry: string | null;
}

export class PlaceFinder {
  private readonly kept = new Map<string, { readonly at: number; readonly answer: PlacesResponse }>();
  private readonly running = new Map<string, Promise<PlacesResponse>>();

  constructor(
    private readonly sources: PlaceSources,
    private readonly now: () => number = Date.now,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  get on(): boolean {
    return this.sources.photon !== null;
  }

  find(request: PlacesRequest): Promise<PlacesResponse> {
    if (!this.sources.photon) return Promise.resolve({ places: [] });
    const key = `${request.lang}|${request.q.replace(/\s+/g, ' ').trim().toLowerCase()}|${request.near ? `${request.near.lat.toFixed(1)},${request.near.lon.toFixed(1)}` : ''}`;
    const kept = this.kept.get(key);
    if (kept && this.now() - kept.at < TTL_MS) return Promise.resolve(kept.answer);
    const running = this.running.get(key);
    if (running) return running;
    const job = this.ask(this.sources.photon, request)
      .then(answer => {
        if (this.kept.size >= KEPT_MAX) this.kept.delete(this.kept.keys().next().value!);
        this.kept.set(key, { at: this.now(), answer });
        return answer;
      })
      .finally(() => this.running.delete(key));
    this.running.set(key, job);
    return job;
  }

  private async ask(photon: string, request: PlacesRequest): Promise<PlacesResponse> {
    const query = readQuery(request);
    const asks: Promise<Candidate[]>[] = [askPhoton(this.fetchImpl, photon, { q: query.text, lang: request.lang, near: request.near, limit: ASKED })];
    // Ended on an area: asked again without it, near it.
    if (query.area && query.withoutArea.length >= 3) asks.push(askPhoton(this.fetchImpl, photon, { q: query.withoutArea, lang: request.lang, near: query.area.point, zoom: AREA_ZOOM, limit: ASKED }));
    const registry = this.sources.registry;
    if (registry && frenchSearch(request)) {
      // A département is no word to the registry: asked without it, near it; a postcode it reads.
      const q = query.area && !query.area.postcode ? query.withoutArea : query.text;
      if (q.length >= 3) asks.push(askRegistry(this.fetchImpl, registry, { q, near: query.area?.point ?? request.near, postcode: null, limit: 6 }));
    }
    const answers = await Promise.allSettled(asks);
    const lists = answers.flatMap(answer => (answer.status === 'fulfilled' ? [answer.value] : []));
    if (lists.length === 0) throw new PlacesUnreachable('Place search unreachable');
    return { places: rankPlaces(lists, query, request.near, LIMIT) };
  }
}
