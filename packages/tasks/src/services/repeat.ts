/**
 * Tasks that come back. Three ways (`RepeatMode`):
 * - on a calendar's rhythm (`schedule`, Google Tasks' « Répéter »): done, the task moves to the
 *   rhythm's next day after today, missed days skipped (Todoist's « every »);
 * - some time after it was last done (`after`, Todoist's « every! », Tody's chores): it has no day
 *   of its own; it grows due as the time since it was last done nears its rhythm (`dueness`), and is
 *   offered for the day from then;
 * - whenever it is needed (`free`, the groceries): it waits in its list and says when it was last done.
 * Each time one is done is a day in `doneDays` (merged as a set across devices).
 */
import { t, tx } from '@unlease/core/i18n';
import { plural, weekdayNames } from '@unlease/core/services/format';
import type { Day, Repeat, RepeatUnit, Task } from '../models/task';
import { addDays, addMonths, daysBetween, weekdayOf, weekStart } from './days';

/** The rhythm's length in days, roughly, for a month or a year (what `dueness` measures against). */
export function rhythmDays(repeat: Pick<Repeat, 'every' | 'unit'>): number {
  const per: Readonly<Record<RepeatUnit, number>> = { day: 1, week: 7, month: 30, year: 365 };
  return Math.max(1, repeat.every * per[repeat.unit]);
}

/** The day `count` rhythms after `day`. */
function step(day: Day, repeat: Pick<Repeat, 'every' | 'unit'>, count = 1): Day {
  switch (repeat.unit) {
    case 'day':
      return addDays(day, repeat.every * count);
    case 'week':
      return addDays(day, 7 * repeat.every * count);
    case 'month':
      return addMonths(day, repeat.every * count);
    case 'year':
      return addMonths(day, 12 * repeat.every * count);
  }
}

/**
 * The first day of a `schedule` rhythm anchored at `anchor` that comes after `after`. Weekly with
 * weekdays: those weekdays, in the weeks the rhythm falls on (every 2 weeks from the anchor's).
 */
export function nextScheduled(repeat: Repeat, anchor: Day, after: Day): Day {
  if (repeat.unit === 'week' && repeat.days.length > 0) {
    const firstWeek = weekStart(anchor);
    let week = weekStart(after);
    // Into the rhythm's weeks.
    const offset = Math.floor(daysBetween(firstWeek, week) / 7);
    if (offset < 0) week = firstWeek;
    else if (offset % repeat.every !== 0) week = addDays(week, 7 * (repeat.every - (offset % repeat.every)));
    for (let guard = 0; guard < 520; guard += 1) {
      for (const weekday of repeat.days) {
        const day = addDays(week, (weekday + 6) % 7);
        if (day > after && day >= anchor) return day;
      }
      week = addDays(week, 7 * repeat.every);
    }
    return addDays(after, 1);
  }
  if (anchor > after) return anchor;
  // Jump close, then step: months and years land on their own date (31 → 30 → 31 again).
  const span = rhythmDays(repeat);
  let count = Math.max(0, Math.floor(daysBetween(anchor, after) / span) - 1);
  let day = step(anchor, repeat, count);
  while (day <= after) {
    count += 1;
    day = step(anchor, repeat, count);
  }
  return day;
}

/** The last day it was done, or null. */
export const lastDone = (task: Pick<Task, 'doneDays'>): Day | null => task.doneDays[task.doneDays.length - 1] ?? null;

/** Done today already: a task that comes back shows ticked for the rest of the day. */
export const doneOn = (task: Pick<Task, 'doneDays' | 'done' | 'doneAt' | 'repeat'>, day: Day, dayOfDone: (at: number) => Day): boolean =>
  task.repeat ? task.doneDays.includes(day) : task.done && task.doneAt !== null && dayOfDone(task.doneAt) === day;

/**
 * When an `after` task is next due: its rhythm after it was last done, or today when it never was.
 * Null for the others (a `schedule` task's day is its `due`; a `free` one has none).
 */
export function nextAfter(task: Pick<Task, 'repeat' | 'doneDays'>, today: Day): Day | null {
  if (task.repeat?.mode !== 'after') return null;
  const last = lastDone(task);
  return last ? step(last, task.repeat) : today;
}

/**
 * How due an `after` task is: the time since it was last done over its rhythm (0 just done, 1 due,
 * past 1 late); 1 when it was never done. Null for the others.
 */
export function dueness(task: Pick<Task, 'repeat' | 'doneDays'>, today: Day): number | null {
  if (task.repeat?.mode !== 'after') return null;
  const last = lastDone(task);
  if (!last) return 1;
  return Math.max(0, daysBetween(last, today)) / rhythmDays(task.repeat);
}

/** From this much of its rhythm, an `after` task is offered for the day (« bientôt à refaire »). */
export const COMING_DUE = 0.8;

/** The three steps of the gauge: calm, due, late (never an alarm: Tody's red bar made people stop). */
export type Dueness = 'calm' | 'due' | 'late';

export function duenessStep(value: number): Dueness {
  if (value < COMING_DUE) return 'calm';
  if (value <= 1.2) return 'due';
  return 'late';
}

/** What it says of when it was last done: « Fait aujourd’hui », « Fait hier », « Fait il y a 4 jours », « Jamais fait ». */
export function lastDoneWords(task: Pick<Task, 'doneDays'>, today: Day): string {
  const last = lastDone(task);
  if (!last) return t('Never done');
  const days = daysBetween(last, today);
  if (days <= 0) return t('Done today');
  if (days === 1) return t('Done yesterday');
  return t('Done {days} ago', { days: plural(days, 'day') });
}

const ORDINAL_UNITS: Readonly<Record<RepeatUnit, readonly [string, string]>> = {
  day: [tx('Every day'), tx('Every {count} days')],
  week: [tx('Every week'), tx('Every {count} weeks')],
  month: [tx('Every month'), tx('Every {count} months')],
  year: [tx('Every year'), tx('Every {count} years')],
};

/** A list of weekdays in words, Monday first: « lun., mer. et ven. ». */
function weekdaysWords(days: readonly number[]): string {
  const names = weekdayNames();
  const ordered = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(day => names[day]!);
  if (ordered.length <= 1) return ordered.join('');
  return t('{some} and {last}', { some: ordered.slice(0, -1).join(', '), last: ordered[ordered.length - 1]! });
}

/** The rhythm in words: « Chaque semaine, le lundi et le jeudi », « 7 jours après la dernière fois », « Quand il le faut ». */
export function repeatWords(repeat: Repeat): string {
  if (repeat.mode === 'free') return t('Whenever needed');
  const [one, many] = ORDINAL_UNITS[repeat.unit];
  const every = repeat.every === 1 ? t(one) : t(many, { count: repeat.every });
  if (repeat.mode === 'after') {
    const span = repeat.unit === 'day' ? plural(repeat.every, 'day') : repeat.unit === 'week' ? plural(repeat.every, 'week') : repeat.unit === 'month' ? plural(repeat.every, 'month', 'months') : plural(repeat.every, 'year');
    return t('{span} after the last time', { span });
  }
  if (repeat.unit === 'week' && repeat.days.length > 0) return t('{every}, on {days}', { every, days: weekdaysWords(repeat.days) });
  return every;
}

/** The weekday a weekly rhythm falls on by default: its day's, or today's. */
export const defaultWeekday = (due: Day | null, today: Day): number => weekdayOf(due ?? today);
