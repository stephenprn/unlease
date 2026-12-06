/**
 * Every change a person makes to lists and tasks outside the day's plan, as patches each client
 * writes in one batch (`writeLocal`): a new task (on top of its list, as Google Tasks adds; a
 * subtask last under its parent), what a form changed, a star, a move to another list (its subtasks
 * with it), the bin and back, a list made, renamed, sorted or deleted (its tasks to the bin), and
 * « Supprimer les tâches terminées ». A task's details (`notes`) are typed text: the editors save
 * them through `saveTypedText`, never here.
 */
import { createId } from '@unlease/core/services/ids';
import type { Fields } from '@unlease/core/sync/record';
import { cleanTitle, DEFAULT_LIST_ID, isLive, repeatFields, TASK_FIELD_DEFAULTS, TASK_LIMITS, type Day, type Repeat, type Task, type TaskList, type TaskSort } from '../models/task';
import { taskFields, taskListFields } from '../sync/entities';
import { TASK_LIST_TYPE, TASK_TYPE } from '../sync/types';
import { bottomPosition, lastListPosition, topPosition } from './lists';

export interface Change {
  readonly type: typeof TASK_TYPE | typeof TASK_LIST_TYPE;
  readonly id: string;
  readonly patch: Fields;
}

/** What a task's form or a quick add sets. */
export interface TaskDraft {
  readonly title: string;
  readonly listId: string;
  readonly parentId?: string | null;
  readonly due?: Day | null;
  readonly time?: string | null;
  readonly repeat?: Repeat | null;
  readonly starred?: boolean;
  /** Planned for this day (« Ma journée »). */
  readonly planned?: Day | null;
  readonly notes?: string;
  readonly refType?: string | null;
  readonly refId?: string | null;
}

/** A new task, and its id: on top of its list, or last under its parent. */
export function createTask(draft: TaskDraft, tasks: readonly Task[], now: number, id: string = createId(now)): { readonly id: string; readonly change: Change } {
  const parentId = draft.parentId ?? null;
  const position = parentId ? bottomPosition(tasks, draft.listId, parentId) : topPosition(tasks, draft.listId, null);
  const due = draft.due ?? null;
  const fields = taskFields({
    ...TASK_FIELD_DEFAULTS,
    doneDays: [],
    listId: draft.listId,
    parentId,
    title: cleanTitle(draft.title),
    notes: (draft.notes ?? '').slice(0, TASK_LIMITS.notes),
    position,
    starred: draft.starred === true,
    starredAt: draft.starred ? now : null,
    due,
    time: due ? (draft.time ?? null) : null,
    repeat: draft.repeat ?? null,
    planned: draft.planned ?? null,
    plannedFirst: draft.planned ?? null,
    refType: draft.refType ?? null,
    refId: draft.refId ?? null,
    createdAt: now,
    deletedAt: null,
  });
  return { id, change: { type: TASK_TYPE, id, patch: fields } };
}

const sameRepeat = (a: Repeat | null, b: Repeat | null): boolean => JSON.stringify(repeatFields(a)) === JSON.stringify(repeatFields(b));

/** What a form changed, as one patch (its details apart: typed text). Null when nothing did. */
export function editTask(task: Task, draft: Omit<TaskDraft, 'listId' | 'notes'>, now: number, today: Day): Change | null {
  const patch: Fields = {};
  const title = cleanTitle(draft.title);
  if (title !== task.title) patch.title = title;
  if (draft.due !== undefined && draft.due !== task.due) patch.due = draft.due;
  const due = draft.due !== undefined ? draft.due : task.due;
  const time = due ? (draft.time !== undefined ? draft.time : task.time) : null;
  if (time !== task.time) patch.time = time;
  if (draft.repeat !== undefined && !sameRepeat(draft.repeat, task.repeat)) {
    patch.repeat = repeatFields(draft.repeat);
    // A rhythm counted from a day needs one: today's.
    if (draft.repeat?.mode === 'schedule' && !due) patch.due = today;
  }
  if (draft.starred !== undefined && draft.starred !== task.starred) {
    patch.starred = draft.starred;
    patch.starredAt = draft.starred ? now : null;
  }
  if (draft.planned !== undefined && draft.planned !== task.planned) {
    patch.planned = draft.planned;
    patch.plannedFirst = draft.planned ? (task.plannedFirst ?? draft.planned) : null;
    if (!draft.planned) patch.deferrals = 0;
  }
  return Object.keys(patch).length > 0 ? { type: TASK_TYPE, id: task.id, patch } : null;
}

/** Starred or not (« Suivies »). */
export const starTask = (task: Task, starred: boolean, now: number): Change => ({ type: TASK_TYPE, id: task.id, patch: { starred, starredAt: starred ? now : null } });

const liveChildren = (task: Task, tasks: readonly Task[]): Task[] => tasks.filter(each => each.parentId === task.id && isLive(each));

/** To another list, on its top, its subtasks with it (a subtask moved alone goes to the top level). */
export function moveToList(task: Task, listId: string, tasks: readonly Task[]): Change[] {
  if (task.listId === listId && task.parentId === null) return [];
  const out: Change[] = [{ type: TASK_TYPE, id: task.id, patch: { listId, parentId: null, position: topPosition(tasks, listId, null) } }];
  for (const child of liveChildren(task, tasks)) out.push({ type: TASK_TYPE, id: child.id, patch: { listId } });
  return out;
}

/** To the bin, its subtasks with it. */
export function trashTask(task: Task, tasks: readonly Task[], now: number): Change[] {
  return [task, ...liveChildren(task, tasks)].map(each => ({ type: TASK_TYPE, id: each.id, patch: { trashedAt: now } }));
}

/** Out of the bin, with its subtasks binned with it; to the first list when its own is gone. */
export function restoreTask(task: Task, tasks: readonly Task[], lists: readonly TaskList[]): Change[] {
  const listLive = task.listId === DEFAULT_LIST_ID || lists.some(list => list.id === task.listId && list.deletedAt === null);
  const parentLive = task.parentId === null || tasks.some(each => each.id === task.parentId && isLive(each));
  const patch: Fields = { trashedAt: null };
  if (!listLive) {
    patch.listId = DEFAULT_LIST_ID;
    patch.position = topPosition(tasks, DEFAULT_LIST_ID, null);
  }
  if (!parentLive) patch.parentId = null;
  const out: Change[] = [{ type: TASK_TYPE, id: task.id, patch }];
  for (const child of tasks.filter(each => each.parentId === task.id && each.deletedAt === null && each.trashedAt !== null && each.trashedAt === task.trashedAt)) {
    out.push({ type: TASK_TYPE, id: child.id, patch: listLive ? { trashedAt: null } : { trashedAt: null, listId: DEFAULT_LIST_ID } });
  }
  return out;
}

/** Out of the bin for good (« Supprimer définitivement »), its subtasks with it. */
export function deleteForGood(task: Task, tasks: readonly Task[], now: number): Change[] {
  return [task, ...tasks.filter(each => each.parentId === task.id && each.deletedAt === null)].map(each => ({ type: TASK_TYPE, id: each.id, patch: { deletedAt: now } }));
}

/** A new list, last; its id. */
export function createList(title: string, lists: readonly TaskList[], now: number, id: string = createId(now)): { readonly id: string; readonly change: Change } {
  return { id, change: { type: TASK_LIST_TYPE, id, patch: taskListFields({ title: title.trim().slice(0, TASK_LIMITS.list), position: lastListPosition(lists), sort: 'mine', createdAt: now }) } };
}

export const renameList = (list: TaskList, title: string): Change => ({ type: TASK_LIST_TYPE, id: list.id, patch: { title: title.trim().slice(0, TASK_LIMITS.list) } });

export const sortList = (list: TaskList, sort: TaskSort): Change => ({ type: TASK_LIST_TYPE, id: list.id, patch: { sort } });

/** A list deleted (never the first): gone, its tasks to the bin, where « Restaurer » puts them in the first list. */
export function deleteList(list: TaskList, tasks: readonly Task[], now: number): Change[] {
  if (list.id === DEFAULT_LIST_ID) return [];
  return [{ type: TASK_LIST_TYPE, id: list.id, patch: { deletedAt: now } }, ...tasks.filter(task => task.listId === list.id && isLive(task)).map(task => ({ type: TASK_TYPE, id: task.id, patch: { trashedAt: now } }) as Change)];
}

/** « Supprimer les tâches terminées »: a list's done tasks to the bin. */
export function clearCompleted(listId: string, tasks: readonly Task[], now: number): Change[] {
  return tasks.filter(task => task.listId === listId && isLive(task) && task.done).map(task => ({ type: TASK_TYPE, id: task.id, patch: { trashedAt: now } }));
}
