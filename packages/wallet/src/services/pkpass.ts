/**
 * An Apple Wallet pass (`.pkpass`, as an airline, a railway, a venue or a shop sends it), read on the
 * device into a card, a coupon or a ticket for the person to check before saving. Its archive holds
 * `pass.json` (the fields), its translations (`fr.lproj/pass.strings`) and its pictures. Its signature
 * is not checked, since the file came from the person; its `webServiceURL` is never called, so the
 * issuer learns nothing and the pass is not updated after it is read (a gate changed on the day is
 * typed by hand).
 *
 * What is read, in order of trust: the pass's `semantics` (iOS 15's tagged values: departure, seats,
 * confirmation number), then its fields by their usual keys, then its first fields as they stand. The
 * back fields become the notes.
 */
import { fromUtf8 } from '@unlease/core/services/bytes';
import { formatIsoDay } from '@unlease/core/services/format';
import { LINES, toOklch } from '@unlease/design/palette';
import { LINE_COLORS, type LineColor } from '@unlease/design/colors';
import { instantToWall } from '@unlease/calendar/services/time';
import type { Barcode, BarcodeFormat } from '../models/barcode';
import { EMPTY_TICKET, type ItemDetails, type Ticket, type TicketMode } from '../models/item';
import { readPoints } from './words';
import { ZipError, zipEntries, zipRead } from './zip';

export class PassError extends Error {}

export interface PassImport {
  readonly kind: 'card' | 'giftCard' | 'coupon' | 'ticket';
  readonly title: string;
  /** What the pass says, over an empty item's details. */
  readonly details: Partial<ItemDetails>;
  readonly notes: string;
}

type Json = Readonly<Record<string, unknown>>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : typeof value === 'number' && Number.isFinite(value) ? String(value) : '');

/** A `.strings` file: UTF-16 with its byte order mark (as Xcode writes it), else UTF-8. */
function decodeStrings(bytes: Uint8Array): string {
  if (bytes.length >= 2 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff))) {
    const little = bytes[0] === 0xff;
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) out += String.fromCharCode(little ? bytes[i]! | (bytes[i + 1]! << 8) : (bytes[i]! << 8) | bytes[i + 1]!);
    return out;
  }
  return fromUtf8(bytes).replace(/^\uFEFF/, '');
}

/** `"key" = "value";` pairs, comments left out. */
export function parseStrings(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  const unescape = (value: string): string => value.replace(/\\(["\\n])/g, (_, c: string) => (c === 'n' ? '\n' : c));
  for (const match of source.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/"((?:[^"\\]|\\.)*)"\s*=\s*"((?:[^"\\]|\\.)*)"\s*;/g)) out[unescape(match[1]!)] = unescape(match[2]!);
  return out;
}

const BARCODE_FORMATS: Readonly<Record<string, BarcodeFormat>> = {
  PKBarcodeFormatQR: 'qr',
  PKBarcodeFormatPDF417: 'pdf417',
  PKBarcodeFormatAztec: 'aztec',
  PKBarcodeFormatCode128: 'code128',
};

const TRANSIT_MODES: Readonly<Record<string, TicketMode>> = {
  PKTransitTypeAir: 'flight',
  PKTransitTypeTrain: 'train',
  PKTransitTypeBus: 'bus',
  PKTransitTypeBoat: 'boat',
  PKTransitTypeGeneric: 'other',
};

/** The Wallet pigment nearest a pass's colour (`rgb(12, 34, 56)` or `#0c2238`): a grey one stays grey. */
export function nearestLineColor(css: string): LineColor | null {
  const rgb = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(css);
  const hex = rgb ? `#${[rgb[1], rgb[2], rgb[3]].map(part => Math.min(255, Number(part)).toString(16).padStart(2, '0')).join('')}` : /^#[0-9a-f]{6}$/i.test(css.trim()) ? css.trim() : null;
  if (!hex) return null;
  const [lightness, chroma, hue] = toOklch(hex);
  if (chroma < 0.035) return lightness < 0.45 && chroma > 0.015 ? 'brown' : 'grey';
  let best: LineColor | null = null;
  let distance = Infinity;
  for (const color of LINE_COLORS) {
    if (color === 'grey') continue;
    const [, c, h] = toOklch(LINES.light[color].fill);
    const turn = Math.min(Math.abs(h - hue), 360 - Math.abs(h - hue));
    const d = turn + Math.abs(c - chroma) * 200;
    if (d < distance) {
      distance = d;
      best = color;
    }
  }
  return best;
}

/** An ISO 8601 moment (`2026-12-03T18:42+01:00`) as a wall time in a zone, or ''. */
function wallOf(value: unknown, zone: string): string {
  const instant = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(instant) ? instantToWall(instant, zone) : '';
}

interface Field {
  readonly key: string;
  readonly label: string;
  readonly value: string;
}

/** Reads a pass: its archive's bytes, the interface's language, the device's zone. Throws `PassError` when it is not one. */
export function readPkpass(bytes: Uint8Array, lang: 'fr' | 'en', zone: string): PassImport {
  let pass: Json;
  let strings: Record<string, string> = {};
  try {
    const entries = zipEntries(bytes);
    const passEntry = entries.find(entry => entry.name === 'pass.json');
    if (!passEntry) throw new PassError('no pass.json');
    const parsed: unknown = JSON.parse(fromUtf8(zipRead(bytes, passEntry)).replace(/^\uFEFF/, ''));
    if (!isObject(parsed)) throw new PassError('pass.json is not an object');
    pass = parsed;
    const stringsEntry = entries.find(entry => entry.name.toLowerCase() === `${lang}.lproj/pass.strings`) ?? entries.find(entry => entry.name.toLowerCase().startsWith(`${lang}-`) && entry.name.endsWith('.lproj/pass.strings'));
    if (stringsEntry) strings = parseStrings(decodeStrings(zipRead(bytes, stringsEntry)));
  } catch (error) {
    if (error instanceof PassError) throw error;
    throw new PassError(error instanceof ZipError ? error.message : 'unreadable pass');
  }
  const say = (value: unknown): string => {
    const raw = text(value);
    return strings[raw] ?? raw;
  };

  const styleKey = ['boardingPass', 'eventTicket', 'coupon', 'storeCard', 'generic'].find(key => isObject(pass[key])) ?? 'generic';
  const style = isObject(pass[styleKey]) ? (pass[styleKey] as Json) : {};
  const fieldsOf = (group: string): Field[] =>
    (Array.isArray(style[group]) ? (style[group] as unknown[]) : []).flatMap(field => {
      if (!isObject(field)) return [];
      // A date field is an ISO moment: shown as the device reads it.
      const raw = field.value;
      const wall = field.dateStyle || field.timeStyle ? wallOf(raw, zone) : '';
      const value = wall ? `${formatIsoDay(wall.slice(0, 10))} ${wall.slice(11, 16)}` : say(raw);
      return value ? [{ key: text(field.key), label: say(field.label), value }] : [];
    });
  const front = [...fieldsOf('headerFields'), ...fieldsOf('primaryFields'), ...fieldsOf('secondaryFields'), ...fieldsOf('auxiliaryFields')];
  const back = fieldsOf('backFields');
  const find = (pattern: RegExp): string => front.find(field => pattern.test(field.key) || pattern.test(field.label))?.value ?? '';
  const semantics = isObject(pass.semantics) ? pass.semantics : {};
  const sem = (key: string): string => say(semantics[key]);

  // The barcode: the first the pass offers that Wallet draws, its alternative text as the number.
  const codes = [...(Array.isArray(pass.barcodes) ? pass.barcodes : []), pass.barcode].filter(isObject);
  const code = codes.find(each => BARCODE_FORMATS[text(each.format)] && text(each.message));
  const barcode: Barcode | null = code ? { format: BARCODE_FORMATS[text(code.format)]!, value: text(code.message).slice(0, 2000) } : null;
  const number = code ? text(code.altText) : '';

  const organization = say(pass.organizationName);
  const expires = wallOf(pass.expirationDate, zone).slice(0, 10) || null;
  const color = nearestLineColor(text(pass.backgroundColor));
  const notes = back.map(field => (field.label ? `${field.label} : ${field.value}` : field.value)).join('\n').slice(0, 4000);
  const voided = pass.voided === true;
  const base: Partial<ItemDetails> = { issuer: organization, number, barcode, color, expiresOn: expires };

  if (styleKey === 'boardingPass' || styleKey === 'eventTicket') {
    const transit = text(style.transitType);
    const mode: TicketMode = styleKey === 'eventTicket' ? 'event' : (TRANSIT_MODES[transit] ?? 'other');
    const relevant = Array.isArray(pass.relevantDates) && isObject(pass.relevantDates[0]) ? (pass.relevantDates[0] as Json) : {};
    const start = wallOf(semantics.departureDate ?? semantics.eventStartDate ?? relevant.startDate ?? relevant.date ?? pass.relevantDate, zone);
    const end = wallOf(semantics.arrivalDate ?? semantics.eventEndDate ?? relevant.endDate, zone);
    const primary = fieldsOf('primaryFields');
    const seats = Array.isArray(semantics.seats) ? semantics.seats.filter(isObject) : [];
    const seat =
      seats
        .map(each => say(each.seatDescription) || [say(each.seatSection), say(each.seatRow), say(each.seatNumber)].filter(Boolean).join(' '))
        .filter(Boolean)
        .join(', ') || find(/seat|si[eè]ge|place|platz/i);
    const passenger = isObject(semantics.passengerName) ? [say(semantics.passengerName.givenName), say(semantics.passengerName.familyName)].filter(Boolean).join(' ') : '';
    const flight = [sem('airlineCode'), sem('flightNumber')].filter(Boolean).join(' ') || sem('flightCode');
    const ticket: Ticket = {
      ...EMPTY_TICKET,
      mode,
      start,
      end: end > start ? end : '',
      timeZone: zone,
      from: mode === 'event' ? '' : sem('departureStationName') || sem('departureLocationDescription') || sem('departureAirportCode') || primary[0]?.value || '',
      to: mode === 'event' ? '' : sem('destinationStationName') || sem('destinationLocationDescription') || sem('destinationAirportCode') || primary[1]?.value || '',
      venue: mode === 'event' ? sem('venueName') || find(/venue|lieu|location|salle/i) : '',
      seat: seat.slice(0, 200),
      gate: (sem('departureGate') || sem('departurePlatform') || find(/gate|porte|platform|voie|quai|door|entr[ée]e/i)).slice(0, 100),
      reference: (sem('confirmationNumber') || find(/confirmation|booking|pnr|r[ée]f[ée]rence|dossier/i)).slice(0, 100),
      service: (flight || sem('vehicleNumber') || find(/flight|vol\b|train|ligne/i)).slice(0, 100),
    };
    return {
      kind: 'ticket',
      title: (sem('eventName') || (mode === 'event' ? say(pass.description) : '') || '').slice(0, 200),
      details: { ...base, holder: passenger || find(/passenger|passager|voyageur|name|nom|holder/i), ticket, archivedOn: voided ? expires : null },
      notes,
    };
  }

  const title = (say(pass.logoText) || organization || say(pass.description)).slice(0, 200);
  if (styleKey === 'coupon') {
    const primary = fieldsOf('primaryFields')[0];
    return { kind: 'coupon', title, details: { ...base, offer: primary ? [primary.value, primary.label].filter(Boolean).join(' ').slice(0, 400) : say(pass.description).slice(0, 400), usedOn: voided ? (expires ?? null) : null }, notes };
  }
  // A store card: a balance in a currency makes it a gift card; points stay points.
  const fields = Array.isArray(style.primaryFields) ? style.primaryFields.filter(isObject) : [];
  const money = fields.find(field => typeof field.value === 'number' && /^[A-Z]{3}$/.test(text(field.currencyCode)));
  if (styleKey === 'storeCard' && money) return { kind: 'giftCard', title, details: { ...base, balance: { amount: money.value as number, currency: text(money.currencyCode) } }, notes };
  const pointsText = find(/points|pts|balance|solde|miles/i);
  const points = pointsText ? readPoints(pointsText) : null;
  return { kind: 'card', title, details: { ...base, holder: find(/member|membre|name|nom|holder|titulaire/i), points, pointsOn: null, level: find(/tier|level|status|statut|niveau/i).slice(0, 100) }, notes };
}

/** Whether a file looks like a pass: its name, or a ZIP's first bytes with a `pass.json` inside. */
export function isPkpass(name: string, mime: string): boolean {
  return /\.pkpass$/i.test(name) || mime === 'application/vnd.apple.pkpass' || mime === 'application/vnd.apple.pkpasses';
}
