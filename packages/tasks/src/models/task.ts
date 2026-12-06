/**
 * Tasks' things: lists, and the tasks in them (Google Tasks' shape: a title, details, a day and
 * maybe a time, a star, one level of subtasks), plus what the suite adds: a task planned for a day
 * (« Ma journée »), how often it was put off, and a task that comes back (`Repeat`): on a calendar's
 * rhythm (« chaque lundi »), some time after it was last done (« 7 jours après »), or whenever it is
 * needed (« les courses »). A task that comes back is never closed: each time it is done is kept
 * (`doneDays`), and it waits for the next time.
 */

/** A day, as `2026-12-06`: the person's calendar day, wherever they are (a floating day, as Google Tasks'). */
export const DAY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
/** A time of day, as `08:30`. */
export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export type Day = string;

/** How long what is typed may be. */
export const TASK_LIMITS = {
  title: 1000,
  notes: 10_000,
  list: 200,
  /** The days a task that comes back keeps of when it was done: a year and some of a daily one. */
  doneDays: 400,
  deferrals: 999,
} as const;

/** The unit of a rhythm. */
export const REPEAT_UNITS = ['day', 'week', 'month', 'year'] as const;
export type RepeatUnit = (typeof REPEAT_UNITS)[number];

/**
 * How a task comes back:
 * - `schedule`: on a calendar's rhythm counted from its day (every Monday, the 1st of the month), as
 *   Google Tasks repeats; done, it moves to the next day of the rhythm after today;
 * - `after`: some time after it was last done (the laundry, 7 days after): done early or late, the
 *   next time counts from the day it was done;
 * - `free`: no rhythm (the groceries): it waits in its list until it is picked for a day, and shows
 *   when it was last done.
 */
export const REPEAT_MODES = ['schedule', 'after', 'free'] as const;
export type RepeatMode = (typeof REPEAT_MODES)[number];

export interface Repeat {
  readonly mode: RepeatMode;
  /** Every how many units: 1 and up (unused by `free`). */
  readonly every: number;
  readonly unit: RepeatUnit;
  /** On a weekly `schedule`, the weekdays it falls on (0 Sunday to 6 Saturday), sorted; [] its day's own. */
  readonly days: readonly number[];
}

/** The most a rhythm may count: three years of days, a hundred years. */
export const REPEAT_MAX_EVERY = 999;

export interface TaskList {
  readonly id: string;
  /** '' for the first list until it is renamed: shown as « Mes tâches » in the interface's language. */
  readonly title: string;
  readonly position: string;
  /** How its tasks are ordered, on every device (Google's « Trier par »). */
  readonly sort: TaskSort;
  readonly createdAt: number;
  readonly deletedAt: number | null;
  readonly editedAt: number;
}

/** Google's « Trier par »: the person's own order (drag, indent), the day, recently starred, the title. */
export const TASK_SORTS = ['mine', 'date', 'starred', 'title'] as const;
export type TaskSort = (typeof TASK_SORTS)[number];

/** The list every device seeds, so a task always has a home: never deleted, first in every list of lists. */
export const DEFAULT_LIST_ID = 'my-tasks';

export interface Task {
  readonly id: string;
  readonly listId: string;
  /** Its parent task, one level only (Google's subtasks); null at the top. */
  readonly parentId: string | null;
  readonly title: string;
  /** Its details (« Détails »), free text. */
  readonly notes: string;
  readonly position: string;
  readonly starred: boolean;
  /** When it was starred: « Suivies récemment » sorts by it. */
  readonly starredAt: number | null;
  /** Done for good (a task that comes back is never done: it keeps `doneDays`). */
  readonly done: boolean;
  readonly doneAt: number | null;
  /** Its day (« Date »), or null. */
  readonly due: Day | null;
  /** Its time that day, which rings on the phones; null all day. */
  readonly time: string | null;
  readonly repeat: Repeat | null;
  /** Every day a task that comes back was done, oldest first (merged as a set: two devices ticking keep both). */
  readonly doneDays: readonly Day[];
  /** The day it is planned for (« Ma journée »), or null. A day gone by and not done: left over, to decide. */
  readonly planned: Day | null;
  /** The day it was first planned for, while it is put off from day to day. */
  readonly plannedFirst: Day | null;
  /** How many times it was put off to a later day without being done. */
  readonly deferrals: number;
  /** What it was made from in another app (a note of Carnet whose reminder it became), as a reference. */
  readonly refType: string | null;
  readonly refId: string | null;
  readonly createdAt: number;
  readonly trashedAt: number | null;
  readonly deletedAt: number | null;
  readonly editedAt: number;
}

/** A task's fields before it is first written (a field added later reads as this). */
export const TASK_FIELD_DEFAULTS = {
  parentId: null,
  notes: '',
  starred: false,
  starredAt: null,
  done: false,
  doneAt: null,
  due: null,
  time: null,
  repeat: null,
  doneDays: [],
  planned: null,
  plannedFirst: null,
  deferrals: 0,
  refType: null,
  refId: null,
  trashedAt: null,
} as const;

export const isDay = (value: unknown): value is Day => typeof value === 'string' && DAY_PATTERN.test(value);
export const isTime = (value: unknown): value is string => typeof value === 'string' && TIME_PATTERN.test(value);

/** A rhythm as the schema stores it, or null when it is not one. */
export function readRepeat(value: unknown): Repeat | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const mode = (REPEAT_MODES as readonly unknown[]).includes(raw.mode) ? (raw.mode as RepeatMode) : null;
  const unit = (REPEAT_UNITS as readonly unknown[]).includes(raw.unit) ? (raw.unit as RepeatUnit) : null;
  if (!mode || !unit) return null;
  const every = typeof raw.every === 'number' && Number.isInteger(raw.every) ? Math.min(REPEAT_MAX_EVERY, Math.max(1, raw.every)) : 1;
  const days = Array.isArray(raw.days) ? [...new Set(raw.days.filter((day): day is number => Number.isInteger(day) && day >= 0 && day <= 6))].sort((a, b) => a - b) : [];
  return { mode, every, unit, days: unit === 'week' && mode === 'schedule' ? days : [] };
}

/** Whether `value` is a rhythm as stored: the schema's check. */
export function isRepeat(value: unknown): boolean {
  if (value === null) return true;
  const read = readRepeat(value);
  if (!read) return false;
  const raw = value as Record<string, unknown>;
  return raw.every === read.every && Array.isArray(raw.days) && raw.days.length <= 7;
}

/** A rhythm to store: its own fields only. */
export const repeatFields = (repeat: Repeat | null): Repeat | null => (repeat ? { mode: repeat.mode, every: repeat.every, unit: repeat.unit, days: [...repeat.days] } : null);

/** A task that comes back: done, it stays and waits for the next time. */
export const comesBack = (task: Pick<Task, 'repeat'>): boolean => task.repeat !== null;

/** Live: neither in the bin nor gone. */
export const isLive = (task: Pick<Task, 'trashedAt' | 'deletedAt'>): boolean => task.trashedAt === null && task.deletedAt === null;

/** Still to do: live and not done for good (a task that comes back is always still to do). */
export const isOpen = (task: Pick<Task, 'trashedAt' | 'deletedAt' | 'done'>): boolean => isLive(task) && !task.done;

/** A title cleaned to be stored: one line, trimmed, within its limit. */
export const cleanTitle = (title: string): string => title.replace(/\s*\n\s*/g, ' ').trim().slice(0, TASK_LIMITS.title);
