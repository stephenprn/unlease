/**
 * The cook mode's timers through Notifee, armed on the phone itself, keyed by the timer's id: an
 * alarm (CATEGORY_ALARM), which « Ne pas déranger » lets through as it is set to. Exact alarms, so a
 * timer rings on the minute: granted at install from Android 13 (USE_EXACT_ALARM, AndroidManifest.xml),
 * asked on Android 12. Notes held reminders before they became Tasks' (dated tasks): `disarm` takes
 * back one this phone armed then (`retireReminders`).
 */
import notifee, {
  AlarmType,
  AndroidCategory,
  AndroidImportance,
  AndroidNotificationSetting,
  AuthorizationStatus,
  TriggerType,
  type Notification,
} from '@notifee/react-native';

import { t } from '@unlease/core/i18n';
import { launchActivity } from '@shared/platform/launcherIcon';

export async function ensurePermission(): Promise<boolean> {
  const settings = await notifee.requestPermission();
  return settings.authorizationStatus === AuthorizationStatus.AUTHORIZED;
}

export async function canScheduleExact(): Promise<boolean> {
  const settings = await notifee.getNotificationSettings();
  return settings.android.alarm === AndroidNotificationSetting.ENABLED;
}

export async function openExactAlarmSettings(): Promise<void> {
  await notifee.openAlarmPermissionSettings();
}

/** A maker's own battery settings (Samsung's sleeping apps, Xiaomi's autostart…), when Notifee knows this phone's page; null elsewhere (a Pixel). */
export async function makerBatterySettings(): Promise<(() => void) | null> {
  const info = await notifee.getPowerManagerInfo();
  return info.activity ? () => void notifee.openPowerManagerSettings().catch(() => undefined) : null;
}

/** The channel notes' reminders rang on, before they were Tasks': out of Android's settings, once nothing rings on it. */
export async function forgetReminderChannel(): Promise<void> {
  await notifee.deleteChannel('reminders');
}

/** A note's reminder this phone armed before reminders were Tasks': taken back, shown or still to come. */
export async function disarm(noteId: string): Promise<void> {
  await notifee.cancelTriggerNotification(noteId);
  await notifee.cancelDisplayedNotification(noteId);
}

const TIMER_CHANNEL = 'timers';
let timerChannelReady: Promise<string> | null = null;

function ensureTimerChannel(): Promise<string> {
  timerChannelReady ??= notifee.createChannel({
    id: TIMER_CHANNEL,
    name: t('Timers'),
    description: t('Timers started while cooking'),
    importance: AndroidImportance.HIGH,
    sound: 'default',
    vibration: true,
  });
  return timerChannelReady;
}

export interface TimerAlarm {
  readonly id: string;
  /** What it timed: « Étape 3 ». */
  readonly label: string;
  readonly endsAt: number;
}

/** Pressing it brings the app back; shown a second time (the app rang it first), it stays quiet. */
function timerNotification(alarm: TimerAlarm, channelId: string): Notification {
  return {
    id: alarm.id,
    title: t('Timer done'),
    body: alarm.label,
    data: { timerId: alarm.id },
    android: {
      channelId,
      // An alarm: « Ne pas déranger » lets it ring even set to alarms only.
      category: AndroidCategory.ALARM,
      importance: AndroidImportance.HIGH,
      smallIcon: 'ic_stat_carnet',
      onlyAlertOnce: true,
      pressAction: { id: 'default', launchActivity: launchActivity() },
    },
  };
}

/**
 * A kitchen timer's ring, heard with the phone locked or the app away: an alarm clock's alarm
 * (`setAlarmClock`), the one Android never holds back, Doze left before it and a battery set to
 * « Restreinte » letting it through; the status bar shows the clock while it runs, as a timer.
 */
export async function scheduleTimerAlarm(alarm: TimerAlarm): Promise<void> {
  // Notifee refuses a moment already past (a short timer that waited on the permission's question).
  if (alarm.endsAt <= Date.now() + 1000) return;
  const channelId = await ensureTimerChannel();
  const exact = await canScheduleExact().catch(() => false);
  await notifee.createTriggerNotification(timerNotification(alarm, channelId), {
    type: TriggerType.TIMESTAMP,
    timestamp: alarm.endsAt,
    alarmManager: { type: exact ? AlarmType.SET_ALARM_CLOCK : AlarmType.SET_AND_ALLOW_WHILE_IDLE },
  });
}

/** A timer the app saw end: its ring now, since an inexact alarm (no exact-alarm grant) can come minutes late. */
export async function ringTimerNow(alarm: TimerAlarm): Promise<void> {
  const channelId = await ensureTimerChannel();
  await notifee.cancelTriggerNotification(alarm.id);
  await notifee.displayNotification(timerNotification(alarm, channelId));
}

/** Stopped before it rang, or dismissed once it had: its ring goes, and its notification if it showed. */
export async function cancelTimerAlarm(id: string): Promise<void> {
  await notifee.cancelTriggerNotification(id);
  await notifee.cancelDisplayedNotification(id);
}
