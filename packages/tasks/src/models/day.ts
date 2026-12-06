/**
 * A day as it went (`taskDay`, one record a day, its id derived from the day so two devices write
 * the same one): what was planned and what became of each, what was done besides, and a word the
 * person left. Written when the day is closed (« Faire le point », or the first look at a later
 * day), so the history keeps it whatever happens to the tasks afterwards. Today's is never stored
 * before it is closed: it is read from the tasks themselves.
 */
import { derivedId } from '@unlease/core/services/ids';
import type { Day } from './task';

export const TASK_DAY_TYPE = 'taskDay';

/**
 * What became of a task that day:
 * - `done`: done that day (planned or not);
 * - `tomorrow`: put off to the next day; `moved`: to a later day (`to`);
 * - `list`: back to its list, to be planned another time; `dropped`: let go (in the bin);
 * - `open`: left as it was (the day closed without a word on it).
 */
export const DAY_OUTCOMES = ['done', 'tomorrow', 'moved', 'list', 'dropped', 'open'] as const;
export type DayOutcome = (typeof DAY_OUTCOMES)[number];

export interface DayEntry {
  readonly task: string;
  /** Its title that day, kept: the task may change or go later. */
  readonly title: string;
  readonly list: string;
  /** It was in the day's plan (else done along the way). */
  readonly planned: boolean;
  readonly outcome: DayOutcome;
  /** A `moved` task's new day. */
  readonly to?: Day;
  /** A task that comes back (its outcome `done` is one more time done). */
  readonly routine?: boolean;
}

export interface TaskDay {
  readonly id: string;
  readonly day: Day;
  readonly entries: readonly DayEntry[];
  /** A word on the day, written at its review. */
  readonly note: string;
  readonly closedAt: number | null;
  readonly deletedAt: number | null;
  readonly editedAt: number;
}

export const DAY_LIMITS = {
  entries: 150,
  title: 200,
  note: 2000,
  /** The entries' JSON, whole. */
  json: 60_000,
} as const;

/** The day's record id: the same on every device. */
export const taskDayId = (day: Day): string => derivedId(`taskDay:${day}`);
