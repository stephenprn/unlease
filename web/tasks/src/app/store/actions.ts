/**
 * Every change the person makes in Tasks: each one `writeLocal` batch (one clock tick, pending,
 * synced), built by Tasks' package (`services/edits`, `plan`, `review`, `history`) so the phone
 * writes the same; those that can be taken back return their undo. A task's details are typed text
 * (`saveTaskNotes`). Never mutate tasks another way.
 */
import { erasedCount } from '@unlease/core/services/erase';
import { GENESIS_HLC } from '@unlease/core/sync/hlc';
import type { Fields } from '@unlease/core/sync/record';
import { mergeField } from '@unlease/core/sync/textMerge';
import { TASKS_SETTINGS_TYPE, type TasksSettings } from '@unlease/tasks/models/settings';
import { DEFAULT_LIST_ID, type Day, type TaskSort } from '@unlease/tasks/models/task';
import { addDays, todayOf } from '@unlease/tasks/services/days';
import { clearCompleted, createList, createTask, deleteForGood, deleteList, editTask, moveToList, renameList, restoreTask, sortList, starTask, trashTask, type TaskDraft } from '@unlease/tasks/services/edits';
import { eraseChanges } from '@unlease/tasks/services/erase';
import { undoImportChanges, type TasksImportPlan } from '@unlease/tasks/services/importing';
import { daysToKeep } from '@unlease/tasks/services/history';
import { backToList, complete, giveDay, planFor, putOff, reopen, settleLeftovers } from '@unlease/tasks/services/plan';
import { findList } from '@unlease/tasks/services/lists';
import { readQuickTask } from '@unlease/tasks/services/quickAdd';
import { doneOn } from '@unlease/tasks/services/repeat';
import { reviewChanges, type ReviewChoice } from '@unlease/tasks/services/review';
import { DEFAULT_LIST_FIELDS } from '@unlease/tasks/sync/entities';
import { TASK_LIST_TYPE, TASK_TYPE, TASKS_SETTINGS_ID } from '@unlease/tasks/sync/types';

import { getRecord, mergeRemote, writeLocal, type LocalChange } from '@shared/app/store/records';
import { dayList, listList, taskList, useTasksStore } from './library';
import { purging } from '@shared/app/store/records';

export type Undo = () => void;

/** The calendar day of a moment on this device. */
export const dayOf = (at: number): Day => todayOf(at);

const state = () => useTasksStore.getState();
const tasks = () => taskList(state());

/** Exactly these fields of these records back to what they were. */
function undoFor(changes: readonly LocalChange[]): Undo {
  const previous: LocalChange[] = changes.map(change => {
    const record = getRecord(change.type, change.id);
    const patch: Fields = {};
    for (const field of Object.keys(change.patch)) patch[field] = record?.fields[field] ?? null;
    return { type: change.type, id: change.id, patch };
  });
  return () => writeLocal(previous);
}

function write(changes: readonly LocalChange[], now: number = Date.now()): Undo {
  if (changes.length === 0) return () => undefined;
  const undo = undoFor(changes);
  writeLocal(changes, now);
  return undo;
}

/** The first list every device seeds, under the genesis clock, as Carnet seeds « Non classé ». */
export function ensureFirstList(): void {
  if (getRecord(TASK_LIST_TYPE, DEFAULT_LIST_ID)) return;
  const clocks: Record<string, string> = {};
  for (const key of Object.keys(DEFAULT_LIST_FIELDS)) clocks[key] = GENESIS_HLC;
  mergeRemote([{ type: TASK_LIST_TYPE, id: DEFAULT_LIST_ID, fields: { ...DEFAULT_LIST_FIELDS }, clocks }]);
  writeLocal([{ type: TASK_LIST_TYPE, id: DEFAULT_LIST_ID, patch: {} }]);
}

/**
 * A later day looked at: the days gone by that still hold open tasks are written down, then what was
 * left over follows the settings (to today, back to its list, or left to decide).
 */
export function settleDays(now: number = Date.now()): void {
  const today = todayOf(now);
  const all = tasks();
  const changes: LocalChange[] = [...daysToKeep(all, dayList(state()), today, dayOf), ...settleLeftovers(all, today, state().settings.leftover)];
  if (changes.length > 0) writeLocal(changes, now);
}

// ── tasks ──────────────────────────────────────────────────────────────────

/** A new task; its id. */
export function addTask(draft: TaskDraft, now: number = Date.now()): string {
  const made = createTask(draft, tasks(), now);
  writeLocal([made.change], now);
  return made.id;
}

/** One typed line read for its day, time, rhythm and star (`readQuickTask`), into `listId`, planned for today when `today`. Its id, or null when nothing was typed. */
export function quickAdd(typed: string, listId: string, planToday: boolean, now: number = Date.now()): string | null {
  const read = readQuickTask(typed, now);
  if (!read.title) return null;
  // « #courses » files it in that list, when one is so named.
  const named = read.list ? findList(listList(state()), read.list) : null;
  return addTask({ title: read.title, listId: named?.id ?? listId, due: read.due, time: read.time, repeat: read.repeat, starred: read.starred, planned: planToday ? todayOf(now) : null }, now);
}

export function saveTask(id: string, draft: Omit<TaskDraft, 'listId' | 'notes'>, now: number = Date.now()): void {
  const task = state().tasks[id];
  if (!task) return;
  const change = editTask(task, draft, now, todayOf(now));
  if (change) writeLocal([change], now);
}

/** Its details as typed (`since`: as the editor last saved or showed them), an edit from elsewhere merged in. What is stored now. */
export function saveTaskNotes(id: string, since: string | null, typed: string): string {
  const record = getRecord(TASK_TYPE, id);
  if (!record) return typed;
  const stored = typeof record.fields.notes === 'string' ? record.fields.notes : '';
  const next = since === null || stored === since || stored === typed ? typed : mergeField(TASK_TYPE, 'notes', since, typed, stored, false);
  if (next !== stored) writeLocal([{ type: TASK_TYPE, id, patch: { notes: next } }]);
  return next;
}

/** Ticked or not, today: a task closes (its subtasks with it); one that comes back keeps the day. */
export function toggleDone(id: string, now: number = Date.now()): Undo {
  const task = state().tasks[id];
  if (!task) return () => undefined;
  const today = todayOf(now);
  if (doneOn(task, today, dayOf) || task.done) return write([reopen(task, today)], now);
  return write(
    complete(
      task,
      tasks().filter(each => each.parentId === id),
      today,
      now,
    ),
    now,
  );
}

export function setStarred(id: string, starred: boolean, now: number = Date.now()): void {
  const task = state().tasks[id];
  if (task) writeLocal([starTask(task, starred, now)], now);
}

/** Into the day's plan (today, or `day`). */
export function planTask(id: string, day: Day = todayOf(Date.now()), now: number = Date.now()): Undo {
  const task = state().tasks[id];
  return task ? write([planFor(task, day)], now) : () => undefined;
}

/** Out of the day's plan, back to its list only. */
export function unplanTask(id: string, now: number = Date.now()): Undo {
  const task = state().tasks[id];
  return task ? write([backToList(task)], now) : () => undefined;
}

/** Put off to `to` (tomorrow by default): counted. */
export function putOffTask(id: string, to?: Day, now: number = Date.now()): Undo {
  const task = state().tasks[id];
  const today = todayOf(now);
  return task ? write([putOff(task, to ?? addDays(today, 1), today)], now) : () => undefined;
}

/** A day of its own, out of the day's plan until then (« Lui donner une date »). */
export function giveTaskDay(id: string, day: Day, time: string | null = null, now: number = Date.now()): Undo {
  const task = state().tasks[id];
  return task ? write([giveDay(task, day, time)], now) : () => undefined;
}

export function moveTask(id: string, listId: string, now: number = Date.now()): Undo {
  const task = state().tasks[id];
  return task ? write(moveToList(task, listId, tasks()), now) : () => undefined;
}

export function trash(id: string, now: number = Date.now()): Undo {
  const task = state().tasks[id];
  return task ? write(trashTask(task, tasks(), now), now) : () => undefined;
}

export function restore(id: string, now: number = Date.now()): Undo {
  const task = state().tasks[id];
  return task ? write(restoreTask(task, tasks(), listList(state())), now) : () => undefined;
}

export function deleteTaskForGood(id: string, now: number = Date.now()): void {
  const task = state().tasks[id];
  if (task) writeLocal(deleteForGood(task, tasks(), now), now);
}

/** « Vider la corbeille »: how many tasks went. */
export function emptyBin(now: number = Date.now()): number {
  const binned = tasks().filter(task => task.deletedAt === null && task.trashedAt !== null);
  // Never a task of a list someone else shares (`purging`): its owner empties it.
  if (binned.length > 0) purging(() => writeLocal(binned.map(task => ({ type: TASK_TYPE, id: task.id, patch: { deletedAt: now } })), now));
  return binned.filter(task => task.parentId === null).length;
}

// ── lists ──────────────────────────────────────────────────────────────────

export function addList(title: string, now: number = Date.now()): string {
  const made = createList(title, listList(state()), now);
  writeLocal([made.change], now);
  return made.id;
}

export function renameTaskList(id: string, title: string, now: number = Date.now()): void {
  const list = state().lists[id] ?? (id === DEFAULT_LIST_ID ? { id, title: '', position: 'a0', sort: 'mine' as const, createdAt: 0, deletedAt: null, editedAt: 0 } : undefined);
  if (list) writeLocal([renameList(list, title)], now);
}

export function setListSort(id: string, sort: TaskSort, now: number = Date.now()): void {
  const list = state().lists[id];
  if (list) writeLocal([sortList(list, sort)], now);
}

export function removeList(id: string, now: number = Date.now()): Undo {
  const list = state().lists[id];
  return list ? write(deleteList(list, tasks(), now), now) : () => undefined;
}

/** « Supprimer les tâches terminées »: to the bin, with « Annuler ». */
export function clearDone(listId: string, now: number = Date.now()): { readonly count: number; readonly undo: Undo } {
  const changes = clearCompleted(listId, tasks(), now);
  return { count: changes.length, undo: write(changes, now) };
}

// ── the day ────────────────────────────────────────────────────────────────

/** What was decided about `day`'s open tasks, `day` written down (closed when `close`). */
export function decideDay(day: Day, choices: readonly ReviewChoice[], options: { readonly close: boolean; readonly note?: string }, now: number = Date.now()): Undo {
  const kept = dayList(state()).find(each => each.day === day && each.deletedAt === null);
  return write(reviewChanges(day, todayOf(now), tasks(), kept, choices, { now, close: options.close, ...(options.note !== undefined ? { note: options.note } : {}), dayOf }), now);
}

export function setTasksSettings(patch: Partial<TasksSettings>, now: number = Date.now()): void {
  const fields: Fields = {};
  for (const [key, value] of Object.entries(patch)) fields[key] = Array.isArray(value) ? [...value] : value;
  writeLocal([{ type: TASKS_SETTINGS_TYPE, id: TASKS_SETTINGS_ID, patch: fields }], now);
}

/** « Effacer des données »: the parts chosen, in one batch; how many records went. */
export function eraseTasks(chosen: ReadonlySet<string>, now: number = Date.now()): number {
  const s = state();
  const changes = eraseChanges(taskList(s), listList(s), dayList(s), chosen, now);
  writeLocal(
    changes.map(change => ({ type: change.type, id: change.id, patch: change.patch })),
    now,
  );
  return erasedCount(changes);
}

/** An import taken back (its slip's « Annuler »): its tasks and its new lists go. */
export function undoImport(plan: Pick<TasksImportPlan, 'taskIds' | 'listIds'>, now: number = Date.now()): void {
  const changes = undoImportChanges(plan, now);
  if (changes.length > 0) writeLocal(changes, now);
}
