/**
 * Tasks' tasks as Agenda holds them on this phone: those with a day lie on the calendar (its
 * « Tâches » layer, as Google Calendar shows Google Tasks'), and « Fait » ticks one. Agenda's own
 * small projection of the `task` records (Agenda syncs Tasks' types: `APPS.calendar.reads`), kept
 * under its own key of Agenda's state (`nested('todo', …)`), so nothing of Tasks' app loads here.
 */
import type { SyncRecord } from '@unlease/core/sync/record';
import type { Task } from '@unlease/tasks/models/task';
import { taskFromRecord } from '@unlease/tasks/sync/entities';
import { TASK_TYPE } from '@unlease/tasks/sync/types';
import type { LibraryBase, LibraryProjection } from '@shared/app/store/library';

export interface TasksState extends LibraryBase {
  readonly tasks: Readonly<Record<string, Task>>;
}

const EMPTY: TasksState = { tasks: {}, revision: 0 };

export function tasksProjection(): LibraryProjection<TasksState> {
  return {
    empty: EMPTY,
    decode(base: TasksState, changed: readonly SyncRecord[]): TasksState {
      let tasks = base.tasks;
      for (const record of changed) {
        if (record.type !== TASK_TYPE) continue;
        if (tasks === base.tasks) tasks = { ...base.tasks };
        (tasks as Record<string, Task>)[record.id] = taskFromRecord(record);
      }
      return tasks === base.tasks ? base : { ...base, tasks };
    },
    clear: () => undefined,
  };
}
