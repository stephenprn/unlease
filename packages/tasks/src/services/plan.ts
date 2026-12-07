/**
 * The day (« Ma journée »): what is planned for it, what falls on it, what is left over from the days
 * before, what the planner offers, and every change a choice makes, as patches each client writes in
 * one batch (`writeLocal`). Nothing runs at midnight: a day gone by that still holds open tasks is
 * read as left over, on every device, offline too.
 *
 * - A task is in the day when it is planned for it, or when its own day (`due`) is today or past
 *   (Things' « Aujourd’hui »): a date is a promise. A task that comes back « after » or « whenever »
 *   has no day: it is picked.
 * - What is left over (planned for a day gone by, not done) waits to be decided, unless the settings
 *   carry it or put it back by themselves (`settleLeftovers`).
 * - Putting a task off counts (`deferrals`); from `STALE_AFTER` times the task asks to be split, given
 *   a day or let go (Amazing Marvin's count, Sunsama's rollover count; never red).
 */
import type { Fields } from '@unlease/core/sync/record';
import type { LeftoverRule } from '../models/settings';
import { isOpen, type Day, type Task } from '../models/task';
import { addDays } from './days';
import { COMING_DUE, dueness, nextScheduled } from './repeat';

export interface TaskChange {
  readonly type: 'task';
  readonly id: string;
  readonly patch: Fields;
}

const change = (id: string, patch: Fields): TaskChange => ({ type: 'task', id, patch });

/** Its day is today or past: it falls on today by itself. */
export const fallsOn = (task: Pick<Task, 'due' | 'repeat'>, today: Day): boolean => task.due !== null && task.due <= today && task.repeat?.mode !== 'after' && task.repeat?.mode !== 'free';

/** Overdue: its own day is past. */
export const isOverdue = (task: Pick<Task, 'due' | 'repeat'>, today: Day): boolean => fallsOn(task, today) && task.due! < today;

/**
 * In today's plan: planned for today, or falling on it and not put off to a later day. A task that
 * comes back and was done today stays (ticked), as a task done today does.
 */
export function inDay(task: Task, today: Day, doneToday: boolean): boolean {
  if (task.trashedAt !== null || task.deletedAt !== null || task.parentId !== null) return false;
  if (task.done && !doneToday) return false;
  if (task.planned === today) return true;
  if (task.planned !== null && task.planned > today) return false;
  return fallsOn(task, today) && (!task.done || doneToday);
}

/** Left over: planned for a day gone by and still open (a task that comes back, not done since). */
export function isLeftover(task: Task, today: Day): boolean {
  if (!isOpen(task) || task.parentId !== null || task.planned === null || task.planned >= today) return false;
  if (task.repeat && task.doneDays.some(day => day >= task.planned!)) return false;
  return true;
}

/** Put off often enough to ask what to do with it. */
export const isStale = (task: Pick<Task, 'deferrals'>, after: number): boolean => task.deferrals >= after;

// ── changes ────────────────────────────────────────────────────────────────

/** « Ajouter à ma journée »: planned for `day` (today, or a day ahead). */
export function planFor(task: Task, day: Day): TaskChange {
  return change(task.id, { planned: day, plannedFirst: task.plannedFirst ?? day });
}

/** Out of the day, back to its list only: the count of times put off starts again. */
export function backToList(task: Task): TaskChange {
  return change(task.id, { planned: null, plannedFirst: null, deferrals: 0 });
}

/**
 * Out of the day for good, at a review (« Dans sa liste »): back to its list only, and a task the day
 * held by its own date loses that date too (one on a calendar's rhythm skips to its next day), or it
 * would come straight back.
 */
export function outOfDay(task: Task, today: Day): TaskChange {
  const change = backToList(task);
  if (!fallsOn(task, today)) return change;
  if (task.repeat?.mode === 'schedule') return { ...change, patch: { ...change.patch, due: nextScheduled(task.repeat, task.due ?? today, today) } };
  return { ...change, patch: { ...change.patch, due: null, time: null } };
}

/**
 * Put off to a later day (`to`): counted. A task whose own day was the promise moves its day; one
 * only planned moves its plan.
 */
export function putOff(task: Task, to: Day, today: Day): TaskChange {
  const patch: Fields = { deferrals: Math.min(999, task.deferrals + 1), plannedFirst: task.plannedFirst ?? task.planned ?? today };
  if (task.due !== null && task.due <= today && task.repeat?.mode !== 'after' && task.repeat?.mode !== 'free') {
    patch.due = to;
    patch.planned = task.planned !== null ? to : null;
  } else {
    patch.planned = to;
  }
  return change(task.id, patch);
}

/** Given a day of its own (« Lui donner une date »): out of the day's plan until then, the count reset. */
export function giveDay(task: Task, day: Day, time: string | null = task.time): TaskChange {
  return change(task.id, { due: day, time, planned: null, plannedFirst: null, deferrals: 0 });
}

/**
 * Done on `today` at `now`: a task closes (and its open subtasks with it, as Google's do); a task
 * that comes back keeps the day in `doneDays` and, on a calendar's rhythm, moves to its next day.
 */
export function complete(task: Task, children: readonly Task[], today: Day, now: number): TaskChange[] {
  if (task.repeat) {
    const patch: Fields = { doneDays: [...new Set([...task.doneDays, today])].sort(), deferrals: 0, plannedFirst: null };
    if (task.repeat.mode === 'schedule') patch.due = nextScheduled(task.repeat, task.due ?? today, today);
    // Planned for a day gone by: done now, it belongs to today.
    if (task.planned !== null && task.planned < today) patch.planned = today;
    return [change(task.id, patch)];
  }
  const out = [change(task.id, { done: true, doneAt: now, deferrals: 0, ...(task.planned !== null && task.planned < today ? { planned: today } : {}) })];
  for (const child of children) if (isOpen(child)) out.push(change(child.id, { done: true, doneAt: now }));
  return out;
}

/** Ticked again (« Marquer comme non terminée »): open again; a task that comes back loses today's time done. */
export function reopen(task: Task, today: Day): TaskChange {
  if (task.repeat) return change(task.id, { doneDays: task.doneDays.filter(day => day !== today) });
  return change(task.id, { done: false, doneAt: null });
}

// ── leftovers ──────────────────────────────────────────────────────────────

/**
 * What the settings do with the tasks left over from the days before, once a later day is looked
 * at: `carry` puts them off to today (counted), `list` puts them back in their lists, `ask` leaves
 * them to be decided (offered first in the planner).
 */
export function settleLeftovers(tasks: readonly Task[], today: Day, rule: LeftoverRule): TaskChange[] {
  if (rule === 'ask') return [];
  const out: TaskChange[] = [];
  for (const task of tasks) {
    if (!isLeftover(task, today)) continue;
    out.push(rule === 'carry' ? putOff(task, today, today) : backToList(task));
  }
  return out;
}

// ── the planner ────────────────────────────────────────────────────────────

export type SuggestionGroup = 'leftover' | 'routine' | 'starred' | 'soon' | 'list';

export interface Suggestion {
  readonly task: Task;
  readonly group: SuggestionGroup;
  /** An `after` task's dueness, for its gauge. */
  readonly dueness: number | null;
}

/** How far ahead « Bientôt » looks for a task's own day. */
export const SOON_DAYS = 3;

/**
 * What the planner offers for `today`, each task once, in this order (Microsoft To Do's suggestions,
 * Sunsama's yesterday first): left over from before; tasks that come back and are due again (`after`
 * nearing its rhythm) or wait whenever needed; starred; with their own day within three days; then
 * every list's open tasks. Tasks already in the day are not offered.
 */
export function suggestions(tasks: readonly Task[], today: Day, inToday: ReadonlySet<string>): Suggestion[] {
  const taken = new Set(inToday);
  const out: Suggestion[] = [];
  const offer = (task: Task, group: SuggestionGroup): void => {
    if (taken.has(task.id)) return;
    taken.add(task.id);
    out.push({ task, group, dueness: dueness(task, today) });
  };
  const open = tasks.filter(task => isOpen(task) && task.parentId === null);
  for (const task of open.filter(each => isLeftover(each, today)).sort((a, b) => (a.planned! < b.planned! ? 1 : a.planned! > b.planned! ? -1 : 0))) offer(task, 'leftover');
  const routines = open
    .filter(task => task.repeat && task.repeat.mode !== 'schedule' && task.planned !== today && !task.doneDays.includes(today))
    .map(task => ({ task, due: dueness(task, today) }))
    .filter(entry => entry.due === null || entry.due >= COMING_DUE)
    .sort((a, b) => (b.due ?? 0) - (a.due ?? 0) || a.task.title.localeCompare(b.task.title));
  for (const entry of routines) offer(entry.task, 'routine');
  for (const task of open.filter(each => each.starred).sort((a, b) => (b.starredAt ?? 0) - (a.starredAt ?? 0))) offer(task, 'starred');
  const horizon = addDays(today, SOON_DAYS);
  for (const task of open.filter(each => each.due !== null && each.due > today && each.due <= horizon).sort((a, b) => (a.due! < b.due! ? -1 : a.due! > b.due! ? 1 : 0))) offer(task, 'soon');
  for (const task of open) offer(task, 'list');
  return out;
}
