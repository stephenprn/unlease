/**
 * Wallet's reminders through Notifee, armed on the phone itself: a card's or a paper's end coming
 * (`plannedReminders`), a ticket's departure (`ticketNoticeAt`). One trigger each, keyed so re-arming
 * is idempotent. Exact alarms, so a ticket's notice rings before it leaves: granted at install from
 * Android 13 (USE_EXACT_ALARM), asked on Android 12. A reminder (CATEGORY_REMINDER) on its own channel,
 * a ticket's on one that may sound louder.
 */
import notifee, { AlarmType, AndroidCategory, AndroidImportance, AndroidNotificationSetting, AuthorizationStatus, EventType, TriggerType, type Event, type Notification } from '@notifee/react-native';

import { t } from '@unlease/core/i18n';
import { launchActivity } from '@shared/platform/launcherIcon';

const ENDS = 'ends';
const TICKETS = 'tickets';

let channels: Promise<void> | null = null;

function ensureChannels(): Promise<void> {
  channels ??= Promise.all([
    notifee.createChannel({ id: ENDS, name: t('Cards and papers ending'), description: t('A card, a paper or a coupon about to end, ahead of time'), importance: AndroidImportance.DEFAULT }),
    notifee.createChannel({ id: TICKETS, name: t('Tickets'), description: t('A ticket shortly before its train, flight or event'), importance: AndroidImportance.HIGH }),
  ]).then(() => undefined);
  return channels;
}

/** Android 13 and later ask; older ones answer yes. */
export async function ensurePermission(): Promise<boolean> {
  try {
    const settings = await notifee.requestPermission();
    return settings.authorizationStatus === AuthorizationStatus.AUTHORIZED;
  } catch {
    return false;
  }
}

export async function canScheduleExact(): Promise<boolean> {
  const settings = await notifee.getNotificationSettings();
  return settings.android.alarm === AndroidNotificationSetting.ENABLED;
}

export interface WalletNotice {
  /** `wallet-end-<item>-<days>` or `wallet-ticket-<item>`. */
  readonly id: string;
  readonly itemId: string;
  readonly at: number;
  readonly title: string;
  readonly body: string;
  readonly ticket: boolean;
}

function noticeOf(notice: WalletNotice): Notification {
  return {
    id: notice.id,
    title: notice.title,
    body: notice.body,
    data: { itemId: notice.itemId },
    android: {
      channelId: notice.ticket ? TICKETS : ENDS,
      category: AndroidCategory.REMINDER,
      importance: notice.ticket ? AndroidImportance.HIGH : AndroidImportance.DEFAULT,
      smallIcon: 'ic_stat_wallet',
      pressAction: { id: 'default', launchActivity: launchActivity() },
    },
  };
}

export async function armNotice(notice: WalletNotice, exact: boolean): Promise<void> {
  await ensureChannels();
  await notifee.createTriggerNotification(noticeOf(notice), {
    type: TriggerType.TIMESTAMP,
    timestamp: notice.at,
    alarmManager: { type: exact ? AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE : AlarmType.SET_AND_ALLOW_WHILE_IDLE },
  });
}

/** Shown at once: its moment went by while the phone was off, and it is still worth it. */
export async function ringNoticeNow(notice: WalletNotice): Promise<void> {
  await ensureChannels();
  await notifee.cancelTriggerNotification(notice.id).catch(() => undefined);
  await notifee.displayNotification(noticeOf(notice));
}

/** Gone whole: its item deleted, archived, changed, or this phone told to stay quiet. */
export async function disarmNotice(id: string): Promise<void> {
  await notifee.cancelTriggerNotification(id);
  await notifee.cancelDisplayedNotification(id);
}

const itemOf = (event: Event): string | null => {
  if (event.type !== EventType.PRESS) return null;
  const id = event.detail.notification?.data?.itemId;
  return typeof id === 'string' ? id : null;
};

export function onForegroundPress(listener: (itemId: string) => void): () => void {
  return notifee.onForegroundEvent(event => {
    const id = itemOf(event);
    if (id) listener(id);
  });
}

/** The item whose notification launched the app from cold, if any. */
export async function initialItem(): Promise<string | null> {
  const initial = await notifee.getInitialNotification();
  const id = initial?.notification.data?.itemId;
  return typeof id === 'string' ? id : null;
}

/** Notifee asks every app for a handler of what is pressed with the app closed: each press opens the app, which answers it. */
export function onBackgroundEvent(): void {
  notifee.onBackgroundEvent(async () => undefined);
}
