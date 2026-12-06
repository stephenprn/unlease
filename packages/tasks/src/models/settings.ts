/**
 * Tasks' settings for every device (`tasksSettings`, one record, id `tasks`): the daily plan's
 * prompt (on which weekdays, at what time), the evening's review, what becomes of what is left over
 * from a day, and how many tasks make a full day. Written by the first device that changes them,
 * read with their defaults before; two devices writing them at once merge field by field. Whether a
 * phone rings them is the phone's own (`TasksPrefs`).
 */
export const TASKS_SETTINGS_TYPE = 'tasksSettings';
export const TASKS_SETTINGS_ID = 'tasks';

/**
 * What becomes of the tasks of a day gone by that were neither done nor decided at its review:
 * - `ask`: they wait, offered first when the next day is planned (Microsoft To Do's suggestions);
 * - `carry`: they move to the next day by themselves, counted as put off;
 * - `list`: they go back to their lists quietly.
 */
export const LEFTOVER_RULES = ['ask', 'carry', 'list'] as const;
export type LeftoverRule = (typeof LEFTOVER_RULES)[number];

export interface TasksSettings {
  /** The morning's prompt to plan the day rings. */
  readonly planOn: boolean;
  /** Its weekdays, 0 Sunday to 6 Saturday, sorted. */
  readonly planDays: readonly number[];
  /** Its time, `08:30`. */
  readonly planAt: string;
  /** The evening's prompt to look back on the day rings. */
  readonly reviewOn: boolean;
  readonly reviewDays: readonly number[];
  readonly reviewAt: string;
  readonly leftover: LeftoverRule;
  /** How many tasks a day holds before the plan says it is a lot (Ivy Lee's six); never a limit. */
  readonly dayCap: number;
}

export const WORKDAYS: readonly number[] = [1, 2, 3, 4, 5];

export const TASKS_SETTINGS_DEFAULTS: TasksSettings = {
  planOn: false,
  planDays: WORKDAYS,
  planAt: '08:30',
  reviewOn: false,
  reviewDays: WORKDAYS,
  reviewAt: '19:00',
  leftover: 'ask',
  dayCap: 6,
};

export const DAY_CAP_RANGE = { min: 1, max: 30 } as const;

/** A task put off this many times is offered a decision: split it, give it a day, or let it go. */
export const STALE_AFTER = 3;
