import { describe, expect, it } from 'vitest';
import type { PlacesRequest } from '@unlease/core/sync/places';
import { PlaceFinder, PlacesUnreachable } from '../src/places/finder';
import { readQuery } from '../src/places/query';
import { builtAddresses, rankPlaces } from '../src/places/rank';
import { photonCandidate, registryCandidate } from '../src/places/sources';

const BORDEAUX = { lat: 44.84, lon: -0.58 };
const request = (q: string, near: PlacesRequest['near'] = null, lang: PlacesRequest['lang'] = 'fr'): PlacesRequest => ({ q, lang, near });

const photon = (properties: Record<string, unknown>, lon: number, lat: number) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { country: 'France', countrycode: 'FR', ...properties } });
const ban = (properties: Record<string, unknown>, lon: number, lat: number) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties });

describe('reading what is typed', () => {
  it('finds the house number and the French area it ends on', () => {
    expect(readQuery(request('39 Rue de la Paix 33700'))).toMatchObject({ words: ['rue', 'de', 'la', 'paix'], numbers: ['39', '33700'], houseNumber: '39', area: { token: '33700', postcode: '33700' }, withoutArea: '39 Rue de la Paix' });
    expect(readQuery(request('La croix blanche 33'))).toMatchObject({ houseNumber: null, area: { token: '33', postcode: null, point: { lat: 44.862, lon: -0.585 } }, withoutArea: 'La croix blanche' });
    // Corsica and overseas.
    expect(readQuery(request('plage de palombaggia 2A')).area?.point.lat).toBeCloseTo(41.9, 0);
    expect(readQuery(request('rue de la république 974')).area?.point.lat).toBeCloseTo(-20.9, 0);
  });

  it('reads no area outside a French search, nor a number alone or first', () => {
    expect(readQuery(request('Hauptstraße 12 Berlin', { lat: 52.52, lon: 13.4 }, 'en'))).toMatchObject({ houseNumber: '12', area: null });
    expect(readQuery(request('Rue de la Paix 39', { lat: 52.52, lon: 13.4 }, 'en')).area).toBeNull();
    expect(readQuery(request('33 rue des Lilas')).area).toBeNull();
    expect(readQuery(request('33700')).area).toBeNull();
    // The French language says French without a point; a point in France says it in any language.
    expect(readQuery(request('la croix blanche 33', BORDEAUX, 'en')).area?.token).toBe('33');
  });
});

describe('ranking', () => {
  const mérignacStreet = photonCandidate(photon({ osm_key: 'highway', osm_value: 'tertiary', type: 'street', name: 'Rue de la Paix', postcode: '33700', city: 'Mérignac', state: 'Nouvelle-Aquitaine' }, -0.627, 44.83), 0)!;
  const bordeauxHouse = photonCandidate(photon({ osm_key: 'place', osm_value: 'house', type: 'house', housenumber: '39', street: 'Rue de la Paix', postcode: '33200', city: 'Bordeaux' }, -0.6, 44.85), 1)!;
  const charleroi = photonCandidate(photon({ osm_key: 'building', osm_value: 'house', type: 'house', housenumber: '39', street: 'Rue de la Paix', postcode: '6061', city: 'Charleroi', country: 'Belgique', countrycode: 'BE' }, 4.44, 50.41), 2)!;
  const registered = registryCandidate(ban({ label: '39 Rue de la Paix 33700 Mérignac', score: 0.97, housenumber: '39', name: '39 Rue de la Paix', postcode: '33700', city: 'Mérignac', context: '33, Gironde, Nouvelle-Aquitaine', type: 'housenumber', street: 'Rue de la Paix' }, -0.6267, 44.8293), 0)!;

  it('reads the registry’s addresses as places', () => {
    expect(registered.place).toMatchObject({ label: '39 Rue de la Paix, 33700 Mérignac', name: '39 Rue de la Paix', detail: '33700 Mérignac, France', street: '39 Rue de la Paix', postalCode: '33700', city: 'Mérignac', region: 'Nouvelle-Aquitaine', country: 'France', source: 'ban' });
    expect(registered.kind).toBe('address');
  });

  it('puts the house typed, in the postcode typed, first', () => {
    const query = readQuery(request('39 Rue de la Paix 33700'));
    expect(rankPlaces([[mérignacStreet, bordeauxHouse, charleroi], [registered]], query, null, 6).map(place => place.label)).toEqual([
      '39 Rue de la Paix, 33700 Mérignac',
      '39 Rue de la Paix, 33200 Bordeaux',
      'Rue de la Paix, 33700 Mérignac',
      'Rue de la Paix 39, 6061 Charleroi',
    ]);
  });

  it('offers the number typed on a street OpenStreetMap holds without it', () => {
    const query = readQuery(request('39 Rue de la Paix 33700'));
    const built = builtAddresses([mérignacStreet], query);
    expect(built.map(each => each.place)).toMatchObject([{ label: '39 Rue de la Paix, 33700 Mérignac', name: '39 Rue de la Paix', street: '39 Rue de la Paix', lat: 44.83, source: 'osm' }]);
    expect(rankPlaces([[mérignacStreet, bordeauxHouse]], query, null, 6)[0]?.label).toBe('39 Rue de la Paix, 33700 Mérignac');
    // Not when the house is there already, nor without a number typed.
    expect(builtAddresses([mérignacStreet, registered], query)).toEqual([]);
    expect(builtAddresses([mérignacStreet], readQuery(request('rue de la paix 33700')))).toEqual([]);
    // Written as its country writes it.
    const hauptstrasse = photonCandidate(photon({ osm_key: 'highway', osm_value: 'tertiary', type: 'street', name: 'Hauptstraße', postcode: '12159', city: 'Berlin', country: 'Deutschland', countrycode: 'DE' }, 13.34, 52.48), 0)!;
    expect(builtAddresses([hauptstrasse], readQuery(request('Hauptstraße 12 Berlin', null, 'en')))[0]?.place.name).toBe('Hauptstraße 12');
  });

  it('puts the venue named before hamlets and streets of the same name, in the département typed', () => {
    const query = readQuery(request('La croix blanche 33'));
    const hamlet = photonCandidate(photon({ osm_key: 'place', osm_value: 'hamlet', type: 'district', name: 'La Croix Blanche', postcode: '33126', city: 'Saint-Michel-de-Fronsac' }, -0.31, 44.93), 0)!;
    const restaurant = photonCandidate(photon({ osm_key: 'amenity', osm_value: 'restaurant', type: 'house', name: 'La Croix Blanche', housenumber: '62', street: 'Rue de la Croix Blanche', postcode: '33000', city: 'Bordeaux' }, -0.596, 44.846), 1)!;
    const street = photonCandidate(photon({ osm_key: 'highway', osm_value: 'tertiary', type: 'street', name: 'Rue de la Croix Blanche', postcode: '33000', city: 'Bordeaux' }, -0.597, 44.846), 2)!;
    const elsewhere = photonCandidate(photon({ osm_key: 'place', osm_value: 'hamlet', type: 'district', name: 'La Croix Blanche', postcode: '16410', city: 'Fouquebrune' }, 0.3, 45.6), 3)!;
    expect(hamlet.place).toMatchObject({ label: 'La Croix Blanche, 33126 Saint-Michel-de-Fronsac', detail: '33126 Saint-Michel-de-Fronsac, France' });
    expect(restaurant.kind).toBe('venue');
    const ranked = rankPlaces([[hamlet, restaurant, street, elsewhere]], query, null, 6).map(place => place.label);
    expect(ranked[0]).toBe('La Croix Blanche, 62 Rue de la Croix Blanche, 33000 Bordeaux');
    expect(ranked.at(-1)).toBe('La Croix Blanche, 16410 Fouquebrune');
  });

  it('leaves out what holds few of the words typed, forgiving a letter mistyped', () => {
    const query = readQuery(request('la croix blanche bordeaux'));
    const street = photonCandidate(photon({ osm_key: 'highway', osm_value: 'tertiary', type: 'street', name: 'Rue de la Croix Blanche', postcode: '33000', city: 'Bordeaux' }, -0.597, 44.846), 0)!;
    const other = registryCandidate(ban({ name: 'Rue Blanche', postcode: '33200', city: 'Bordeaux', context: '33, Gironde, Nouvelle-Aquitaine', type: 'street', score: 0.6 }, -0.6, 44.85), 0)!;
    expect(rankPlaces([[street], [other]], query, null, 6).map(place => place.name)).toEqual(['Rue de la Croix Blanche']);
    expect(rankPlaces([[street]], readQuery(request('croix blanche bordeax')), null, 6)).toHaveLength(1);
  });

  it('puts a bus stop after the street it is named for', () => {
    const query = readQuery(request('rue de la paix paris'));
    const stop = photonCandidate(photon({ osm_key: 'railway', osm_value: 'subway_entrance', type: 'house', name: 'Rue de la Paix', street: "Place de l'Opéra", postcode: '75002', city: 'Paris' }, 2.33, 48.87), 0)!;
    const street = photonCandidate(photon({ osm_key: 'highway', osm_value: 'tertiary', type: 'street', name: 'Rue de la Paix', postcode: '75002', city: 'Paris' }, 2.33, 48.87), 1)!;
    expect(stop.kind).toBe('stop');
    expect(rankPlaces([[stop, street]], query, null, 6)[0]?.label).toBe('Rue de la Paix, 75002 Paris');
  });
});

describe('the finder', () => {
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

  it('asks Photon near the device, again near the area typed, and the registry for a French search', async () => {
    const asked: URL[] = [];
    const finder = new PlaceFinder({ photon: 'https://photon.example.org', registry: 'https://registry.example.org/geocodage' }, Date.now, async input => {
      asked.push(new URL(String(input)));
      return json({ features: [] });
    });
    await finder.find(request('La croix blanche 33', { lat: 48.8566, lon: 2.3522 }));
    expect(asked.map(url => `${url.origin}${url.pathname}`)).toEqual(['https://photon.example.org/api/', 'https://photon.example.org/api/', 'https://registry.example.org/geocodage/search']);
    expect(Object.fromEntries(asked[0]!.searchParams)).toMatchObject({ q: 'La croix blanche 33', lat: '48.86', lon: '2.35', lang: 'fr' });
    expect(Object.fromEntries(asked[1]!.searchParams)).toMatchObject({ q: 'La croix blanche', lat: '44.86', lon: '-0.58', zoom: '12' });
    expect(Object.fromEntries(asked[2]!.searchParams)).toMatchObject({ q: 'La croix blanche', lat: '44.86', index: 'address', autocomplete: '1' });
    // Not the registry for a search far from France, in English.
    asked.length = 0;
    await finder.find(request('Hauptstraße 12 Berlin', { lat: 52.52, lon: 13.4 }, 'en'));
    expect(asked.map(url => url.hostname)).toEqual(['photon.example.org']);
  });

  it('keeps the places of the geocoders that answer, and fails only when none does', async () => {
    const registryOnly = new PlaceFinder({ photon: 'https://photon.example.org', registry: 'https://registry.example.org' }, Date.now, async input =>
      String(input).startsWith('https://photon')
        ? new Response('', { status: 429 })
        : json({ features: [ban({ name: '39 Rue de la Paix', housenumber: '39', street: 'Rue de la Paix', postcode: '33700', city: 'Mérignac', type: 'housenumber', score: 0.97, context: '33, Gironde, Nouvelle-Aquitaine' }, -0.6267, 44.8293)] }),
    );
    expect((await registryOnly.find(request('39 rue de la paix 33700'))).places.map(place => place.label)).toEqual(['39 Rue de la Paix, 33700 Mérignac']);
    const none = new PlaceFinder({ photon: 'https://photon.example.org', registry: 'https://registry.example.org' }, Date.now, () => Promise.reject(new TypeError('fetch failed')));
    await expect(none.find(request('39 rue de la paix 33700'))).rejects.toBeInstanceOf(PlacesUnreachable);
  });
});
