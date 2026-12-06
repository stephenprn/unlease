/**
 * Tasks' tasks as Agenda holds them: those with a day lie on the calendar (its « Tâches » layer, as
 * Google Calendar shows Google Tasks'), and « Fait » ticks one. Its own small projection of the
 * `task` records (Agenda syncs Tasks' types: `APPS.calendar.reads`), so nothing of Tasks' web app
 * loads here; a task opens in Tasks' own web app (`suitePlace`).
 */
import { create } from 'zustand';

import type { Task } from '@unlease/tasks/models/task';
import { todayOf } from '@unlease/tasks/services/days';
import { complete } from '@unlease/tasks/services/plan';
import { taskFromRecord } from '@unlease/tasks/sync/entities';
import { TASK_TYPE, TASKS_TYPES } from '@unlease/tasks/sync/types';

import type { AppData } from '@shared/modules';
import { getRecord, writeLocal, type LocalChange, type Projection } from '@shared/app/store/records';

export interface TasksLayerState {
  readonly tasks: Readonly<Record<string, Task>>;
  readonly revision: number;
}

const EMPTY: TasksLayerState = { tasks: {}, revision: 0 };

export const useTasksLayerStore = create<TasksLayerState>(() => EMPTY);

const projection: Projection = {
  types: TASKS_TYPES,
  apply(changed, fresh) {
    useTasksLayerStore.setState(state => {
      const base = fresh ? EMPTY : state;
      let tasks = base.tasks;
      for (const record of changed) {
        if (record.type !== TASK_TYPE) continue;
        if (tasks === base.tasks) tasks = { ...base.tasks };
        (tasks as Record<string, Task>)[record.id] = taskFromRecord(record);
      }
      return { tasks, revision: base.revision + 1 };
    }, true);
  },
  clear() {
    useTasksLayerStore.setState(EMPTY, true);
  },
};

/** Tasks' records in Agenda's web app: read, and ticked; their places in Tasks' own web app (`suitePlace`). */
export const tasksLayerData: AppData = { id: 'tasks', projection };

/** A task's title now; null when it is gone or in the bin; '' untitled. */
export function taskTitle(id: string): string | null {
  const task = useTasksLayerStore.getState().tasks[id];
  return task && task.deletedAt === null && task.trashedAt === null ? task.title.trim() : null;
}

/** « Fait » on a task shown here, as Tasks ticks it (one that comes back moves to its next day), in one batch; its undo, or null when it is not open. */
export function completeTask(id: string, now: number = Date.now()): (() => void) | null {
  const tasks = useTasksLayerStore.getState().tasks;
  const task = tasks[id];
  if (!task || task.deletedAt !== null || task.trashedAt !== null || task.done) return null;
  const children = Object.values(tasks).filter(each => each.parentId === id);
  const changes: LocalChange[] = complete(task, children, todayOf(now), now).map(change => ({ type: change.type, id: change.id, patch: change.patch }));
  const before: LocalChange[] = changes.map(change => {
    const record = getRecord(change.type, change.id);
    return { type: change.type, id: change.id, patch: Object.fromEntries(Object.keys(change.patch).map(field => [field, record?.fields[field] ?? null])) };
  });
  writeLocal(changes, now);
  return () => writeLocal(before);
}
