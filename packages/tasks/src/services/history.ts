/**
 * The days as they went (« Historique »): each day's plan and what became of it, what was done
 * besides, and the word left on it. A day is kept as a `taskDay` record once something is decided
 * about it (a task put off from it, its review, a later day looked at), so it stays true whatever
 * happens to its tasks afterwards; until then (today) it is read from the tasks themselves. What was
 * done any day is also read from the tasks (`doneAt`, `doneDays`), so a day nobody reviewed still
 * shows its work.
 */
import type { Fields } from '@unlease/core/sync/record';
import { TASK_DAY_TYPE, taskDayId, type DayEntry, type DayOutcome, type TaskDay } from '../models/day';
import { isLive, type Day, type Task } from '../models/task';
import { entriesFields } from '../sync/entities';
import { isLeftover } from './plan';

export interface DayChange {
  readonly type: typeof TASK_DAY_TYPE;
  readonly id: string;
  readonly patch: Fields;
}

const entryOf = (task: Task, planned: boolean, outcome: DayOutcome, to?: Day): DayEntry => ({
  task: task.id,
  title: task.title,
  list: task.listId,
  planned,
  outcome,
  ...(to ? { to } : {}),
  ...(task.repeat ? { routine: true } : {}),
});

/** Done on `day`, read from the task: closed that day, or one of a task that comes back's days. */
export const doneThatDay = (task: Task, day: Day, dayOf: (at: number) => Day): boolean =>
  task.deletedAt === null && (task.repeat ? task.doneDays.includes(day) : task.done && task.doneAt !== null && dayOf(task.doneAt) === day);

/**
 * `day`'s entries as the tasks tell them now, laid over what was kept: a task done that day is
 * `done`; one still planned for it and open is `open`; a decision taken now (`decided`) wins over
 * both; what was kept of a task that changed since stays (its later life is another day's).
 */
export function dayEntries(day: Day, tasks: readonly Task[], kept: readonly DayEntry[], decided: readonly DayEntry[], dayOf: (at: number) => Day): DayEntry[] {
  const byTask = new Map<string, DayEntry>();
  for (const entry of kept) byTask.set(entry.task, entry);
  for (const task of tasks) {
    if (task.parentId !== null) continue;
    const before = byTask.get(task.id);
    const planned = before?.planned === true || task.planned === day;
    if (doneThatDay(task, day, dayOf)) byTask.set(task.id, entryOf(task, planned, 'done'));
    else if (task.planned === day && isLive(task) && !task.done && !before) byTask.set(task.id, entryOf(task, true, 'open'));
  }
  for (const entry of decided) {
    const before = byTask.get(entry.task);
    byTask.set(entry.task, { ...entry, planned: entry.planned || before?.planned === true });
  }
  // The day's plan first, in the order decided; then what was done besides.
  return [...byTask.values()].sort((a, b) => Number(b.planned) - Number(a.planned));
}

/** The record keeping `day` as it went, with these entries (and closed now, at its review). */
export function dayChange(day: Day, entries: readonly DayEntry[], closedAt: number | null, note?: string): DayChange {
  const patch: Fields = { day, entries: entriesFields(entries), deletedAt: null };
  if (closedAt !== null) patch.closedAt = closedAt;
  if (note !== undefined) patch.note = note;
  return { type: TASK_DAY_TYPE, id: taskDayId(day), patch };
}

/** What the outcome of a task decided at a review is, from the change made to it. */
export function outcomeOf(task: Task, to: Day | null, today: Day, kind: 'tomorrow' | 'moved' | 'list' | 'dropped' | 'done'): DayEntry {
  return entryOf(task, true, kind, kind === 'tomorrow' || kind === 'moved' ? (to ?? today) : undefined);
}

export interface HistoryDay {
  readonly day: Day;
  readonly entries: readonly DayEntry[];
  readonly note: string;
  /** Looked back on (« Faire le point »). */
  readonly closed: boolean;
  /** How many were done, and how many were planned. */
  readonly done: number;
  readonly planned: number;
}

const summary = (day: Day, entries: readonly DayEntry[], note: string, closed: boolean): HistoryDay => ({
  day,
  entries,
  note,
  closed,
  done: entries.filter(entry => entry.outcome === 'done').length,
  planned: entries.filter(entry => entry.planned).length,
});

/**
 * Every day with something to show, the newest first, up to `today`: the kept days laid over what
 * the tasks say was done; today as it stands.
 */
export function historyDays(tasks: readonly Task[], days: readonly TaskDay[], today: Day, dayOf: (at: number) => Day): HistoryDay[] {
  const kept = new Map<Day, TaskDay>();
  for (const record of days) if (record.deletedAt === null && record.day <= today) kept.set(record.day, record);
  const doneDays = new Set<Day>();
  for (const task of tasks) {
    if (task.deletedAt !== null || task.parentId !== null) continue;
    if (task.repeat) for (const day of task.doneDays) doneDays.add(day);
    else if (task.done && task.doneAt !== null) doneDays.add(dayOf(task.doneAt));
    if (task.planned === today && isLive(task)) doneDays.add(today);
  }
  const all = new Set<Day>([...kept.keys(), ...[...doneDays].filter(day => day <= today)]);
  return [...all]
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .map(day => {
      const record = kept.get(day);
      const entries = dayEntries(day, tasks, record?.entries ?? [], [], dayOf);
      return summary(day, entries, record?.note ?? '', record?.closedAt != null);
    })
    .filter(day => day.entries.length > 0 || day.note !== '');
}

/**
 * The days gone by still to be written down, once a later day is looked at: each day before
 * `today` holding left-over tasks and not kept yet, with its entries as they stand, so the history
 * keeps them even if the tasks move on. One change per day.
 */
export function daysToKeep(tasks: readonly Task[], days: readonly TaskDay[], today: Day, dayOf: (at: number) => Day): DayChange[] {
  const kept = new Set(days.filter(record => record.deletedAt === null).map(record => record.day));
  const open = new Set<Day>();
  for (const task of tasks) if (isLeftover(task, today) && !kept.has(task.planned!)) open.add(task.planned!);
  return [...open].sort().map(day => dayChange(day, dayEntries(day, tasks, [], [], dayOf), null));
}
