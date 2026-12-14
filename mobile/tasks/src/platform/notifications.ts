/**
 * Tasks' notifications through Notifee, armed on the phone itself, so they ring with no network:
 * a task's time (« Fait » and « Demain » on it, answered with the app closed), the morning's prompt to
 * plan the day and the evening's to look back on it. One trigger per notice, keyed so re-arming is
 * idempotent; exact alarms (USE_EXACT_ALARM from Android 13). Each kind on its own channel, a
 * reminder's category on every one.
 */
import notifee, { AlarmType, AndroidCategory, AndroidImportance, AndroidNotificationSetting, AuthorizationStatus, EventType, TriggerType, type Event, type Notification } from '@notifee/react-native';

import { t, tc } from '@unlease/core/i18n';
import type { NoticeKind } from '@unlease/tasks/services/notices';
import { launchActivity } from '@shared/platform/launcherIcon';

const CHANNELS: Readonly<Record<NoticeKind, string>> = { task: 'tasks', plan: 'tasks-plan', review: 'tasks-review' };
const ACTION_DONE = 'done';
const ACTION_TOMORROW = 'tomorrow';

let channels: Promise<void> | null = null;

function ensureChannels(): Promise<void> {
  channels ??= Promise.all([
    notifee.createChannel({ id: CHANNELS.task, name: t('Task reminders'), description: t('A task at the time you gave it'), importance: AndroidImportance.HIGH }),
    notifee.createChannel({ id: CHANNELS.plan, name: t('Plan your day'), description: t('Each morning you chose, to pick what the day is for'), importance: AndroidImportance.DEFAULT }),
    notifee.createChannel({ id: CHANNELS.review, name: t('Look back on the day'), description: t('Each evening you chose, to decide what becomes of what is left'), importance: AndroidImportance.DEFAULT }),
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

export interface TaskNotification {
  /** The notice's key (`task-<id>`, `plan-<day>`, `review-<day>`). */
  readonly id: string;
  readonly kind: NoticeKind;
  readonly at: number;
  readonly title: string;
  readonly body: string;
  readonly taskId: string | null;
  readonly day: string;
  /** A task of a list someone shares to view: it rings without « Fait » nor « Demain », which are not this person's to answer. */
  readonly readOnly?: boolean;
}

function notification(notice: TaskNotification): Notification {
  return {
    id: notice.id,
    title: notice.title,
    body: notice.body || undefined,
    data: { kind: notice.kind, day: notice.day, ...(notice.taskId ? { taskId: notice.taskId } : {}) },
    android: {
      channelId: CHANNELS[notice.kind],
      category: AndroidCategory.REMINDER,
      importance: notice.kind === 'task' ? AndroidImportance.HIGH : AndroidImportance.DEFAULT,
      smallIcon: 'ic_stat_tasks',
      pressAction: { id: 'default', launchActivity: launchActivity() },
      ...(notice.kind === 'task' && !notice.readOnly
        ? {
            actions: [
              { title: tc('task', 'Done'), pressAction: { id: ACTION_DONE } },
              { title: t('Tomorrow'), pressAction: { id: ACTION_TOMORROW } },
            ],
          }
        : {}),
    },
  };
}

export async function armNotice(notice: TaskNotification, exact: boolean): Promise<void> {
  await ensureChannels();
  await notifee.createTriggerNotification(notification(notice), {
    type: TriggerType.TIMESTAMP,
    timestamp: notice.at,
    alarmManager: { type: exact ? AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE : AlarmType.SET_AND_ALLOW_WHILE_IDLE },
  });
}

/** Shown at once: its moment went by while the phone could not arm it. */
export async function ringNoticeNow(notice: TaskNotification): Promise<void> {
  await ensureChannels();
  await notifee.cancelTriggerNotification(notice.id).catch(() => undefined);
  await notifee.displayNotification(notification(notice));
}

/** Gone whole: done or moved on another device, binned, or this phone told to stay quiet. */
export async function disarmNotice(id: string): Promise<void> {
  await notifee.cancelTriggerNotification(id);
  await notifee.cancelDisplayedNotification(id);
}

/** What a notification asks: open the task, the planner or the review; or answer a task's buttons. */
export type NoticeEvent =
  | { readonly kind: 'task'; readonly taskId: string }
  | { readonly kind: 'plan' }
  | { readonly kind: 'review'; readonly day: string }
  | { readonly kind: 'done'; readonly taskId: string; readonly id: string }
  | { readonly kind: 'tomorrow'; readonly taskId: string; readonly id: string };

function readData(data: Record<string, unknown> | undefined, action: string | undefined, id: string | undefined): NoticeEvent | null {
  if (!data) return null;
  const taskId = typeof data.taskId === 'string' ? data.taskId : null;
  if (data.kind === 'plan') return { kind: 'plan' };
  if (data.kind === 'review' && typeof data.day === 'string') return { kind: 'review', day: data.day };
  if (data.kind !== 'task' || !taskId) return null;
  if (action === ACTION_DONE) return { kind: 'done', taskId, id: id ?? `task-${taskId}` };
  if (action === ACTION_TOMORROW) return { kind: 'tomorrow', taskId, id: id ?? `task-${taskId}` };
  return { kind: 'task', taskId };
}

export function readEvent(event: Event): NoticeEvent | null {
  const notification = event.detail.notification;
  if (event.type === EventType.PRESS) return readData(notification?.data, undefined, notification?.id);
  if (event.type === EventType.ACTION_PRESS) return readData(notification?.data, event.detail.pressAction?.id, notification?.id);
  return null;
}

export function onForegroundEvent(listener: (event: NoticeEvent) => void): () => void {
  return notifee.onForegroundEvent(event => {
    const read = readEvent(event);
    if (read) listener(read);
  });
}

/** The notification that launched the app from cold, if any. */
export async function initialEvent(): Promise<NoticeEvent | null> {
  const initial = await notifee.getInitialNotification();
  if (!initial) return null;
  const action = initial.pressAction.id === 'default' ? undefined : initial.pressAction.id;
  return readData(initial.notification.data, action, initial.notification.id);
}
