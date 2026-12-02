import { deflateRawSync } from 'node:zlib';
import { readPkpass, nearestLineColor, parseStrings, PassError } from '../pkpass';
import { inflateRaw, zipEntries, zipRead } from '../zip';

/** A ZIP of these files, each deflated (or stored), as Wallet apps make them. */
function zip(files: Record<string, Uint8Array | string>, store = false): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content);
    const data = store ? raw : deflateRawSync(raw);
    const nameBytes = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(store ? 0 : 8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(store ? 0 : 8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(local, nameBytes, data);
    central.push(entry, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, directory, end]));
}

const utf16 = (text: string): Uint8Array => new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]));

describe('zip', () => {
  it('inflates what zlib deflates, stored or compressed', () => {
    const long = 'Carnet '.repeat(5000) + 'fin';
    for (const store of [false, true]) {
      const bytes = zip({ 'a.txt': long, 'b.bin': new Uint8Array([1, 2, 3]) }, store);
      const entries = zipEntries(bytes);
      expect(entries.map(entry => entry.name)).toEqual(['a.txt', 'b.bin']);
      expect(Buffer.from(zipRead(bytes, entries[0]!)).toString('utf8')).toBe(long);
      expect([...zipRead(bytes, entries[1]!)]).toEqual([1, 2, 3]);
    }
    // Fixed and dynamic Huffman blocks alike.
    const random = Buffer.from(Array.from({ length: 3000 }, (_, i) => (i * 7919) % 251));
    expect(Buffer.from(inflateRaw(new Uint8Array(deflateRawSync(random)))).equals(random)).toBe(true);
    expect(Buffer.from(inflateRaw(new Uint8Array(deflateRawSync(Buffer.from('ab'))))).toString()).toBe('ab');
  });
});

describe('.pkpass', () => {
  it('reads a train ticket, its semantics first, its French', () => {
    const pass = {
      formatVersion: 1,
      organizationName: 'Rail Atlantique',
      description: 'Train ticket',
      backgroundColor: 'rgb(20, 90, 200)',
      barcodes: [{ format: 'PKBarcodeFormatAztec', message: 'RA-QXZ12A-1', messageEncoding: 'iso-8859-1' }],
      semantics: { departureDate: '2026-12-03T18:42:00+01:00', arrivalDate: '2026-12-03T20:56:00+01:00', departureStationName: 'Paris Montparnasse', destinationStationName: 'Bordeaux Saint-Jean', confirmationNumber: 'QXZ12A', passengerName: { givenName: 'Jordan', familyName: 'Ellis' }, seats: [{ seatSection: 'Voiture 12', seatNumber: 'Place 64' }], vehicleNumber: '8541' },
      boardingPass: {
        transitType: 'PKTransitTypeTrain',
        primaryFields: [{ key: 'origin', label: 'PAR', value: 'Paris' }, { key: 'destination', label: 'BOD', value: 'Bordeaux' }],
        backFields: [{ key: 'terms', label: 'TERMS', value: 'Exchangeable until departure.' }],
      },
    };
    const read = readPkpass(zip({ 'pass.json': JSON.stringify(pass), 'fr.lproj/pass.strings': utf16('"TERMS" = "Conditions";\n/* comment */\n"Exchangeable until departure." = "Échangeable jusqu’au départ.";') }), 'fr', 'Europe/Paris');
    expect(read.kind).toBe('ticket');
    expect(read.details.ticket).toMatchObject({ mode: 'train', start: '2026-12-03T18:42', end: '2026-12-03T20:56', from: 'Paris Montparnasse', to: 'Bordeaux Saint-Jean', reference: 'QXZ12A', seat: 'Voiture 12 Place 64', service: '8541', timeZone: 'Europe/Paris' });
    expect(read.details.holder).toBe('Jordan Ellis');
    expect(read.details.barcode).toEqual({ format: 'aztec', value: 'RA-QXZ12A-1' });
    expect(read.details.color).toBe('blue');
    expect(read.notes).toBe('Conditions : Échangeable jusqu’au départ.');
  });

  it('reads a boarding pass from its fields alone, a coupon, a store card with points or a balance', () => {
    const flight = readPkpass(
      zip({ 'pass.json': JSON.stringify({ organizationName: 'Skyline', relevantDate: '2026-12-05T07:10Z', barcode: { format: 'PKBarcodeFormatPDF417', message: 'M1ELLIS/JORDAN' }, boardingPass: { transitType: 'PKTransitTypeAir', primaryFields: [{ key: 'from', value: 'CDG' }, { key: 'to', value: 'LIS' }], auxiliaryFields: [{ key: 'gate', label: 'Gate', value: 'K42' }, { key: 'seat', label: 'Seat', value: '14C' }, { key: 'flight', label: 'Flight', value: 'SK 102' }] } }) }),
      'en',
      'UTC',
    );
    expect(flight.details.ticket).toMatchObject({ mode: 'flight', start: '2026-12-05T07:10', from: 'CDG', to: 'LIS', gate: 'K42', seat: '14C', service: 'SK 102' });
    const coupon = readPkpass(zip({ 'pass.json': JSON.stringify({ organizationName: 'Bakery', coupon: { primaryFields: [{ key: 'offer', label: 'off', value: '20 %' }] }, expirationDate: '2026-12-31T23:00:00+01:00' }) }), 'en', 'Europe/Paris');
    expect(coupon).toMatchObject({ kind: 'coupon', title: 'Bakery', details: { offer: '20 % off', expiresOn: '2026-12-31' } });
    const store = readPkpass(zip({ 'pass.json': JSON.stringify({ organizationName: 'Books', logoText: 'Paper Lantern', storeCard: { primaryFields: [{ key: 'points', label: 'Points', value: 340 }], secondaryFields: [{ key: 'tier', label: 'Status', value: 'Reader' }] } }) }), 'en', 'UTC');
    expect(store).toMatchObject({ kind: 'card', title: 'Paper Lantern', details: { points: 340, level: 'Reader' } });
    const gift = readPkpass(zip({ 'pass.json': JSON.stringify({ organizationName: 'Cellar', storeCard: { primaryFields: [{ key: 'balance', value: 35, currencyCode: 'EUR' }] } }) }), 'en', 'UTC');
    expect(gift).toMatchObject({ kind: 'giftCard', details: { balance: { amount: 35, currency: 'EUR' } } });
  });

  it('refuses what is not a pass', () => {
    expect(() => readPkpass(new Uint8Array([1, 2, 3]), 'en', 'UTC')).toThrow(PassError);
    expect(() => readPkpass(zip({ 'other.json': '{}' }), 'en', 'UTC')).toThrow(PassError);
  });

  it('reads strings and colours', () => {
    expect(parseStrings('"a" = "b \\"c\\"";')).toEqual({ a: 'b "c"' });
    expect(nearestLineColor('rgb(240, 240, 240)')).toBe('grey');
    expect(nearestLineColor('#c0392b')).toBe('red');
    expect(nearestLineColor('nonsense')).toBeNull();
  });
});
