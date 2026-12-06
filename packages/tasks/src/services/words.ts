/**
 * What a task's row says of it, the same on both clients: its day as a chip (« Aujourd’hui »,
 * « Demain 18:00 », « lun. 8 décembre », late in the accent's ink), how often it was put off,
 * and the day's counts.
 */
import { t } from '@unlease/core/i18n';
import { dateShown } from '@unlease/core/services/dates';
import { plural } from '@unlease/core/services/format';
import { dateRun } from '@unlease/core/services/richText';
import type { Day, Task } from '../models/task';
import { momentOf } from './days';

export interface DueChip {
  readonly text: string;
  /** Its day is past. */
  readonly late: boolean;
  readonly today: boolean;
}

/** Its day and time as a chip, or null without a day. */
export function dueChip(task: Pick<Task, 'due' | 'time'>, today: Day, now: number): DueChip | null {
  if (!task.due) return null;
  const run = dateRun(task.due, task.time);
  if (!run) return null;
  return { text: dateShown(run, now), late: task.due < today, today: task.due === today };
}

/** « Reporté 3 fois ». */
export const deferralWords = (count: number): string => t('Put off {times}', { times: plural(count, 'time') });

/** « 3 sur 5 faites ». */
export const dayProgress = (done: number, total: number): string => t('{done} of {total} done', { done, total });

/** The moment a task's time rings, or null without a time. */
export const ringsAt = (task: Pick<Task, 'due' | 'time'>): number | null => (task.due && task.time ? momentOf(task.due, task.time) : null);
