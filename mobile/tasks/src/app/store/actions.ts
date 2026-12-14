/**
 * What a person does in Tasks on the phone, each one batch (`writeLocal`), as the web's: the change
 * builders are the package's (`services/edits`, `services/plan`, `services/review`), so both clients
 * write the same records. A task's details are typed text, saved through `saveTypedField`. Those that
 * can be taken back return their undo (the fields as they were).
 */
import { erasedCount } from '@unlease/core/services/erase';
import { GENESIS_HLC } from '@unlease/core/sync/hlc';
import type { Fields } from '@unlease/core/sync/record';
import { TASKS_SETTINGS_ID, TASKS_SETTINGS_TYPE, type TasksSettings } from '@unlease/tasks/models/settings';
import { DEFAULT_LIST_ID, type Day, type Task, type TaskList, type TaskSort } from '@unlease/tasks/models/task';
import { addDays, todayOf } from '@unlease/tasks/services/days';
import { clearCompleted, createList, createTask, deleteForGood, deleteList, editTask, moveToList, renameList, restoreTask, sortList, starTask, trashTask, type TaskDraft } from '@unlease/tasks/services/edits';
import { eraseChanges } from '@unlease/tasks/services/erase';
import { undoImportChanges, type TasksImportPlan } from '@unlease/tasks/services/importing';
import { daysToKeep } from '@unlease/tasks/services/history';
import { binnedTasks, findList } from '@unlease/tasks/services/lists';
import { backToList, complete, giveDay, planFor, putOff, reopen, settleLeftovers } from '@unlease/tasks/services/plan';
import { readQuickTask } from '@unlease/tasks/services/quickAdd';
import { reviewChanges, type ReviewChoice } from '@unlease/tasks/services/review';
import { doneOn } from '@unlease/tasks/services/repeat';
import { DEFAULT_LIST_FIELDS } from '@unlease/tasks/sync/entities';
import { TASK_LIST_TYPE, TASK_TYPE } from '@unlease/tasks/sync/types';

import { purging } from '@shared/app/store/library';
import { viewedLists } from '../viewing';
import { getRecord, mergeRemote, saveTypedField, useLibraryStore, writeLocal, type LocalChange } from './libraryStore';

export type Undo = () => void;

/** The device's day of a moment. */
export const dayOf = (at: number): Day => todayOf(at);

const state = () => useLibraryStore.getState();
const allTasks = (): Task[] => Object.values(state().tasks);
const allLists = (): TaskList[] => Object.values(state().lists);
const live = (id: string): Task | undefined => {
  const task = state().tasks[id];
  return task && task.deletedAt === null ? task : undefined;
};

/** The fields `changes` touch, as they are now: their undo. */
function undoOf(changes: readonly LocalChange[]): Undo {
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
  const undo = undoOf(changes);
  writeLocal(changes, now);
  return undo;
}

/** Seeded on every device with the genesis clock, so the seeds merge and any real edit wins. */
export function ensureDefaultList(): void {
  if (getRecord(TASK_LIST_TYPE, DEFAULT_LIST_ID)) return;
  const clocks: Record<string, string> = {};
  for (const key of Object.keys(DEFAULT_LIST_FIELDS)) clocks[key] = GENESIS_HLC;
  mergeRemote([{ type: TASK_LIST_TYPE, id: DEFAULT_LIST_ID, fields: { ...DEFAULT_LIST_FIELDS }, clocks }]);
  writeLocal([{ type: TASK_LIST_TYPE, id: DEFAULT_LIST_ID, patch: {} }]);
}

/**
 * Once a later day is looked at: the days gone by written down before their tasks move on, then what
 * was left over carried or put back as the settings say. Nothing when there is nothing to do.
 */
export function settleDays(now: number = Date.now()): void {
  const today = dayOf(now);
  const tasks = allTasks();
  // What is left over in a list someone shares to view is its owner's to carry or put back: never tried
  // from here (it would be refused, and said, each time a later day is looked at).
  const viewed = viewedLists();
  const mine = viewed.size > 0 ? tasks.filter(task => !viewed.has(task.listId)) : tasks;
  const changes: LocalChange[] = [...daysToKeep(tasks, Object.values(state().days), today, dayOf), ...settleLeftovers(mine, today, state().settings.leftover)];
  if (changes.length > 0) writeLocal(changes, now);
}

// ── tasks ──────────────────────────────────────────────────────────────────

/** A new task from a form; its id. */
export function addTask(draft: TaskDraft, now: number = Date.now()): string {
  const made = createTask(draft, allTasks(), now);
  writeLocal([made.change], now);
  return made.id;
}

/** One typed line (« Appeler le garage demain 9h »), in a list, maybe planned for today; its id, or null for nothing typed. */
export function quickAdd(typed: string, listId: string, planToday: boolean, now: number = Date.now()): string | null {
  const read = readQuickTask(typed, now);
  if (!read.title) return null;
  // « #courses » files it in that list, when one is so named.
  const named = read.list ? findList(allLists(), read.list) : null;
  return addTask({ title: read.title, listId: named?.id ?? listId, due: read.due, time: read.time, repeat: read.repeat, starred: read.starred, planned: planToday ? dayOf(now) : null }, now);
}

/** A form's « Enregistrer »: what changed (its details apart: `saveNotes`). */
export function saveTask(id: string, draft: Omit<TaskDraft, 'listId' | 'notes'>, now: number = Date.now()): void {
  const task = live(id);
  if (!task) return;
  const change = editTask(task, draft, now, dayOf(now));
  if (change) writeLocal([change], now);
}

/** A task's details as typed; the text now stored. */
export const saveNotes = (id: string, since: string | null, typed: string): string => saveTypedField(TASK_TYPE, id, 'notes', since, typed);

/** Ticked, or unticked: one that comes back loses today's time done. */
export function toggleDone(id: string, now: number = Date.now()): Undo {
  const task = live(id);
  if (!task) return () => undefined;
  const today = dayOf(now);
  if (doneOn(task, today, dayOf)) return write([reopen(task, today)], now);
  return write(complete(task, allTasks().filter(each => each.parentId === id && each.deletedAt === null && each.trashedAt === null), today, now), now);
}

export function setStarred(id: string, starred: boolean, now: number = Date.now()): Undo {
  const task = live(id);
  return task ? write([starTask(task, starred, now)], now) : () => undefined;
}

/** In today's plan, or a day ahead. */
export function planTask(id: string, day: Day = dayOf(Date.now()), now: number = Date.now()): Undo {
  const task = live(id);
  return task ? write([planFor(task, day)], now) : () => undefined;
}

export function unplanTask(id: string, now: number = Date.now()): Undo {
  const task = live(id);
  return task ? write([backToList(task)], now) : () => undefined;
}

/** Put off to `to` (tomorrow by default), counted. */
export function putOffTask(id: string, to?: Day, now: number = Date.now()): Undo {
  const task = live(id);
  const today = dayOf(now);
  return task ? write([putOff(task, to ?? addDays(today, 1), today)], now) : () => undefined;
}

/** « Lui donner une date »: its own day, out of the plan. */
export function giveTaskDay(id: string, day: Day, time: string | null = null, now: number = Date.now()): Undo {
  const task = live(id);
  return task ? write([giveDay(task, day, time)], now) : () => undefined;
}

export function moveTask(id: string, listId: string, now: number = Date.now()): Undo {
  const task = live(id);
  return task ? write(moveToList(task, listId, allTasks()), now) : () => undefined;
}

export function trash(id: string, now: number = Date.now()): Undo {
  const task = live(id);
  return task ? write(trashTask(task, allTasks(), now), now) : () => undefined;
}

export function restore(id: string, now: number = Date.now()): Undo {
  const task = live(id);
  return task ? write(restoreTask(task, allTasks(), allLists()), now) : () => undefined;
}

export function deleteTaskForGood(id: string, now: number = Date.now()): void {
  const task = live(id);
  // Never a task of a list someone else shares (`purging`).
  if (task) purging(() => writeLocal(deleteForGood(task, allTasks(), now), now));
}

/** « Vider la corbeille »: how many tasks went. */
export function emptyBin(now: number = Date.now()): number {
  const binned = binnedTasks(allTasks());
  const changes = binned.flatMap(task => deleteForGood(task, allTasks(), now));
  // Never a task of a list someone else shares (`purging`): its owner empties it.
  if (changes.length > 0) purging(() => writeLocal(changes, now));
  return binned.length;
}

// ── lists ──────────────────────────────────────────────────────────────────

export function addList(title: string, now: number = Date.now()): string {
  const made = createList(title, allLists(), now);
  writeLocal([made.change], now);
  return made.id;
}

export function renameTaskList(id: string, title: string, now: number = Date.now()): void {
  const list = state().lists[id];
  if (list && title.trim() !== list.title) writeLocal([renameList(list, title)], now);
}

export function sortTaskList(id: string, sort: TaskSort, now: number = Date.now()): void {
  const list = state().lists[id];
  if (list) writeLocal([sortList(list, sort)], now);
}

export function removeList(id: string, now: number = Date.now()): Undo {
  const list = state().lists[id];
  return list ? write(deleteList(list, allTasks(), now), now) : () => undefined;
}

export function clearDone(listId: string, now: number = Date.now()): Undo {
  return write(clearCompleted(listId, allTasks(), now), now);
}

// ── the day ────────────────────────────────────────────────────────────────

/** A day's review: what became of its open tasks, and the day written down (closed when `close`). */
export function reviewDay(day: Day, choices: readonly ReviewChoice[], options: { readonly close: boolean; readonly note?: string }, now: number = Date.now()): Undo {
  const kept = Object.values(state().days).find(each => each.day === day && each.deletedAt === null);
  return write(reviewChanges(day, dayOf(now), allTasks(), kept, choices, { now, close: options.close, note: options.note, dayOf }), now);
}

// ── the import ─────────────────────────────────────────────────────────────

/** An import's records, one batch; how many tasks came in. */
export function writeImport(plan: TasksImportPlan, now: number = Date.now()): number {
  if (plan.changes.length > 0) writeLocal(plan.changes, now);
  return plan.counts.tasks;
}

/** « Annuler » on the import's slip: its tasks and the lists it made, gone. */
export function undoImport(plan: Pick<TasksImportPlan, 'taskIds' | 'listIds'>, now: number = Date.now()): void {
  writeLocal(undoImportChanges(plan, now), now);
}

// ── settings ───────────────────────────────────────────────────────────────

export function setSettings(patch: Partial<TasksSettings>, now: number = Date.now()): void {
  const fields: Fields = { ...patch };
  if (patch.planDays) fields.planDays = [...patch.planDays];
  if (patch.reviewDays) fields.reviewDays = [...patch.reviewDays];
  writeLocal([{ type: TASKS_SETTINGS_TYPE, id: TASKS_SETTINGS_ID, patch: fields }], now);
}

/** « Effacer des données »: the parts chosen, in one batch; how many records went. */
export function eraseTasks(chosen: ReadonlySet<string>, now: number = Date.now()): number {
  const s = state();
  const changes = eraseChanges(Object.values(s.tasks), Object.values(s.lists), Object.values(s.days), chosen, now);
  writeLocal(
    changes.map(change => ({ type: change.type, id: change.id, patch: change.patch })),
    now,
  );
  return erasedCount(changes);
}
