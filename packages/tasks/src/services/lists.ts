/**
 * Lists and their tasks as Google Tasks lays them out: the lists in their order (the first list
 * always first), a list's open tasks sorted as it says (its own order, by day, recently starred, by
 * title), each with its subtasks under it, and the completed ones apart (« Terminées »), the latest
 * first; « Suivies » gathers the starred tasks of every list.
 */
import { t } from '@unlease/core/i18n';
import { positionBetween } from '@unlease/core/services/fractionalIndex';
import { foldText } from '@unlease/core/services/search';
import { DEFAULT_LIST_ID, isLive, isOpen, type Day, type Task, type TaskList, type TaskSort } from '../models/task';

/** A list's name as shown: the first list's is the interface's until renamed. */
export const listTitle = (list: Pick<TaskList, 'id' | 'title'>): string => list.title.trim() || (list.id === DEFAULT_LIST_ID ? t('My tasks') : t('Untitled list'));

const byPosition = (a: { position: string; id: string }, b: { position: string; id: string }): number => (a.position < b.position ? -1 : a.position > b.position ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The first list as every device seeds it, before it is stored or synced. */
export const DEFAULT_LIST: TaskList = { id: DEFAULT_LIST_ID, title: '', position: 'a0', sort: 'mine', createdAt: 0, deletedAt: null, editedAt: 0 };

/** The live lists, the first list first (there even before it is stored), then in their order. */
export function listsInOrder(lists: readonly TaskList[]): TaskList[] {
  const live = lists.filter(list => list.id !== DEFAULT_LIST_ID && list.deletedAt === null).sort(byPosition);
  return [lists.find(list => list.id === DEFAULT_LIST_ID) ?? DEFAULT_LIST, ...live];
}

/** The list a typed name points at (« #courses »): its name whole, else the first whose name starts so, accents and case aside. */
export function findList(lists: readonly TaskList[], typed: string): TaskList | null {
  const name = foldText(typed.trim());
  if (!name) return null;
  const live = listsInOrder(lists);
  return live.find(list => foldText(listTitle(list)) === name) ?? live.find(list => foldText(listTitle(list)).replace(/\s+/g, '').startsWith(name.replace(/\s+/g, ''))) ?? null;
}

/** The position after every list: a new list goes last. */
export function lastListPosition(lists: readonly TaskList[]): string {
  const ordered = listsInOrder(lists).filter(list => list.id !== DEFAULT_LIST_ID);
  return positionBetween(ordered[ordered.length - 1]?.position ?? 'a0', null);
}

export interface TaskRow {
  readonly task: Task;
  /** Its open subtasks, in their order. */
  readonly children: readonly Task[];
}

/** The subtasks of each task, live, in their order. */
export function childrenByParent(tasks: readonly Task[]): Map<string, Task[]> {
  const out = new Map<string, Task[]>();
  for (const task of tasks) {
    if (task.parentId === null || !isLive(task)) continue;
    const list = out.get(task.parentId);
    if (list) list.push(task);
    else out.set(task.parentId, [task]);
  }
  for (const list of out.values()) list.sort(byPosition);
  return out;
}

/** A day, then no day: `null` last. */
const byDue = (a: Task, b: Task): number => (a.due === b.due ? 0 : a.due === null ? 1 : b.due === null ? -1 : a.due < b.due ? -1 : 1) || (a.time ?? '99') .localeCompare(b.time ?? '99');

function sorter(sort: TaskSort): (a: Task, b: Task) => number {
  switch (sort) {
    case 'date':
      return (a, b) => byDue(a, b) || byPosition(a, b);
    case 'starred':
      return (a, b) => Number(b.starred) - Number(a.starred) || (b.starredAt ?? 0) - (a.starredAt ?? 0) || byPosition(a, b);
    case 'title':
      return (a, b) => a.title.localeCompare(b.title) || byPosition(a, b);
    default:
      return byPosition;
  }
}

export interface ListView {
  readonly open: readonly TaskRow[];
  /** Done for good, the latest first (their subtasks with them, flat). */
  readonly done: readonly Task[];
}

/** A list's tasks as the list shows them. */
export function listView(listId: string, tasks: readonly Task[], sort: TaskSort): ListView {
  const own = tasks.filter(task => task.listId === listId && isLive(task));
  const children = childrenByParent(own);
  const ids = new Set(own.map(task => task.id));
  // A subtask whose parent is gone shows at the top level.
  const top = own.filter(task => task.parentId === null || !ids.has(task.parentId));
  const open = top
    .filter(task => !task.done)
    .sort(sorter(sort))
    .map(task => ({ task, children: (children.get(task.id) ?? []).filter(child => !child.done) }));
  const done = own.filter(task => task.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  return { open, done };
}

/** « Suivies »: every list's starred open tasks, the latest starred first. */
export function starredTasks(tasks: readonly Task[]): Task[] {
  return tasks.filter(task => isOpen(task) && task.starred).sort((a, b) => (b.starredAt ?? 0) - (a.starredAt ?? 0) || byPosition(a, b));
}

/** The tasks that come back, every list's, the most due first. */
export function routines(tasks: readonly Task[]): Task[] {
  return tasks.filter(task => isOpen(task) && task.repeat !== null && task.parentId === null).sort((a, b) => a.title.localeCompare(b.title));
}

/** The position before every open task of a list's level: a new task goes on top, as in Google Tasks. */
export function topPosition(tasks: readonly Task[], listId: string, parentId: string | null): string {
  const first = tasks.filter(task => task.listId === listId && task.parentId === parentId && isLive(task)).sort(byPosition)[0];
  return positionBetween(null, first?.position ?? null);
}

/** The position after a level's last task: a subtask goes last under its parent. */
export function bottomPosition(tasks: readonly Task[], listId: string, parentId: string | null): string {
  const level = tasks.filter(task => task.listId === listId && task.parentId === parentId && isLive(task)).sort(byPosition);
  return positionBetween(level[level.length - 1]?.position ?? null, null);
}

/** The tasks in the bin, the latest first (a subtask with its parent, when the parent is there too). */
export function binnedTasks(tasks: readonly Task[]): Task[] {
  const binned = tasks.filter(task => task.deletedAt === null && task.trashedAt !== null);
  const ids = new Set(binned.map(task => task.id));
  return binned.filter(task => task.parentId === null || !ids.has(task.parentId)).sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0));
}

/** How many open tasks a list holds (its tab's count). */
export const openCount = (listId: string, tasks: readonly Task[]): number => tasks.filter(task => task.listId === listId && isOpen(task) && task.parentId === null).length;

/** Tasks whose own day is `day`, open (Agenda shows them). */
export const tasksOn = (tasks: readonly Task[], day: Day): Task[] => tasks.filter(task => isOpen(task) && task.due === day);
