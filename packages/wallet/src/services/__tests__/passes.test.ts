import { EMPTY_DETAILS, EMPTY_TICKET, type Ticket, type WalletItem } from '../../models/item';
import { readDetails } from '../../sync/entities';
import { archiveReason, bookingOf, planCards, ticketNoticeAt, ticketStartDay } from '../passes';
import { readPoints, routeWords, ticketWhenWords } from '../words';

const ticket = (over: Partial<Ticket>): Ticket => ({ ...EMPTY_TICKET, timeZone: 'Europe/Paris', ...over });

const item = (over: Partial<Omit<WalletItem, 'details'>> & { details?: Partial<WalletItem['details']> } = {}): WalletItem => ({
  id: over.id ?? 'i',
  locked: false,
  tier: 'cards',
  kind: over.kind ?? 'card',
  title: over.title ?? '',
  notes: '',
  text: '',
  usage: over.usage ?? { count: 0, at: null },
  favourite: over.favourite ?? false,
  fileIds: [],
  createdAt: 0,
  deletedAt: over.deletedAt ?? null,
  editedAt: over.editedAt ?? 0,
  details: { ...EMPTY_DETAILS, ...over.details },
});

// 2026-12-03 10:00 in Paris.
const NOW = Date.UTC(2026, 11, 3, 9, 0);
const TODAY = '2026-12-03';

describe('the archive', () => {
  it('takes what is over, and nothing else', () => {
    expect(archiveReason(item({ kind: 'coupon', details: { usedOn: '2026-12-01' } }), TODAY)).toBe('used');
    expect(archiveReason(item({ kind: 'coupon', details: { expiresOn: '2026-12-02' } }), TODAY)).toBe('expired');
    expect(archiveReason(item({ kind: 'coupon', details: { expiresOn: TODAY } }), TODAY)).toBeNull();
    expect(archiveReason(item({ kind: 'ticket', details: { ticket: ticket({ start: '2026-12-02T18:00' }) } }), TODAY)).toBe('past');
    expect(archiveReason(item({ kind: 'ticket', details: { ticket: ticket({ start: '2026-12-01', end: '2026-12-03' }) } }), TODAY)).toBeNull();
    expect(archiveReason(item({ kind: 'card', details: { expiresOn: '2026-11-30' } }), TODAY)).toBe('expired');
    expect(archiveReason(item({ kind: 'card', details: { archivedOn: '2026-11-30' } }), TODAY)).toBe('byHand');
    // The emergency card never goes, whatever its date.
    expect(archiveReason(item({ kind: 'emergency', details: { expiresOn: '2020-01-01' } }), TODAY)).toBeNull();
  });
});

describe('« Cartes »', () => {
  it('puts today’s tickets on top, the next ones after, then the cards, the archive apart', () => {
    const plan = planCards(
      [
        item({ id: 'card', kind: 'card', title: 'Bakery' }),
        item({ id: 'sos', kind: 'emergency' }),
        item({ id: 'later', kind: 'ticket', details: { ticket: ticket({ start: '2026-12-20T08:00' }) } }),
        item({ id: 'tonight', kind: 'ticket', details: { ticket: ticket({ start: '2026-12-03T20:00' }) } }),
        item({ id: 'dawn', kind: 'ticket', details: { ticket: ticket({ start: '2026-12-03T06:00' }) } }),
        // Tomorrow 6:00 is within 12 hours of 22:00, not of 10:00.
        item({ id: 'tomorrow', kind: 'ticket', details: { ticket: ticket({ start: '2026-12-04T06:00' }) } }),
        item({ id: 'used', kind: 'coupon', details: { usedOn: '2026-12-02' } }),
        item({ id: 'gone', kind: 'card', deletedAt: 1 }),
      ],
      NOW,
    );
    expect(plan.today.map(each => each.id)).toEqual(['dawn', 'tonight']);
    expect(plan.upcoming.map(each => each.id)).toEqual(['tomorrow', 'later']);
    expect(plan.cards.map(each => each.id)).toEqual(['sos', 'card']);
    expect(plan.archived.map(each => each.id)).toEqual(['used']);
    const evening = planCards([item({ id: 'tomorrow', kind: 'ticket', details: { ticket: ticket({ start: '2026-12-04T06:00' }) } })], Date.UTC(2026, 11, 3, 21, 0));
    expect(evening.today.map(each => each.id)).toEqual(['tomorrow']);
  });

  it('groups the tickets of one booking', () => {
    const a = item({ id: 'a', kind: 'ticket', details: { ticket: ticket({ start: '2026-12-20T08:00', reference: 'qxz12a' }) } });
    const b = item({ id: 'b', kind: 'ticket', details: { ticket: ticket({ start: '2026-12-20T08:00', reference: 'QXZ12A' }) } });
    const c = item({ id: 'c', kind: 'ticket', details: { ticket: ticket({ start: '2026-12-20T08:00', reference: 'OTHER' }) } });
    expect(bookingOf(a, [a, b, c]).map(each => each.id)).toEqual(['a', 'b']);
  });
});

describe('tickets', () => {
  it('counts a ticket’s day where the device is', () => {
    // 01:30 in Tokyo is the evening before in Paris.
    expect(ticketStartDay(ticket({ start: '2026-12-04T01:30', timeZone: 'Asia/Tokyo' }))).toBe(new Date(Date.UTC(2026, 11, 3, 16, 30)).toISOString().slice(0, 10));
    expect(ticketStartDay(ticket({ start: '2026-12-04' }))).toBe('2026-12-04');
  });

  it('rings ahead of a journey, on the morning of a day without an hour', () => {
    expect(ticketNoticeAt(ticket({ mode: 'flight', start: '2026-12-03T14:00' }), NOW)).toBe(Date.UTC(2026, 11, 3, 11, 0));
    expect(ticketNoticeAt(ticket({ mode: 'train', start: '2026-12-03T14:00' }), NOW)).toBe(Date.UTC(2026, 11, 3, 12, 0));
    expect(ticketNoticeAt(ticket({ mode: 'event', start: '2026-12-05' }), NOW)).toBe(Date.UTC(2026, 11, 5, 8, 0));
    expect(ticketNoticeAt(ticket({ mode: 'train', start: '2026-12-03T10:30' }), NOW)).toBeNull();
  });

  it('says when and where', () => {
    expect(ticketWhenWords(ticket({ start: '2026-12-03T14:30', end: '2026-12-03T16:32' }), TODAY)).toBe('Aujourd’hui · 14:30 – 16:32');
    expect(ticketWhenWords(ticket({ start: '2026-12-04T07:12' }), TODAY)).toBe('Demain · 07:12');
    expect(routeWords(ticket({ from: 'Paris', to: 'Lyon' }))).toBe('Paris → Lyon');
    expect(routeWords(ticket({ venue: 'Zénith' }))).toBe('Zénith');
  });
});

describe('details', () => {
  it('reads the new parts back, and what is wrong as empty', () => {
    const read = readDetails({ points: 1240, pointsOn: '2026-12-01', level: 'Gold', tap: true, pin: '1234', ticket: { mode: 'train', start: '2026-12-03T14:30', timeZone: 'Europe/Paris', seat: '12/64' } });
    expect(read).toMatchObject({ points: 1240, pointsOn: '2026-12-01', level: 'Gold', tap: true, pin: '1234' });
    expect(read.ticket).toMatchObject({ mode: 'train', start: '2026-12-03T14:30', seat: '12/64', end: '' });
    expect(readDetails({ points: 'many', tap: 'yes', ticket: { mode: 'rocket', start: 'soon' } })).toMatchObject({ points: null, tap: false, ticket: { mode: 'other', start: '' } });
    // An item written before these parts reads them as empty.
    expect(readDetails({ issuer: 'Shop' })).toMatchObject({ pin: '', points: null, ticket: null, archivedOn: null, usedOn: null });
  });

  it('reads points as typed', () => {
    expect(readPoints('1 240')).toBe(1240);
    expect(readPoints('12,5')).toBe(12.5);
    expect(readPoints('beaucoup')).toBeNull();
  });
});
