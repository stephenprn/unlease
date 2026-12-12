/**
 * Tasks' record types (lists, tasks, the days as they went, the settings every device shares),
 * declared to the suite's sync (`@unlease/core/sync/schema`) when this module loads: every program
 * that reads them imports it through `sync/entities`. Adding a field is safe; renaming or removing
 * one is a migration on every device.
 */
import { REF_TYPE_PATTERN } from '@unlease/core/refs';
import { bool, defineRecordTypes, id, int, nullableId, nullableTime, oneOf, parentIn, position, signed, smallJson, str, time, type Check } from '@unlease/core/sync/schema';
import { DAY_LIMITS, DAY_OUTCOMES } from '../models/day';
import { DAY_CAP_RANGE, LEFTOVER_RULES, TASKS_SETTINGS_DEFAULTS, TASKS_SETTINGS_ID } from '../models/settings';
import { DEFAULT_LIST_ID, isDay, isRepeat, isTime, TASK_FIELD_DEFAULTS, TASK_LIMITS, TASK_SORTS } from '../models/task';

const day: Check = signed(isDay, 'day');
const nullableDay: Check = signed(value => value === null || isDay(value), 'day?');
const clockTime: Check = signed(isTime, 'hhmm');
const nullableClockTime: Check = signed(value => value === null || isTime(value), 'hhmm?');
const repeat: Check = signed(isRepeat, 'repeat:1');
const days = (max: number): Check => signed(value => Array.isArray(value) && value.length <= max && value.every(isDay), `days:${max}`);
/** Weekdays, each once, 0 to 6, sorted. */
const weekdays: Check = signed(
  value => Array.isArray(value) && value.length <= 7 && value.every((entry, index) => Number.isInteger(entry) && entry >= 0 && entry <= 6 && (index === 0 || entry > (value[index - 1] as number))),
  'weekdays',
);
const nullableRefType: Check = signed(value => value === null || (typeof value === 'string' && REF_TYPE_PATTERN.test(value)), 'refType?');
/** A day's entries: known outcomes checked, the whole bounded; keys a newer client adds pass on. */
const entries: Check = signed(value => {
  if (!Array.isArray(value) || value.length > DAY_LIMITS.entries || !smallJson(DAY_LIMITS.json)(value)) return false;
  return value.every(entry => typeof entry === 'object' && entry !== null && typeof (entry as { task?: unknown }).task === 'string' && typeof (entry as { title?: unknown }).title === 'string' && (DAY_OUTCOMES as readonly unknown[]).includes((entry as { outcome?: unknown }).outcome));
}, `dayEntries:${DAY_LIMITS.entries}:${DAY_LIMITS.json}`);

export const TASKS_RECORD_TYPES = defineRecordTypes({
  taskList: {
    app: 'tasks',
    // A list shared (the groceries, the house): its tasks are everyone's; where each keeps it in their lists is their own.
    share: { personal: ['position', 'sort'], leaveOn: ['deletedAt'], eligible: fields => fields.deletedAt === null || fields.deletedAt === undefined },
    fields: {
      title: str(TASK_LIMITS.list),
      position,
      sort: oneOf(TASK_SORTS),
      createdAt: time,
      deletedAt: nullableTime,
    },
    defaults: { sort: 'mine' },
    seeded: [DEFAULT_LIST_ID],
  },
  task: {
    app: 'tasks',
    parent: parentIn('taskList', 'listId'),
    fields: {
      listId: id,
      parentId: nullableId,
      title: str(TASK_LIMITS.title),
      notes: str(TASK_LIMITS.notes),
      position,
      starred: bool,
      starredAt: nullableTime,
      done: bool,
      doneAt: nullableTime,
      due: nullableDay,
      time: nullableClockTime,
      repeat,
      doneDays: days(TASK_LIMITS.doneDays),
      planned: nullableDay,
      plannedFirst: nullableDay,
      deferrals: int(0, TASK_LIMITS.deferrals),
      refType: nullableRefType,
      refId: nullableId,
      createdAt: time,
      trashedAt: nullableTime,
      deletedAt: nullableTime,
    },
    merged: { notes: { limit: TASK_LIMITS.notes }, doneDays: { limit: TASK_LIMITS.doneDays, set: true } },
    defaults: TASK_FIELD_DEFAULTS,
  },
  // A day as it went: written when it is closed, by whichever device closes it (its id is the day's).
  taskDay: {
    app: 'tasks',
    fields: {
      day,
      entries,
      note: str(DAY_LIMITS.note),
      closedAt: nullableTime,
      deletedAt: nullableTime,
    },
    merged: { note: { limit: DAY_LIMITS.note } },
    defaults: { note: '', closedAt: null },
  },
  tasksSettings: {
    app: 'tasks',
    fields: {
      planOn: bool,
      planDays: weekdays,
      planAt: clockTime,
      reviewOn: bool,
      reviewDays: weekdays,
      reviewAt: clockTime,
      leftover: oneOf(LEFTOVER_RULES),
      dayCap: int(DAY_CAP_RANGE.min, DAY_CAP_RANGE.max),
    },
    defaults: { ...TASKS_SETTINGS_DEFAULTS, planDays: [...TASKS_SETTINGS_DEFAULTS.planDays], reviewDays: [...TASKS_SETTINGS_DEFAULTS.reviewDays] },
  },
});

export type TasksRecordType = keyof typeof TASKS_RECORD_TYPES;

export const TASKS_TYPES = Object.keys(TASKS_RECORD_TYPES) as readonly TasksRecordType[];

export const TASK_TYPE = 'task';
export const TASK_LIST_TYPE = 'taskList';
export { TASKS_SETTINGS_ID };

/** One of Tasks' own types: a store may also hold another app's records. */
export function isTasksType(value: string): value is TasksRecordType {
  return Object.hasOwn(TASKS_RECORD_TYPES, value);
}
