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
import { lastDoneWords, nextAfter, repeatWords } from './repeat';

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

/** What a row can say under a title, by kind (each client draws its glyph). */
export type RowFactKind = 'due' | 'deferrals' | 'repeat' | 'subtasks' | 'list' | 'notes';

export interface RowFact {
  readonly kind: RowFactKind;
  readonly text: string;
  /** Its day is past (a `due` fact): drawn in the accent's ink, its words read « En retard ». */
  readonly late?: boolean;
}

/** The most a row says under its title (DESIGN.md, « The Quiet Interface »). */
export const ROW_FACTS = 2;

export interface RowFactsOptions {
  /** Its list's name, where tasks of several lists mix; null where it goes without saying. */
  readonly listName?: string | null;
  /** Shown in « Ma journée »: today goes without saying, so a day of today shows its time alone, or nothing. */
  readonly inDay?: boolean;
  /** Its subtasks counted, when it has some. */
  readonly subtasks?: { readonly done: number; readonly total: number } | null;
  /** Ticked as it shows (a routine done today): how often it was put off no longer matters. */
  readonly done?: boolean;
}

/**
 * What a task's row says under its title, the most telling first and never more than `ROW_FACTS`:
 * its day (late or coming), how often it was put off, when a routine was last done, its subtasks, its
 * list, the first line of its details. A fact that is empty or goes without saying is never shown.
 */
export function rowFacts(task: Task, today: Day, now: number, options: RowFactsOptions = {}): RowFact[] {
  const facts: RowFact[] = [];
  const chip = dueChip(task, today, now);
  if (chip) {
    if (!(options.inDay && chip.today)) facts.push({ kind: 'due', text: chip.text, late: chip.late });
    else if (task.time) facts.push({ kind: 'due', text: task.time });
  }
  if (task.deferrals > 0 && !task.done && !options.done) facts.push({ kind: 'deferrals', text: deferralWords(task.deferrals) });
  if (task.repeat) facts.push({ kind: 'repeat', text: lastDoneWords(task, today) });
  if (options.subtasks && options.subtasks.total > 0) facts.push({ kind: 'subtasks', text: t('{done}/{total}', { done: options.subtasks.done, total: options.subtasks.total }) });
  if (options.listName) facts.push({ kind: 'list', text: options.listName });
  const firstLine = task.notes.trim().split('\n')[0]?.trim() ?? '';
  if (firstLine) facts.push({ kind: 'notes', text: firstLine });
  return facts.slice(0, ROW_FACTS);
}

/**
 * What a routine's row says under its title, in « Récurrentes »: when it was last done, then its next
 * day when one is known, else its rhythm. Its list is left to its form; the gauge says how due it is.
 */
export function routineFacts(task: Task, today: Day, now: number): string[] {
  if (!task.repeat) return [];
  const next = task.repeat.mode === 'after' ? nextAfter(task, today) : task.repeat.mode === 'schedule' ? task.due : null;
  const nextRun = next && next > today ? dateRun(next) : null;
  const second = nextRun ? t('next {day}', { day: dateShown(nextRun, now).toLowerCase() }) : repeatWords(task.repeat);
  return [lastDoneWords(task, today), second];
}
