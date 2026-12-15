import { describe, expect, it } from 'vitest';

import { knownPlaces, NEAR_KEPT, nearOf, parsePlacesRequest, placeFromLine, placesCredit, placesQuery, readPlaces, readPoints, withPicked, type Place } from '../places';

describe('places', () => {
  it('reads a request from an address, three letters at least', () => {
    expect(parsePlacesRequest({ q: '  12  rue ', lang: 'en', lat: '45.7', lon: '4.8' })).toEqual({ q: '12 rue', lang: 'en', near: { lat: 45.7, lon: 4.8 } });
    expect(parsePlacesRequest({ q: 'ly' })).toBeNull();
    expect(parsePlacesRequest({ q: 'lyon', lang: 'xx', lat: '200', lon: '4' })).toEqual({ q: 'lyon', lang: 'fr', near: null });
    expect(placesQuery({ q: 'gare de lyon', lang: 'fr', near: null })).toBe('q=gare+de+lyon&lang=fr');
  });

  it('reads the places of an answer, those that hold something', () => {
    const places = readPlaces({ places: [{ name: '12 Rue des Lilas', street: '12 Rue des Lilas', postalCode: '69003', city: 'Lyon', country: 'France', lat: 45.7, lon: 4.8 }, { name: '' }, null] });
    expect(places).toEqual([{ label: '12 Rue des Lilas, 69003 Lyon, France', name: '12 Rue des Lilas', detail: '69003 Lyon, France', street: '12 Rue des Lilas', postalCode: '69003', city: 'Lyon', region: '', country: 'France', lat: 45.7, lon: 4.8 }]);
    expect(readPlaces({})).toEqual([]);
  });

  it('offers the known places that answer the words typed, the most used first, each once', () => {
    const known = [placeFromLine('Arkose Montreuil, Montreuil'), placeFromLine('12 rue des Lilas, 69003 Lyon'), placeFromLine('Visio'), placeFromLine('12 rue des Lilas, 69003 Lyon'), placeFromLine('12 Rue des lilas,  69003 Lyon')];
    expect(knownPlaces(known, '').map(place => place.label)).toEqual(['12 rue des Lilas, 69003 Lyon', 'Arkose Montreuil, Montreuil', 'Visio']);
    expect(knownPlaces(known, 'lil ly').map(place => place.name)).toEqual(['12 rue des Lilas']);
    expect(knownPlaces(known, 'montr').map(place => place.name)).toEqual(['Arkose Montreuil']);
    // What is typed already, word for word, is not offered back.
    expect(knownPlaces(known, 'Visio')).toEqual([]);
  });

  it('looks near the middle of the places picked, one far trip aside', () => {
    const at = (lat: number, lon: number): Place => ({ ...placeFromLine('Somewhere'), lat, lon });
    let points = withPicked([], placeFromLine('Typed only'));
    expect(points).toEqual([]);
    expect(nearOf(points)).toBeNull();
    for (const place of [at(44.84, -0.58), at(44.83, -0.62), at(48.86, 2.35), at(44.85, -0.57)]) points = withPicked(points, place);
    expect(nearOf(points)).toEqual({ lat: 44.85, lon: -0.57 });
    for (let i = 0; i < 20; i += 1) points = withPicked(points, at(45.76, 4.84));
    expect(points).toHaveLength(NEAR_KEPT);
    expect(nearOf(points)).toEqual({ lat: 45.76, lon: 4.84 });
    expect(readPoints([{ lat: 44.8, lon: -0.5 }, { lat: 'x' }, null, { lat: 95, lon: 0 }])).toEqual([{ lat: 44.8, lon: -0.5 }]);
    expect(readPoints('nope')).toEqual([]);
    // Sent to two decimals: about a kilometre.
    expect(placesQuery({ q: 'gare', lang: 'fr', near: { lat: 44.8412, lon: -0.5801 } })).toBe('q=gare&lang=fr&lat=44.84&lon=-0.58');
  });

  it('credits the data of the places found', () => {
    const [osm, ban] = readPlaces({ places: [{ label: 'A, Lyon', lat: 45, lon: 4, source: 'osm' }, { label: 'B, Lyon', lat: 45, lon: 4, source: 'ban' }] });
    expect(ban?.source).toBe('ban');
    expect(placesCredit([osm!])).toBe('Lieux : © les contributeurs d’OpenStreetMap');
    expect(placesCredit([osm!, ban!])).toBe('Lieux : © les contributeurs d’OpenStreetMap, Base Adresse Nationale');
    expect(placesCredit([ban!])).toBe('Lieux : Base Adresse Nationale');
    expect(placesCredit([])).toBeNull();
  });
});
