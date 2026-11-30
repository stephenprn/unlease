/**
 * A subject's news through Notifee, armed on the phone itself: it rings at its hour with no network
 * then (what it says came with the last sync). One trigger per briefing, keyed so re-arming is
 * idempotent. Exact alarms, so it rings at the hour chosen: granted at install from Android 13
 * (USE_EXACT_ALARM), asked on Android 12. A briefing's is a reminder (CATEGORY_REMINDER) on its own
 * channel; one marked important on a channel that may sound louder.
 */
import notifee, { AlarmType, AndroidCategory, AndroidImportance, AndroidNotificationSetting, AndroidStyle, AuthorizationStatus, EventType, TriggerType, type Event, type Notification } from '@notifee/react-native';

import { t } from '@unlease/core/i18n';
import { launchActivity } from '@shared/platform/launcherIcon';

const CHANNEL = 'news';
const IMPORTANT = 'news-important';

let channels: Promise<void> | null = null;

function ensureChannels(): Promise<void> {
  channels ??= Promise.all([
    notifee.createChannel({ id: CHANNEL, name: t('News'), description: t('What is new on the subjects you follow, at their hour'), importance: AndroidImportance.DEFAULT }),
    notifee.createChannel({ id: IMPORTANT, name: t('Important news'), description: t('Big news on a subject you follow: a release, a result, a date set'), importance: AndroidImportance.HIGH }),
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

export interface NewsNotification {
  /** `radar-<briefing>`. */
  readonly id: string;
  readonly subjectId: string;
  readonly at: number;
  readonly title: string;
  /** The news in one sentence. */
  readonly body: string;
  /** The headline and its first points, as the notification opens. */
  readonly long: string;
  readonly important: boolean;
}

function newsNotification(news: NewsNotification): Notification {
  return {
    id: news.id,
    title: news.title,
    body: news.body,
    data: { subjectId: news.subjectId },
    android: {
      channelId: news.important ? IMPORTANT : CHANNEL,
      category: AndroidCategory.REMINDER,
      importance: news.important ? AndroidImportance.HIGH : AndroidImportance.DEFAULT,
      smallIcon: 'ic_stat_radar',
      style: { type: AndroidStyle.BIGTEXT, text: news.long },
      // Several subjects ringing at one hour fold under one heading.
      groupId: 'radar-news',
      pressAction: { id: 'default', launchActivity: launchActivity() },
    },
  };
}

export async function armNews(news: NewsNotification, exact: boolean): Promise<void> {
  await ensureChannels();
  await notifee.createTriggerNotification(newsNotification(news), {
    type: TriggerType.TIMESTAMP,
    timestamp: news.at,
    alarmManager: { type: exact ? AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE : AlarmType.SET_AND_ALLOW_WHILE_IDLE },
  });
}

/** Shown at once: its hour went by while the phone had not synced yet. */
export async function ringNewsNow(news: NewsNotification): Promise<void> {
  await ensureChannels();
  await notifee.cancelTriggerNotification(news.id).catch(() => undefined);
  await notifee.displayNotification(newsNotification(news));
}

/** Its trigger only: one that rang stays in the shade until the person opens it. */
export async function forgetNews(id: string): Promise<void> {
  await notifee.cancelTriggerNotification(id);
}

/** Gone whole: read on another device, its subject binned or turned off. */
export async function disarmNews(id: string): Promise<void> {
  await notifee.cancelTriggerNotification(id);
  await notifee.cancelDisplayedNotification(id);
}

const subjectOf = (event: Event): string | null => {
  if (event.type !== EventType.PRESS) return null;
  const id = event.detail.notification?.data?.subjectId;
  return typeof id === 'string' ? id : null;
};

export function onForegroundPress(listener: (subjectId: string) => void): () => void {
  return notifee.onForegroundEvent(event => {
    const id = subjectOf(event);
    if (id) listener(id);
  });
}

/** The subject whose notification launched the app from cold, if any. */
export async function initialSubject(): Promise<string | null> {
  const initial = await notifee.getInitialNotification();
  const id = initial?.notification.data?.subjectId;
  return typeof id === 'string' ? id : null;
}

/** Notifee asks every app for a handler of what is pressed with the app closed: each press opens the app, which answers it. */
export function onBackgroundEvent(): void {
  notifee.onBackgroundEvent(async () => undefined);
}
