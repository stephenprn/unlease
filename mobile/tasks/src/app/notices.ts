/**
 * What rings on this phone: the plan is the package's (`planNotices`: a task's time, the morning's
 * prompt, the evening's review, on the weekdays the settings name), armed through the suite's alarm
 * book (`planAlarms`): each re-armed when its moment or its words change, cancelled when its task is
 * done, moved or binned on any device, when the day was planned or looked back on, or when this phone
 * is told to stay quiet. What this phone armed is kept with its preferences. With the app closed, the
 * background sync and `remindersTask` do the same; a task's « Fait » and « Demain » answer there too.
 */
import { t } from '@unlease/core/i18n';
import { DEFAULT_LIST_ID, type Day } from '@unlease/tasks/models/task';
import { DEFAULT_LIST, listTitle } from '@unlease/tasks/services/lists';
import { APP_NAME } from '@unlease/tasks/brand';
import { planNotices } from '@unlease/tasks/services/notices';
import { mustArmAgain, planAlarms, readBook, rememberMode, type AlarmEntry } from '@shared/app/alarms';
import { afterTheScreen } from '@shared/app/sync/backgroundTask';
import { flushNow, pullNow } from '@shared/app/sync/syncManager';
import { showSnack } from '@shared/app/store/uiStore';
import { readPreferences, writePreference } from '@shared/data/repositories/stateRepository';
import { keepRemindersFresh } from '@shared/platform/reminders';
import { armNotice, canScheduleExact, disarmNotice, ensurePermission, ringNoticeNow, type NoticeEvent, type TaskNotification } from '@platform/notifications';

import { bootstrap } from './bootstrap';
import { putOffTask, settleDays, toggleDone } from './store/actions';
import { useLibraryStore } from './store/libraryStore';
import { setPrefs, usePrefsStore } from './store/prefs';
import { viewedLists } from './viewing';

const ARMED = 'tasks.armed';
const BOOK = 'tasks';
/** How often the notices are seen to with the app closed: a new day's plan and review are armed then. */
export const REFRESH_MINUTES = 60;

// Armed again when its buttons come or go (a list shared to view, then to edit); the key of every other notice is as it was.
const keyOf = (notice: TaskNotification): string => JSON.stringify(notice.readOnly ? [notice.at, notice.title, notice.body, 'read'] : [notice.at, notice.title, notice.body]);

/** The notifications this phone should ring, by id, from what it holds now. */
export function wantedNotices(now: number): Map<string, TaskNotification> {
  const wanted = new Map<string, TaskNotification>();
  if (!usePrefsStore.getState().ringsHere) return wanted;
  const { tasks, days, settings, lists } = useLibraryStore.getState();
  const closed = new Set<Day>(Object.values(days).filter(day => day.deletedAt === null && day.closedAt !== null).map(day => day.day));
  const viewed = viewedLists();
  for (const notice of planNotices(Object.values(tasks), settings, closed, now)) {
    // A task's own words under its title, else its list's name, so the notification never stands bare.
    const task = notice.taskId ? tasks[notice.taskId] : undefined;
    const list = task ? (lists[task.listId] ?? (task.listId === DEFAULT_LIST_ID ? DEFAULT_LIST : undefined)) : undefined;
    const body = notice.body || (list ? listTitle(list) : '');
    wanted.set(notice.key, { id: notice.key, kind: notice.kind, at: notice.at, title: notice.title, body, taskId: notice.taskId, day: notice.day, ...(task && viewed.has(task.listId) ? { readOnly: true } : {}) });
  }
  return wanted;
}

let running: Promise<void> = Promise.resolve();

export function reconcileNotices(now: number = Date.now()): Promise<void> {
  running = running.then(async () => {
    const exact = await canScheduleExact().catch(() => false);
    const mode = exact ? 'exact' : 'inexact';
    const { armAll, first } = await mustArmAgain(BOOK, mode);
    const armed = readBook(readPreferences()[ARMED]);
    const wanted = wantedNotices(now);
    const entries = new Map<string, AlarmEntry>([...wanted].map(([id, notice]) => [id, { at: notice.at, key: keyOf(notice) }]));
    const plan = planAlarms(entries, armed, now, { armAll, ringLate: !first });
    const next: Record<string, string> = {};
    let failed = false;
    for (const [id, entry] of entries) if (armed.get(id)?.key === entry.key || entry.at <= now) next[id] = entry.key;
    for (const id of plan.arm) {
      if (await armNotice(wanted.get(id)!, exact).then(() => true, () => false)) next[id] = entries.get(id)!.key;
      else {
        delete next[id];
        failed = true;
      }
    }
    for (const id of plan.ringNow) await ringNoticeNow(wanted.get(id)!).catch(() => undefined);
    for (const id of plan.gone) await disarmNotice(id).catch(() => undefined);
    writePreference(ARMED, next);
    if (!failed) rememberMode(BOOK, mode);
    const { settings } = useLibraryStore.getState();
    const rings = usePrefsStore.getState().ringsHere && (settings.planOn || settings.reviewOn || entries.size > 0);
    keepRemindersFresh(rings ? REFRESH_MINUTES : 0);
  });
  running = running.catch(() => undefined);
  return running;
}

/** A task's « Fait » or « Demain » pressed on its notification, the app open or not. */
export async function answerNotice(event: NoticeEvent, now: number = Date.now()): Promise<void> {
  if (event.kind !== 'done' && event.kind !== 'tomorrow') return;
  await disarmNotice(event.id).catch(() => undefined);
  // A notification armed before its list became one to view only: its buttons answer nothing.
  const task = useLibraryStore.getState().tasks[event.taskId];
  if (task && viewedLists().has(task.listId)) return;
  if (event.kind === 'done') toggleDone(event.taskId, now);
  else putOffTask(event.taskId, undefined, now);
  await reconcileNotices(now);
  // The answer reaches the other devices now, not when the app is next opened.
  await flushNow().catch(() => undefined);
}

/** The headless task (index.js, `remindersTask`): what the other devices did pulled first, the day settled, then the notices armed. */
export async function runRemindersTask(): Promise<void> {
  if (!bootstrap().ok) return;
  await afterTheScreen();
  await pullNow().catch(() => undefined);
  settleDays();
  await reconcileNotices();
}

/** Ringing on this phone asks Android (13 and later) first; refused, it stays off and a slip says why. */
export async function ringHere(on: boolean): Promise<boolean> {
  if (!on) {
    setPrefs({ ringsHere: false });
    return false;
  }
  const allowed = await ensurePermission();
  if (!allowed) {
    showSnack(t('{app}’s notifications are turned off: they are allowed in Android’s settings.', { app: APP_NAME }), undefined, { tone: 'warning' });
    setPrefs({ ringsHere: false });
    return false;
  }
  setPrefs({ ringsHere: true });
  return true;
}
