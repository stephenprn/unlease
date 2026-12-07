/**
 * Wallet's reminders on this phone: a card's, a paper's or a coupon's end coming (`plannedReminders`:
 * its kind's days before, at 9:00), and a ticket shortly before it leaves (`ticketNoticeAt`). Planned
 * from what is open here, armed through the suite's alarm book (`planAlarms`): re-armed when a moment
 * or the words change, cancelled when the item is deleted, archived or its date removed, or the phone
 * told to stay quiet (Réglages). An item whose tier is locked now (the papers, with the app closed)
 * keeps what was armed for it: nothing is known of it until it is opened again. With the app closed,
 * the background sync and `remindersTask` do the same, with the cards open from the Keystore.
 */
import { t } from '@unlease/core/i18n';
import { deviceZone, today as todayOf, wallToInstant } from '@unlease/calendar/services/time';
import { plannedReminders } from '@unlease/wallet/services/expiry';
import { isArchived, ticketNoticeAt } from '@unlease/wallet/services/passes';
import { itemTitle, reminderWords, ticketWhenWords } from '@unlease/wallet/services/words';
import type { WalletItem } from '@unlease/wallet/models/item';
import { APP_NAME } from '@unlease/wallet/brand';
import { mustArmAgain, planAlarms, readBook, rememberMode, type AlarmEntry } from '@shared/app/alarms';
import { afterTheScreen } from '@shared/app/sync/backgroundTask';
import { pullNow } from '@shared/app/sync/syncManager';
import { showSnack } from '@shared/app/store/uiStore';
import { readPreferences, writePreference } from '@shared/data/repositories/stateRepository';
import { keepRemindersFresh } from '@shared/platform/reminders';
import { armNotice, canScheduleExact, disarmNotice, ensurePermission, ringNoticeNow, type WalletNotice } from '@platform/notifications';

import { bootstrap } from './bootstrap';
import { useLibraryStore } from './store/libraryStore';
import { setPrefs, usePrefsStore } from './store/prefs';
import { openCardsAtStart, useVaultStore } from './store/vault';

const ARMED = 'wallet.armed';
const BOOK = 'wallet';
/** The hour a reminder of an end rings, on its day. */
const MORNING = '09:00';
/** How often the reminders are seen to with the app closed: a ticket synced from another device is armed within it. */
export const REFRESH_MINUTES = 60;

const keyOf = (notice: WalletNotice): string => JSON.stringify([notice.at, notice.title, notice.body]);

/** The notices this phone should ring, by id, from what is open on it now. */
export function wantedNotices(now: number): Map<string, WalletNotice> {
  const wanted = new Map<string, WalletNotice>();
  if (!usePrefsStore.getState().remindHere) return wanted;
  const today = todayOf(now);
  const open = Object.values(useLibraryStore.getState().items).filter((item): item is WalletItem => !item.locked && item.deletedAt === null && !isArchived(item, today));
  for (const planned of plannedReminders(open, today)) {
    const item = open.find(each => each.id === planned.itemId)!;
    const words = reminderWords(planned.kind, itemTitle(item), planned.daysBefore);
    const id = `wallet-end-${planned.itemId}-${planned.daysBefore}`;
    wanted.set(id, { id, itemId: planned.itemId, at: wallToInstant(`${planned.day}T${MORNING}`, deviceZone()), title: words.title, body: words.body, ticket: false });
  }
  for (const item of open) {
    const ticket = item.details.ticket;
    const at = item.kind === 'ticket' && ticket ? ticketNoticeAt(ticket, now) : null;
    if (!ticket || at === null) continue;
    const id = `wallet-ticket-${item.id}`;
    const body = [ticketWhenWords(ticket, todayOf(at)), ticket.seat, ticket.gate].filter(Boolean).join(' · ');
    wanted.set(id, { id, itemId: item.id, at, title: itemTitle(item), body: body || t('Your ticket is ready in Wallet.'), ticket: true });
  }
  return wanted;
}

/** The item an armed notice belongs to. */
const itemIdOf = (id: string): string => id.replace(/^wallet-(?:end|ticket)-/, '').replace(/-\d+$/, '');

let running: Promise<void> = Promise.resolve();

export function reconcileNotices(now: number = Date.now()): Promise<void> {
  running = running.then(async () => {
    const exact = await canScheduleExact().catch(() => false);
    const mode = exact ? 'exact' : 'inexact';
    const { armAll, first } = await mustArmAgain(BOOK, mode);
    const armed = readBook(readPreferences()[ARMED]);
    const wanted = wantedNotices(now);
    const entries = new Map<string, AlarmEntry>([...wanted].map(([id, notice]) => [id, { at: notice.at, key: keyOf(notice) }]));
    // What was armed for an item locked now stays as it is: nothing is known of it until it opens.
    const items = useLibraryStore.getState().items;
    const remind = usePrefsStore.getState().remindHere;
    for (const [id, entry] of armed) if (remind && !entries.has(id) && items[itemIdOf(id)]?.locked) entries.set(id, entry);
    const plan = planAlarms(entries, armed, now, { armAll, ringLate: !first });
    const next: Record<string, string> = {};
    let failed = false;
    for (const [id, entry] of entries) if (armed.get(id)?.key === entry.key || entry.at <= now) next[id] = entry.key;
    for (const id of plan.arm) {
      const notice = wanted.get(id);
      if (!notice) continue;
      if (await armNotice(notice, exact).then(() => true, () => false)) next[id] = entries.get(id)!.key;
      else {
        delete next[id];
        failed = true;
      }
    }
    for (const id of plan.ringNow) {
      const notice = wanted.get(id);
      if (notice) await ringNoticeNow(notice).catch(() => undefined);
    }
    for (const id of plan.gone) await disarmNotice(id).catch(() => undefined);
    writePreference(ARMED, next);
    if (!failed) rememberMode(BOOK, mode);
    keepRemindersFresh(remind && Object.keys(next).length > 0 ? REFRESH_MINUTES : 0);
  });
  running = running.catch(() => undefined);
  return running;
}

/** With the app closed: the cards opened from the Keystore first, so their reminders can be planned. */
async function openCards(): Promise<void> {
  if (useVaultStore.getState().cards === null) await openCardsAtStart().catch(() => undefined);
}

/** The headless task (index.js, `remindersTask`): what other devices wrote pulled first, then the reminders armed. */
export async function runRemindersTask(): Promise<void> {
  if (!bootstrap().ok) return;
  await afterTheScreen();
  await openCards();
  await pullNow().catch(() => undefined);
  await reconcileNotices();
}

/** After a sync with the app closed: the cards opened, the reminders armed. */
export async function reconcileInBackground(): Promise<void> {
  await openCards();
  await reconcileNotices();
}

/** Ringing on this phone asks Android (13 and later) first; refused, it stays off and a slip says why. */
export async function remindHere(on: boolean): Promise<boolean> {
  if (!on) {
    setPrefs({ remindHere: false });
    return false;
  }
  const allowed = await ensurePermission();
  if (!allowed) {
    showSnack(t('{app}’s notifications are turned off: they are allowed in Android’s settings.', { app: APP_NAME }), undefined, { tone: 'warning' });
    setPrefs({ remindHere: false });
    return false;
  }
  setPrefs({ remindHere: true });
  return true;
}
