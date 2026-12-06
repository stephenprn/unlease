/**
 * Tasks' records (lists, tasks, days, its settings) to and from their entities. A record may be
 * partial (a field added later, a list a newer client wrote more into): reading fills in defaults,
 * keeps what it can of a list and never throws.
 */
import { editedAt, type Fields, type SyncRecord } from '@unlease/core/sync/record';
import { DAY_LIMITS, DAY_OUTCOMES, type DayEntry, type DayOutcome, type TaskDay } from '../models/day';
import { DAY_CAP_RANGE, LEFTOVER_RULES, TASKS_SETTINGS_DEFAULTS, type LeftoverRule, type TasksSettings } from '../models/settings';
import { DEFAULT_LIST_ID, isDay, isTime, readRepeat, repeatFields, TASK_LIMITS, TASK_SORTS, type Day, type Task, type TaskList, type TaskSort } from '../models/task';
// Declares Tasks' record types to the sync before any record is read.
import './types';

const asString = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);
const asTime = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const asNullableTime = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const asDay = (value: unknown): Day | null => (isDay(value) ? value : null);
const asId = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);
const asWeekdays = (value: unknown, fallback: readonly number[]): readonly number[] =>
  Array.isArray(value) ? [...new Set(value.filter((day): day is number => Number.isInteger(day) && day >= 0 && day <= 6))].sort((a, b) => a - b) : fallback;

export function taskListFromRecord(record: SyncRecord): TaskList {
  const f = record.fields;
  return {
    id: record.id,
    title: asString(f.title),
    position: asString(f.position, 'a0') || 'a0',
    sort: (TASK_SORTS as readonly unknown[]).includes(f.sort) ? (f.sort as TaskSort) : 'mine',
    createdAt: asTime(f.createdAt),
    deletedAt: asNullableTime(f.deletedAt),
    editedAt: editedAt(record),
  };
}

export function taskListFields(list: Pick<TaskList, 'title' | 'position' | 'sort' | 'createdAt'>): Fields {
  return { title: list.title, position: list.position, sort: list.sort, createdAt: list.createdAt, deletedAt: null };
}

/**
 * The first list's fields as every device seeds it, under the genesis clock: named by the interface
 * (its title '' until renamed), before every other list (a valid key, a neighbour to none).
 */
export const DEFAULT_LIST_FIELDS: Fields = { title: '', position: 'a0', sort: 'mine', createdAt: 0, deletedAt: null };
export { DEFAULT_LIST_ID };

export function taskFromRecord(record: SyncRecord): Task {
  const f = record.fields;
  const due = asDay(f.due);
  return {
    id: record.id,
    listId: asId(f.listId) ?? DEFAULT_LIST_ID,
    parentId: asId(f.parentId),
    title: asString(f.title),
    notes: asString(f.notes),
    position: asString(f.position, 'a0') || 'a0',
    starred: f.starred === true,
    starredAt: asNullableTime(f.starredAt),
    done: f.done === true,
    doneAt: asNullableTime(f.doneAt),
    due,
    // A time without a day says nothing.
    time: due && isTime(f.time) ? f.time : null,
    repeat: readRepeat(f.repeat),
    doneDays: Array.isArray(f.doneDays) ? [...new Set(f.doneDays.filter(isDay))].sort().slice(-TASK_LIMITS.doneDays) : [],
    planned: asDay(f.planned),
    plannedFirst: asDay(f.plannedFirst),
    deferrals: typeof f.deferrals === 'number' && Number.isInteger(f.deferrals) && f.deferrals > 0 ? Math.min(f.deferrals, TASK_LIMITS.deferrals) : 0,
    refType: asId(f.refType),
    refId: asId(f.refId),
    createdAt: asTime(f.createdAt),
    trashedAt: asNullableTime(f.trashedAt),
    deletedAt: asNullableTime(f.deletedAt),
    editedAt: editedAt(record),
  };
}

/** A new task's synced fields, whole. */
export function taskFields(task: Omit<Task, 'id' | 'editedAt'>): Fields {
  return {
    listId: task.listId,
    parentId: task.parentId,
    title: task.title,
    notes: task.notes,
    position: task.position,
    starred: task.starred,
    starredAt: task.starredAt,
    done: task.done,
    doneAt: task.doneAt,
    due: task.due,
    time: task.due ? task.time : null,
    repeat: repeatFields(task.repeat),
    doneDays: [...task.doneDays],
    planned: task.planned,
    plannedFirst: task.plannedFirst,
    deferrals: task.deferrals,
    refType: task.refType,
    refId: task.refId,
    createdAt: task.createdAt,
    trashedAt: task.trashedAt,
    deletedAt: task.deletedAt,
  };
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function readEntries(value: unknown): DayEntry[] {
  if (!Array.isArray(value)) return [];
  const out: DayEntry[] = [];
  for (const raw of value) {
    if (out.length >= DAY_LIMITS.entries) break;
    if (!isObject(raw) || typeof raw.task !== 'string' || !raw.task) continue;
    const outcome = (DAY_OUTCOMES as readonly unknown[]).includes(raw.outcome) ? (raw.outcome as DayOutcome) : 'open';
    const to = asDay(raw.to);
    out.push({
      task: raw.task,
      title: asString(raw.title).slice(0, DAY_LIMITS.title),
      list: asString(raw.list),
      planned: raw.planned === true,
      outcome,
      ...(to ? { to } : {}),
      ...(raw.routine === true ? { routine: true } : {}),
    });
  }
  return out;
}

export function taskDayFromRecord(record: SyncRecord): TaskDay {
  const f = record.fields;
  return {
    id: record.id,
    day: asDay(f.day) ?? '1970-01-01',
    entries: readEntries(f.entries),
    note: asString(f.note),
    closedAt: asNullableTime(f.closedAt),
    deletedAt: asNullableTime(f.deletedAt),
    editedAt: editedAt(record),
  };
}

/** A day's entries as they are stored: their own fields only, each title within its limit. */
export function entriesFields(entries: readonly DayEntry[]): DayEntry[] {
  return entries.slice(0, DAY_LIMITS.entries).map(entry => ({
    task: entry.task,
    title: entry.title.slice(0, DAY_LIMITS.title),
    list: entry.list,
    planned: entry.planned,
    outcome: entry.outcome,
    ...(entry.to ? { to: entry.to } : {}),
    ...(entry.routine ? { routine: true } : {}),
  }));
}

export function tasksSettingsFromRecord(record: SyncRecord): TasksSettings {
  const f = record.fields;
  const d = TASKS_SETTINGS_DEFAULTS;
  return {
    planOn: typeof f.planOn === 'boolean' ? f.planOn : d.planOn,
    planDays: asWeekdays(f.planDays, d.planDays),
    planAt: isTime(f.planAt) ? f.planAt : d.planAt,
    reviewOn: typeof f.reviewOn === 'boolean' ? f.reviewOn : d.reviewOn,
    reviewDays: asWeekdays(f.reviewDays, d.reviewDays),
    reviewAt: isTime(f.reviewAt) ? f.reviewAt : d.reviewAt,
    leftover: (LEFTOVER_RULES as readonly unknown[]).includes(f.leftover) ? (f.leftover as LeftoverRule) : d.leftover,
    dayCap: typeof f.dayCap === 'number' && Number.isInteger(f.dayCap) ? Math.min(DAY_CAP_RANGE.max, Math.max(DAY_CAP_RANGE.min, f.dayCap)) : d.dayCap,
  };
}
