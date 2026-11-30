/**
 * Where a card stands in « Cartes », as Google Wallet lays its passes out: a ticket comes to the top on
 * its day (« Aujourd'hui »), the next ones follow under « À venir », then the cards; what is over (a
 * ticket past, a coupon used or ended, a card expired) goes to the archive, kept and searchable but
 * never shown first. Days are civil days on the device (`calendar/services/time`); a ticket's hour is
 * a wall time in its own zone, counted through `wallToInstant` only.
 */
import { addDays, addMinutes, daysBetween, instantToDay, today as todayOf, wallToInstant } from '@unlease/calendar/services/time';
import type { Day, Ticket, WalletItem } from '../models/item';
import { orderCards } from './order';

const dayOf = (when: string): Day | null => (when ? when.slice(0, 10) : null);
const timed = (when: string): boolean => when.length > 10;

/** The day a ticket's journey or event starts, on the device (a flight at 01:30 in Tokyo may land on the day before here), or null. */
export function ticketStartDay(ticket: Ticket): Day | null {
  if (!ticket.start) return null;
  return timed(ticket.start) ? instantToDay(wallToInstant(ticket.start, ticket.timeZone)) : dayOf(ticket.start);
}

/** Its last day on the device: its end's, else its start's. */
export function ticketEndDay(ticket: Ticket): Day | null {
  const end = ticket.end || ticket.start;
  if (!end) return null;
  return timed(end) ? instantToDay(wallToInstant(end, ticket.timeZone)) : dayOf(end);
}

/** The instant a ticket starts, for its order and its notice: a day alone counts from its midnight. */
export function ticketStartInstant(ticket: Ticket): number | null {
  if (!ticket.start) return null;
  return wallToInstant(ticket.start, ticket.timeZone);
}

/** Why an item is in the archive, or null when it is not. */
export type ArchiveReason = 'byHand' | 'used' | 'past' | 'expired';

export function archiveReason(item: Pick<WalletItem, 'kind' | 'details'>, today: Day): ArchiveReason | null {
  const d = item.details;
  if (d.archivedOn) return 'byHand';
  if (item.kind === 'emergency' || (item.kind !== 'card' && item.kind !== 'giftCard' && item.kind !== 'coupon' && item.kind !== 'ticket')) return null;
  if (item.kind === 'coupon' && d.usedOn) return 'used';
  if (item.kind === 'ticket' && d.ticket) {
    const last = ticketEndDay(d.ticket);
    if (last && last < today) return 'past';
  }
  if (d.expiresOn && d.expiresOn < today) return 'expired';
  return null;
}

export const isArchived = (item: Pick<WalletItem, 'kind' | 'details'>, today: Day): boolean => archiveReason(item, today) !== null;

/** How far ahead a ticket leaves « À venir » for « Aujourd'hui »: a flight at 06:00 is on top the evening before. */
export const SOON_HOURS = 12;

export interface CardsPlan {
  /** The tickets of today (and those starting within `SOON_HOURS`), the soonest first. */
  readonly today: readonly WalletItem[];
  /** The tickets still to come, the soonest first. */
  readonly upcoming: readonly WalletItem[];
  /** The rest, as « Cartes » orders them: the emergency card, favourites, the most used. */
  readonly cards: readonly WalletItem[];
  /** What is over, the latest first. */
  readonly archived: readonly WalletItem[];
}

const startOf = (item: WalletItem): number => (item.details.ticket ? (ticketStartInstant(item.details.ticket) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER);

/** Tickets of one booking side by side (each passenger, each leg), the soonest booking first. */
function bySoonest(tickets: readonly WalletItem[]): WalletItem[] {
  return [...tickets].sort((a, b) => startOf(a) - startOf(b) || (a.details.ticket?.reference ?? '').localeCompare(b.details.ticket?.reference ?? '') || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

/** The day an archived item was over: by hand, used, its last day, its end. */
function overOn(item: WalletItem): string {
  const d = item.details;
  return d.archivedOn ?? d.usedOn ?? (d.ticket ? ticketEndDay(d.ticket) : null) ?? d.expiresOn ?? '';
}

/** « Cartes » laid out for now: its cards tier's live items only. */
export function planCards(items: readonly WalletItem[], now: number): CardsPlan {
  const today = todayOf(now);
  const soon = now + SOON_HOURS * 3_600_000;
  const live: WalletItem[] = [];
  const archived: WalletItem[] = [];
  const todays: WalletItem[] = [];
  const upcoming: WalletItem[] = [];
  for (const item of items) {
    if (item.deletedAt !== null || item.tier !== 'cards') continue;
    if (isArchived(item, today)) archived.push(item);
    else if (item.kind === 'ticket' && item.details.ticket?.start) {
      const first = ticketStartDay(item.details.ticket)!;
      const start = ticketStartInstant(item.details.ticket)!;
      if (first <= today || start <= soon) todays.push(item);
      else upcoming.push(item);
    } else live.push(item);
  }
  const ordered = orderCards(live, now);
  return {
    today: bySoonest(todays),
    upcoming: bySoonest(upcoming),
    cards: [...ordered.filter(item => item.kind === 'emergency'), ...ordered.filter(item => item.kind !== 'emergency')],
    archived: archived.sort((a, b) => overOn(b).localeCompare(overOn(a)) || b.editedAt - a.editedAt),
  };
}

/** Tickets bought together: the others sharing its reference, live, the item itself included. */
export function bookingOf(item: WalletItem, items: readonly WalletItem[]): WalletItem[] {
  const reference = item.details.ticket?.reference.trim().toUpperCase();
  if (item.kind !== 'ticket' || !reference) return [item];
  return bySoonest(items.filter(each => each.kind === 'ticket' && each.deletedAt === null && each.details.ticket?.reference.trim().toUpperCase() === reference));
}

/** Days from today to a ticket's first day: 0 today, 1 tomorrow; null without a start. */
export function daysToTicket(ticket: Ticket, today: Day): number | null {
  const first = ticketStartDay(ticket);
  return first ? daysBetween(today, first) : null;
}

/**
 * When a ticket's notice rings on the phone: two hours before a flight, an hour before a train, a bus
 * or a boat, two hours before an event; at 9:00 on its day when no hour is known. Null without a start,
 * or when that moment is past.
 */
export function ticketNoticeAt(ticket: Ticket, now: number): number | null {
  if (!ticket.start) return null;
  const ahead = ticket.mode === 'train' || ticket.mode === 'bus' || ticket.mode === 'boat' ? 60 : 120;
  const at = timed(ticket.start) ? wallToInstant(ticket.start, ticket.timeZone) - ahead * 60_000 : wallToInstant(`${ticket.start}T09:00`, ticket.timeZone);
  return at > now ? at : null;
}

/** A ticket's start or end from its form's day and hour: a wall time, a day alone, or ''. */
export const joinWhen = (day: Day | null, clock: string | null): string => (day ? (clock ? `${day}T${clock}` : day) : '');

/** The day and the hour a start or an end holds. */
export const splitWhen = (when: string): { readonly day: Day | null; readonly clock: string | null } => ({ day: when ? when.slice(0, 10) : null, clock: when.length > 10 ? when.slice(11, 16) : null });

/** An event's length when its ticket gives no end: an hour, or the whole day. */
const ASSUMED_MINUTES = 60;

/**
 * A ticket as Agenda's new event (`/agenda/new?…`, the phone's `unlease-agenda://new?…`): its title,
 * its hours in its zone, where it leaves from or takes place, its seat and booking in the notes.
 * Nothing is written before the person saves Agenda's form.
 */
export function ticketAgendaPairs(title: string, ticket: Ticket): [string, string][] {
  if (!ticket.start) return [];
  const timedStart = timed(ticket.start);
  const end = ticket.end && timed(ticket.end) === timedStart && ticket.end > ticket.start ? ticket.end : null;
  const pairs: [string, string][] = [
    ['title', title],
    ['start', ticket.start],
    ['end', timedStart ? (end ?? addMinutes(ticket.start, ASSUMED_MINUTES)) : addDays(end ?? ticket.start, 1)],
  ];
  if (timedStart && ticket.timeZone) pairs.push(['tz', ticket.timeZone]);
  const place = ticket.venue || ticket.from;
  if (place) pairs.push(['place', place]);
  const notes = [ticket.from && ticket.to ? `${ticket.from} → ${ticket.to}` : '', ticket.service, ticket.seat, ticket.reference].filter(Boolean).join('\n');
  if (notes) pairs.push(['notes', notes]);
  return pairs;
}

export const ticketAgendaQuery = (title: string, ticket: Ticket): string =>
  ticketAgendaPairs(title, ticket)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
