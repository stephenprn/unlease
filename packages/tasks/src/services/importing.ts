/**
 * Google Tasks' export read and planned (Google Takeout, « Tasks » ticked: `Tasks/Tasks.json`), for
 * the import every app shares (`core/services/importFlow`). Each Google list lands in the list of the
 * same name (Google's first list, « My Tasks » / « Mes tâches », in the first list), or a new one;
 * each task with its details, its day, its star-less place in the list's order, its subtasks under it,
 * and done as it was (its day done kept), or left out when asked. A task already here (the same title
 * in the same list, on the same day) is not brought twice. Nothing is written before « Importer ».
 */
import { t, tc, tx } from '@unlease/core/i18n';
import { createId } from '@unlease/core/services/ids';
import { positionsBetween } from '@unlease/core/services/fractionalIndex';
import { plural } from '@unlease/core/services/format';
import type { PreviewEntry } from '@unlease/core/services/importFlow';
import { foldText } from '@unlease/core/services/search';
import { cleanTitle, DEFAULT_LIST_ID, isLive, TASK_FIELD_DEFAULTS, TASK_LIMITS, type Task, type TaskList } from '../models/task';
import { taskFields, taskListFields } from '../sync/entities';
import { TASK_LIST_TYPE, TASK_TYPE } from '../sync/types';
import type { Change } from './edits';
import { lastListPosition, listTitle, topPosition } from './lists';

export interface GoogleTask {
  readonly id: string;
  readonly title: string;
  readonly notes: string;
  readonly done: boolean;
  /** When it was done (ms), when Google says. */
  readonly doneAt: number | null;
  /** Its day, `2026-12-07`. */
  readonly due: string | null;
  readonly parent: string | null;
  /** Google's order within its level. */
  readonly position: string;
  readonly updated: number;
}

export interface GoogleList {
  readonly id: string;
  readonly title: string;
  readonly tasks: readonly GoogleTask[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const asString = (value: unknown): string => (typeof value === 'string' ? value : '');
const asTime = (value: unknown): number | null => {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? at : null;
};

/** The names Google gives its first list, in the languages it is used in. */
const FIRST_LIST_NAMES = ['my tasks', 'mes taches', 'meine aufgaben', 'mis tareas', 'le mie attivita', 'mijn taken', 'minhas tarefas'];

/** Takeout's `Tasks.json` read, or null when it is no such file. Deleted and hidden-by-Google tasks are left out. */
export function readGoogleTasks(json: unknown): GoogleList[] | null {
  if (!isObject(json) || !Array.isArray(json.items)) return null;
  const lists: GoogleList[] = [];
  for (const raw of json.items) {
    if (!isObject(raw)) continue;
    const tasks: GoogleTask[] = [];
    for (const item of Array.isArray(raw.items) ? raw.items : []) {
      if (!isObject(item) || item.deleted === true) continue;
      const due = asString(item.due).slice(0, 10);
      tasks.push({
        id: asString(item.id) || `t${tasks.length}`,
        title: asString(item.title),
        notes: asString(item.notes),
        done: item.status === 'completed',
        doneAt: asTime(item.completed),
        due: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null,
        parent: asString(item.parent) || null,
        position: asString(item.position),
        updated: asTime(item.updated) ?? 0,
      });
    }
    lists.push({ id: asString(raw.id) || `l${lists.length}`, title: asString(raw.title), tasks });
  }
  return lists.length > 0 || json.kind === 'tasks#taskLists' ? lists : null;
}

export interface TasksImportChoices {
  /** Bring the tasks done already (Google's « Terminées »). */
  readonly done: boolean;
}

export const DEFAULT_IMPORT_CHOICES: TasksImportChoices = { done: true };

export interface TasksImportPlan {
  readonly changes: readonly Change[];
  readonly entries: readonly PreviewEntry[];
  /** New tasks, new lists, tasks already here, tasks done left out. */
  readonly counts: { readonly tasks: number; readonly lists: number; readonly same: number; readonly doneLeft: number };
  /** The tasks written, for the slip's « Annuler ». */
  readonly taskIds: readonly string[];
  readonly listIds: readonly string[];
}

const fold = (text: string): string => foldText(text.trim());

/** The list a Google list lands in: one of the same name, the first list for Google's own, or none (a new one). */
function homeOf(google: GoogleList, lists: readonly TaskList[]): TaskList | null {
  const name = fold(google.title);
  const live = lists.filter(list => list.deletedAt === null);
  const same = live.find(list => fold(listTitle(list)) === name || (list.title !== '' && fold(list.title) === name));
  if (same) return same;
  if (FIRST_LIST_NAMES.includes(name) || !name) return live.find(list => list.id === DEFAULT_LIST_ID) ?? { id: DEFAULT_LIST_ID, title: '', position: 'a0', sort: 'mine', createdAt: 0, deletedAt: null, editedAt: 0 };
  return null;
}

const NO_TITLE = tx('A task without a title');

/** What importing `read` writes, against the tasks and lists as they are now. */
export function planGoogleImport(read: readonly GoogleList[], lists: readonly TaskList[], tasks: readonly Task[], choices: TasksImportChoices, now: number, makeId: () => string = () => createId(now)): TasksImportPlan {
  const changes: Change[] = [];
  const entries: PreviewEntry[] = [];
  const taskIds: string[] = [];
  const listIds: string[] = [];
  let listsMade = 0;
  let same = 0;
  let doneLeft = 0;
  const known = lists.filter(list => list.deletedAt === null);
  let afterLast = lastListPosition(known);
  for (const google of read) {
    let home = homeOf(google, known);
    if (!home && google.tasks.length > 0) {
      const id = makeId();
      const list: TaskList = { id, title: cleanTitle(google.title).slice(0, TASK_LIMITS.list), position: afterLast, sort: 'mine', createdAt: now, deletedAt: null, editedAt: now };
      afterLast = lastListPosition([...known, list]);
      changes.push({ type: TASK_LIST_TYPE, id, patch: taskListFields(list) });
      known.push(list);
      listIds.push(id);
      listsMade += 1;
      home = list;
    }
    if (!home) continue;
    const listName = home.title ? home.title : listTitle(home);
    const here = new Set(tasks.filter(task => task.listId === home!.id && isLive(task)).map(task => `${fold(task.title)}|${task.due ?? ''}`));
    // Google's order per level, top level first so a subtask finds its parent's new id.
    const ids = new Map<string, string>();
    const levels = [google.tasks.filter(task => !task.parent), google.tasks.filter(task => task.parent)];
    for (const level of levels) {
      const byParent = new Map<string, GoogleTask[]>();
      for (const task of level) byParent.set(task.parent ?? '', [...(byParent.get(task.parent ?? '') ?? []), task]);
      for (const [parent, siblings] of byParent) {
        const ordered = [...siblings].sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0));
        const parentId = parent ? (ids.get(parent) ?? null) : null;
        const first = parentId ? null : topPosition(tasks, home.id, null);
        const keys = positionsBetween(null, first, ordered.length);
        ordered.forEach((task, index) => {
          const title = cleanTitle(task.title);
          const key = `${google.id}:${task.id}`;
          const detail = [task.due ? t('Due {day}', { day: task.due }) : '', task.done ? tc('task', 'Done') : ''].filter(Boolean).join(' · ');
          const base = { key, title: title || t(NO_TITLE), detail: [listName, detail].filter(Boolean).join(' · '), glyph: task.done ? 'check' : parentId ? 'indent' : 'checklist' };
          if (task.done && !choices.done) {
            doneLeft += 1;
            entries.push({ ...base, fate: 'skip', why: t('Done already: left out by your choice') });
            return;
          }
          if (here.has(`${fold(title)}|${task.due ?? ''}`)) {
            same += 1;
            entries.push({ ...base, fate: 'same' });
            return;
          }
          if (parent && !parentId) {
            entries.push({ ...base, fate: 'skip', why: t('Its parent task is not imported') });
            return;
          }
          const id = makeId();
          ids.set(task.id, id);
          const fields = taskFields({
            ...TASK_FIELD_DEFAULTS,
            doneDays: [],
            listId: home!.id,
            parentId,
            title,
            notes: task.notes.slice(0, TASK_LIMITS.notes),
            position: keys[index]!,
            done: task.done,
            doneAt: task.done ? (task.doneAt ?? task.updated ?? now) : null,
            due: task.due,
            createdAt: task.updated || now,
            deletedAt: null,
          });
          changes.push({ type: TASK_TYPE, id, patch: fields });
          taskIds.push(id);
          entries.push({ ...base, fate: 'new' });
        });
      }
    }
  }
  return { changes, entries, counts: { tasks: taskIds.length, lists: listsMade, same, doneLeft }, taskIds, listIds };
}

/** The preview's counts, in words. */
export function importCountWords(plan: TasksImportPlan, read: readonly GoogleList[]): { readonly icon: string; readonly text: string; readonly meta?: string }[] {
  const all = read.reduce((sum, list) => sum + list.tasks.length, 0);
  const lines: { icon: string; text: string; meta?: string }[] = [{ icon: 'list', text: plural(read.length, 'list'), meta: plural(all, 'task') }];
  lines.push({ icon: 'download', text: t('{tasks} to bring', { tasks: plural(plan.counts.tasks, 'task') }), ...(plan.counts.lists > 0 ? { meta: t('{lists} made', { lists: plural(plan.counts.lists, 'new list', 'new lists') }) } : {}) });
  if (plan.counts.same > 0) lines.push({ icon: 'check', text: t('{tasks} here already', { tasks: plural(plan.counts.same, 'task') }) });
  if (plan.counts.doneLeft > 0) lines.push({ icon: 'eyeOff', text: t('{tasks} done left out', { tasks: plural(plan.counts.doneLeft, 'task') }) });
  return lines;
}

/** Taking an import back: its tasks and its new lists tombstoned. */
export function undoImportChanges(plan: Pick<TasksImportPlan, 'taskIds' | 'listIds'>, now: number): Change[] {
  return [...plan.taskIds.map(id => ({ type: TASK_TYPE, id, patch: { deletedAt: now } }) as Change), ...plan.listIds.map(id => ({ type: TASK_LIST_TYPE, id, patch: { deletedAt: now } }) as Change)];
}
