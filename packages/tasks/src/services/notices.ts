/**
 * What rings on a phone (`planNotices`), planned once here so every phone rings the same: a task's
 * time on its day (open, not in the bin; with « Fait » and « Demain » on the notification), the
 * morning's prompt to plan the day, and the evening's to look back on it, on the weekdays the
 * settings name. The prompts say what waits (« 2 restées d’hier · 3 pour aujourd’hui », « 4 faites,
 * 2 à décider ») and stay quiet when there is nothing to say: a day already planned is not prompted
 * again, a day with nothing planned has nothing to look back on. The web rings nothing.
 */
import { plural } from '@unlease/core/services/format';
import { t } from '@unlease/core/i18n';
import type { TasksSettings } from '../models/settings';
import { isOpen, type Day, type Task } from '../models/task';
import { addDays, momentOf, todayOf, weekdayOf } from './days';
import { fallsOn, inDay, isLeftover } from './plan';
import { doneOn } from './repeat';

export type NoticeKind = 'task' | 'plan' | 'review';

export interface TaskNotice {
  /** Stable for the same thing at the same moment: `task-<id>`, `plan-<day>`, `review-<day>`. */
  readonly key: string;
  readonly kind: NoticeKind;
  readonly at: number;
  readonly title: string;
  readonly body: string;
  readonly taskId: string | null;
  readonly day: Day;
}

/** How far ahead a phone arms (the hourly refresh arms what comes into it). */
export const NOTICE_DAYS = 8;

/** A moment gone by is still rung this long after it (the phone was off). */
export const LATE_GRACE_MS = 3 * 60 * 60 * 1000;

const dayOfMoment = (at: number): Day => todayOf(at);

/** What the morning prompt says of `day`, or null when there is nothing to plan: it is planned already. */
function planBody(tasks: readonly Task[], day: Day): string | null {
  const planned = tasks.filter(task => isOpen(task) && task.parentId === null && task.planned === day).length;
  if (planned > 0) return null;
  const left = tasks.filter(task => isLeftover(task, day)).length;
  const falling = tasks.filter(task => isOpen(task) && task.parentId === null && fallsOn(task, day) && task.planned === null).length;
  const parts: string[] = [];
  if (left > 0) parts.push(plural(left, 'task left from before', 'tasks left from before'));
  if (falling > 0) parts.push(t('{tasks} for today', { tasks: plural(falling, 'task') }));
  return parts.length > 0 ? parts.join(' · ') : t('Pick what today is for.');
}

/** What the evening prompt says of `day`, or null when nothing was planned for it. */
function reviewBody(tasks: readonly Task[], day: Day): string | null {
  const ofDay = tasks.filter(task => inDay(task, day, doneOn(task, day, dayOfMoment)));
  if (ofDay.length === 0) return null;
  const done = ofDay.filter(task => doneOn(task, day, dayOfMoment)).length;
  const left = ofDay.length - done;
  if (left === 0) return t('All {count} done. Well done.', { count: done });
  return t('{done} done, {left} to decide', { done, left });
}

/**
 * Every notice from `now` over the next days (and those gone by unrung within the grace), by moment.
 * A day already looked back on (`closed`) gets no evening prompt.
 */
export function planNotices(tasks: readonly Task[], settings: TasksSettings, closed: ReadonlySet<Day>, now: number): TaskNotice[] {
  const today = todayOf(now);
  const from = now - LATE_GRACE_MS;
  const out: TaskNotice[] = [];
  const last = addDays(today, NOTICE_DAYS);
  for (const task of tasks) {
    if (!isOpen(task) || !task.due || !task.time || task.due > last) continue;
    if (task.repeat && task.repeat.mode !== 'schedule') continue;
    const at = momentOf(task.due, task.time);
    if (at < from) continue;
    out.push({ key: `task-${task.id}`, kind: 'task', at, title: task.title || t('Untitled task'), body: task.notes.split('\n')[0]?.trim() ?? '', taskId: task.id, day: task.due });
  }
  for (let offset = 0; offset <= NOTICE_DAYS; offset += 1) {
    const day = addDays(today, offset);
    const weekday = weekdayOf(day);
    if (settings.planOn && settings.planDays.includes(weekday)) {
      const at = momentOf(day, settings.planAt);
      const body = at >= from ? planBody(tasks, day) : null;
      if (body !== null) out.push({ key: `plan-${day}`, kind: 'plan', at, title: t('Plan your day'), body, taskId: null, day });
    }
    if (settings.reviewOn && settings.reviewDays.includes(weekday) && !closed.has(day)) {
      const at = momentOf(day, settings.reviewAt);
      // Only today's can say anything: tomorrow's plan is not made yet.
      const body = at >= from && day === today ? reviewBody(tasks, day) : null;
      if (body !== null) out.push({ key: `review-${day}`, kind: 'review', at, title: t('How did today go?'), body, taskId: null, day });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
