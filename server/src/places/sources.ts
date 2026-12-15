/**
 * The geocoders a place search asks, each answer read as candidates (`Candidate`): Photon (komoot's
 * geocoder on OpenStreetMap's data: venues, streets, towns the world over, house numbers where
 * mappers put them) and France's address registry (the Base Adresse Nationale, served by IGN's
 * Géoplateforme: every numbered address in France, which OpenStreetMap often lacks). Both are
 * open, keyless, and asked by the server alone.
 */
import { placeDetail, type Place, type PlaceSource } from '@unlease/core/sync/places';
import type { Point } from './query';

/** What a candidate is, for its ranking: a venue's name is what is looked for more than a hamlet's. */
export type PlaceKind = 'venue' | 'station' | 'stop' | 'address' | 'street' | 'town' | 'locality' | 'region';

export interface Candidate {
  readonly place: Place;
  readonly kind: PlaceKind;
  /** Its house number, folded (« 39 », « 12b »), '' when it has none. */
  readonly houseNumber: string;
  /** Its street's name alone (« Rue de la Paix »). */
  readonly streetName: string;
  readonly countryCode: string;
  /** Its rank in its geocoder's answer, 0 first. */
  readonly order: number;
  /** How sure its geocoder is (0 to 1), when it says. */
  readonly confidence: number | null;
  /** Made here from a street and the number typed, the street's point standing for the house's. */
  readonly built?: true;
}

export class PlacesUnreachable extends Error {}

/** Photon's public instance asks to be told who asks. */
export const USER_AGENT = 'Unlease (self-hosted; https://github.com/stephenprn/unlease)';

/** Countries that write the number after the street (« Hauptstraße 12 », « Calle Mayor 5 »). */
const NUMBER_AFTER = new Set(['DE', 'AT', 'CH', 'NL', 'BE', 'IT', 'ES', 'PT', 'PL', 'CZ', 'SK', 'DK', 'NO', 'SE', 'FI', 'IS', 'HU', 'HR', 'SI', 'RS', 'BA', 'GR', 'TR', 'EE', 'LV', 'LT', 'RU', 'UA', 'BR', 'AR', 'MX', 'CL', 'CO', 'PE', 'UY']);
/** What Photon calls a town or wider: the place is the town itself. */
const TOWNS = new Set(['city', 'town', 'village', 'locality', 'district', 'county', 'state', 'country', 'hamlet', 'suburb']);
/** OpenStreetMap's settlements a person names as a town. */
const SETTLEMENTS = new Set(['city', 'town', 'village', 'municipality', 'borough']);
/** Where one gets on a train or a bus (a station is a venue). */
const STOPS: Readonly<Record<string, ReadonlySet<string>>> = {
  highway: new Set(['bus_stop', 'platform']),
  railway: new Set(['stop', 'halt', 'tram_stop', 'subway_entrance', 'platform', 'stop_position']),
  public_transport: new Set(['platform', 'stop_position', 'stop_area']),
};
const STATIONS: Readonly<Record<string, ReadonlySet<string>>> = {
  railway: new Set(['station']),
  public_transport: new Set(['station']),
  amenity: new Set(['bus_station', 'ferry_terminal']),
  aeroway: new Set(['aerodrome', 'terminal']),
};

const text = (value: unknown): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

/** « 39 Rue de la Paix » or « Hauptstraße 12 », as the country writes it. */
export function numberedStreet(street: string, number: string, countryCode: string): string {
  if (!street) return '';
  if (!number) return street;
  return NUMBER_AFTER.has(countryCode) ? `${street} ${number}` : `${number} ${street}`;
}

/** The place a list shows: its line kept, its name over its detail. */
function placeOf(parts: { name: string; street: string; postalCode: string; city: string; region: string; country: string; isTown: boolean; townDetail?: string }, point: Point | null, source: PlaceSource): Place {
  const { name, street, postalCode, city, region, country, isTown } = parts;
  const town = [postalCode, city].filter(Boolean).join(' ');
  const detail = isTown ? (parts.townDetail ?? '') : placeDetail({ postalCode, city, region, country }, name);
  // The line kept: the name, a venue's street, the town; a town alone says its country.
  const line = isTown ? [name, country !== name ? country : ''] : [name, name !== street ? street : '', town !== name ? town : ''];
  const label = [...new Set(line.filter(Boolean))].join(', ');
  return { label, name, detail, street: isTown ? '' : street, postalCode, city, region, country, lat: point?.lat ?? null, lon: point?.lon ?? null, source };
}

const pointOf = (coordinates: unknown): Point | null => {
  const list = Array.isArray(coordinates) ? (coordinates as unknown[]) : [];
  return typeof list[0] === 'number' && typeof list[1] === 'number' ? { lat: list[1], lon: list[0] } : null;
};

/** A candidate from one of Photon's features; null when it says nothing usable. */
export function photonCandidate(feature: unknown, order: number): Candidate | null {
  const f = feature as { properties?: Record<string, unknown>; geometry?: { coordinates?: unknown } } | null;
  const p = f?.properties;
  if (!p) return null;
  const country = text(p.country);
  const code = text(p.countrycode).toUpperCase();
  const number = text(p.housenumber);
  const streetName = text(p.street);
  const street = numberedStreet(streetName, number, code);
  const type = text(p.type);
  const key = text(p.osm_key);
  const value = text(p.osm_value);
  // OpenStreetMap's mappers mark a twin « (double) »: the place is the same.
  const own = text(p.name).replace(/^\([^)]*\)\s*/, '');
  const wide = TOWNS.has(type);
  const city = text(p.city) || (wide && type !== 'state' && type !== 'country' && type !== 'county' ? own : '') || text(p.locality) || text(p.district);
  const postalCode = text(p.postcode).split(/[;,]/)[0]!.trim();
  const region = text(p.state);
  // A venue's name, else the street with its number, else the town.
  const name = own && own !== streetName ? own : street || own || city;
  if (!name) return null;
  const kind: PlaceKind = wide
    ? type === 'state' || type === 'country' || type === 'county'
      ? 'region'
      : type === 'city' || (key === 'place' && SETTLEMENTS.has(value)) || key === 'boundary'
        ? 'town'
        : 'locality'
    : type === 'street'
      ? 'street'
      : STOPS[key]?.has(value)
        ? 'stop'
        : STATIONS[key]?.has(value)
          ? 'station'
          : own && own !== streetName
            ? 'venue'
            : 'address';
  // A town is its own line and says its region; a hamlet or a quarter says the town it lies in, as an address does.
  const isTown = kind === 'town' || kind === 'region' || (kind === 'locality' && (!city || city === name));
  const townDetail = [type === 'state' || type === 'country' ? '' : region, country].filter(part => part && part !== name).join(', ');
  const place = placeOf({ name, street, postalCode, city, region, country, isTown, townDetail }, pointOf(f.geometry?.coordinates), 'osm');
  return { place, kind, houseNumber: number.toLowerCase().replace(/\s+/g, ''), streetName, countryCode: code, order, confidence: null };
}

/** A candidate from one of the French registry's features. */
export function registryCandidate(feature: unknown, order: number): Candidate | null {
  const f = feature as { properties?: Record<string, unknown>; geometry?: { coordinates?: unknown } } | null;
  const p = f?.properties;
  if (!p) return null;
  const type = text(p.type);
  const name = text(p.name);
  const city = text(p.city);
  const postalCode = text(p.postcode);
  // « 33, Gironde, Nouvelle-Aquitaine »: the region is its last part.
  const region = text(p.context).split(',').map(part => part.trim()).at(-1) ?? '';
  const number = text(p.housenumber);
  const streetName = text(p.street) || (type === 'street' ? name : '');
  if (!name || !city) return null;
  const isTown = type === 'municipality';
  const street = type === 'housenumber' || type === 'street' ? name : '';
  const place = placeOf({ name, street, postalCode, city, region, country: 'France', isTown, townDetail: [postalCode, region, 'France'].filter(Boolean).join(', ') }, pointOf(f.geometry?.coordinates), 'ban');
  const kind: PlaceKind = type === 'housenumber' ? 'address' : type === 'street' ? 'street' : isTown ? 'town' : 'locality';
  const score = typeof p.score === 'number' && Number.isFinite(p.score) ? Math.max(0, Math.min(1, p.score)) : null;
  return { place, kind, houseNumber: number.toLowerCase().replace(/\s+/g, ''), streetName, countryCode: 'FR', order, confidence: score };
}

async function askJson(fetchImpl: typeof fetch, url: string): Promise<unknown> {
  try {
    const response = await fetchImpl(url, { headers: { accept: 'application/json', 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new PlacesUnreachable('Place search unreachable');
    const raw = await response.text();
    if (raw.length > 1024 * 1024) throw new PlacesUnreachable('Place search unreachable');
    return JSON.parse(raw);
  } catch {
    throw new PlacesUnreachable('Place search unreachable');
  }
}

const featuresOf = (body: unknown): unknown[] => {
  const features = (body as { features?: unknown } | null)?.features;
  return Array.isArray(features) ? features : [];
};

/** Two decimals: about a kilometre, all a bias needs, and no more of where the person is. */
const coarse = (value: number): string => value.toFixed(2);

export interface PhotonAsk {
  readonly q: string;
  readonly lang: string;
  /** Near this point first, `zoom` saying how near (Photon's default, 16, is the town around). */
  readonly near: Point | null;
  readonly zoom?: number;
  readonly limit: number;
}

export async function askPhoton(fetchImpl: typeof fetch, base: string, ask: PhotonAsk): Promise<Candidate[]> {
  const params = new URLSearchParams({ q: ask.q, limit: String(ask.limit) });
  // Photon speaks French, English and German; another language takes the places' own names.
  if (ask.lang === 'fr' || ask.lang === 'en') params.set('lang', ask.lang);
  if (ask.near) {
    params.set('lat', coarse(ask.near.lat));
    params.set('lon', coarse(ask.near.lon));
    if (ask.zoom !== undefined) params.set('zoom', String(ask.zoom));
  }
  const body = await askJson(fetchImpl, `${base}/api/?${params.toString()}`);
  return featuresOf(body)
    .map((feature, order) => photonCandidate(feature, order))
    .filter((candidate): candidate is Candidate => candidate !== null);
}

export interface RegistryAsk {
  readonly q: string;
  readonly near: Point | null;
  readonly postcode: string | null;
  readonly limit: number;
}

export async function askRegistry(fetchImpl: typeof fetch, base: string, ask: RegistryAsk): Promise<Candidate[]> {
  const params = new URLSearchParams({ q: ask.q, limit: String(ask.limit), autocomplete: '1', index: 'address' });
  if (ask.near) {
    params.set('lat', coarse(ask.near.lat));
    params.set('lon', coarse(ask.near.lon));
  }
  if (ask.postcode) params.set('postcode', ask.postcode);
  const body = await askJson(fetchImpl, `${base}/search?${params.toString()}`);
  return featuresOf(body)
    .map((feature, order) => registryCandidate(feature, order))
    .filter((candidate): candidate is Candidate => candidate !== null);
}
