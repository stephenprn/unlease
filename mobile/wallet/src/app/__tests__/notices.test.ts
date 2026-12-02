/**
 * Wallet's reminders armed on the phone (Notifee mocked): a card's end coming at 9:00 on its days
 * before, a ticket an hour before its train; gone once archived or deleted, or when this phone is told
 * to stay quiet; what was armed for a locked item kept until it opens again.
 */
import { wallToInstant } from '@unlease/calendar/services/time';
import { EMPTY_DETAILS, EMPTY_TICKET, type LockedItem, type WalletItem } from '@unlease/wallet/models/item';
import { closeDatabase, openDatabase } from '@shared/data/db/database';
import { resetReminders } from '@shared/platform/reminders';
import { bootstrap, resetBootstrap } from '@app/bootstrap';
import { reconcileNotices } from '@app/notices';
import { useLibraryStore } from '@app/store/libraryStore';
import { setPrefs } from '@app/store/prefs';

import { state as notifee, __reset as resetNotifee } from '../../../__mocks__/@notifee/react-native';
import { __reset as resetNative } from '../../../../shared/__mocks__/NativeReminders';

const ZONE = 'Europe/Paris';
const at = (wall: string): number => wallToInstant(wall, ZONE);
const NOW = at('2026-12-03T10:00');

const item = (id: string, over: Partial<Omit<WalletItem, 'details'>> & { details?: Partial<WalletItem['details']> }): WalletItem => ({
  id,
  locked: false,
  tier: 'cards',
  kind: over.kind ?? 'card',
  title: over.title ?? 'Bakery',
  notes: '',
  text: '',
  usage: { count: 0, at: null },
  favourite: false,
  fileIds: [],
  createdAt: 0,
  deletedAt: over.deletedAt ?? null,
  editedAt: 0,
  details: { ...EMPTY_DETAILS, ...over.details },
});

const show = (items: Record<string, WalletItem | LockedItem>): void => useLibraryStore.setState(state => ({ ...state, items }));

beforeEach(() => {
  resetNotifee();
  resetNative();
  resetReminders();
  closeDatabase();
  resetBootstrap();
  openDatabase({ name: 'app.sqlite' });
  bootstrap();
  setPrefs({ remindHere: true });
  jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: ZONE } as Intl.ResolvedDateTimeFormatOptions);
});

afterEach(() => jest.restoreAllMocks());

describe('Wallet’s reminders', () => {
  it('rings a card’s end ahead and a ticket before it leaves, and lets them go once over', async () => {
    const card = item('card', { details: { expiresOn: '2026-12-20' } });
    const train = item('train', { kind: 'ticket', title: '', details: { ticket: { ...EMPTY_TICKET, mode: 'train', start: '2026-12-04T14:00', timeZone: ZONE, from: 'Paris', to: 'Lyon', seat: '12/64' } } });
    show({ card, train });
    await reconcileNotices(NOW);
    expect(notifee.armed.get('wallet-end-card-7')).toMatchObject({ timestamp: at('2026-12-13T09:00'), data: { itemId: 'card' } });
    expect(notifee.armed.get('wallet-ticket-train')).toMatchObject({ timestamp: at('2026-12-04T13:00'), title: 'Paris → Lyon' });
    expect(notifee.armed.get('wallet-ticket-train')!.body).toContain('12/64');

    // The card archived by hand, the ticket deleted: both go.
    show({ card: { ...card, details: { ...card.details, archivedOn: '2026-12-03' } }, train: { ...train, deletedAt: NOW } });
    await reconcileNotices(NOW + 1000);
    expect(notifee.cancelled).toEqual(expect.arrayContaining(['wallet-end-card-7', 'wallet-ticket-train']));
  });

  it('keeps what was armed for a paper locked now, and stays quiet when told', async () => {
    const passport = { ...item('passport', { kind: 'passport', details: { expiresOn: '2027-03-01' } }), tier: 'papers' as const };
    show({ passport });
    await reconcileNotices(NOW);
    expect(notifee.armed.has('wallet-end-passport-30')).toBe(true);
    const locked: LockedItem = { id: 'passport', locked: true, tier: 'papers', fileIds: [], createdAt: 0, deletedAt: null, editedAt: 0 };
    show({ passport: locked });
    await reconcileNotices(NOW + 1000);
    expect(notifee.cancelled).not.toContain('wallet-end-passport-30');
    setPrefs({ remindHere: false });
    await reconcileNotices(NOW + 2000);
    expect(notifee.cancelled).toContain('wallet-end-passport-30');
  });
});
