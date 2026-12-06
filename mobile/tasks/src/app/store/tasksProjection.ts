/**
 * Tasks' records as screens read them: every list, task and day kept, and the settings every device
 * shares. A projection of the shared library (`@shared/app/store/library`): only the touched maps are
 * replaced, and an entry keeps its identity unless its own record changed.
 */
import type { SyncRecord } from '@unlease/core/sync/record';
import { TASK_DAY_TYPE, type TaskDay } from '@unlease/tasks/models/day';
import { TASKS_SETTINGS_DEFAULTS, TASKS_SETTINGS_ID, TASKS_SETTINGS_TYPE, type TasksSettings } from '@unlease/tasks/models/settings';
import type { Task, TaskList } from '@unlease/tasks/models/task';
import { taskDayFromRecord, taskFromRecord, taskListFromRecord, tasksSettingsFromRecord } from '@unlease/tasks/sync/entities';
import { TASK_LIST_TYPE, TASK_TYPE } from '@unlease/tasks/sync/types';
import type { LibraryBase, LibraryProjection } from '@shared/app/store/library';

export interface TasksState extends LibraryBase {
  readonly lists: Readonly<Record<string, TaskList>>;
  readonly tasks: Readonly<Record<string, Task>>;
  readonly days: Readonly<Record<string, TaskDay>>;
  readonly settings: TasksSettings;
}

const EMPTY: TasksState = { lists: {}, tasks: {}, days: {}, settings: TASKS_SETTINGS_DEFAULTS, revision: 0 };

export function tasksProjection(): LibraryProjection<TasksState> {
  return {
    empty: EMPTY,
    decode(base, changed: readonly SyncRecord[]) {
      let lists = base.lists as Record<string, TaskList>;
      let tasks = base.tasks as Record<string, Task>;
      let days = base.days as Record<string, TaskDay>;
      let settings = base.settings;
      for (const record of changed) {
        if (record.type === TASK_TYPE) {
          if (tasks === base.tasks) tasks = { ...base.tasks };
          tasks[record.id] = taskFromRecord(record);
        } else if (record.type === TASK_LIST_TYPE) {
          if (lists === base.lists) lists = { ...base.lists };
          lists[record.id] = taskListFromRecord(record);
        } else if (record.type === TASK_DAY_TYPE) {
          if (days === base.days) days = { ...base.days };
          days[record.id] = taskDayFromRecord(record);
        } else if (record.type === TASKS_SETTINGS_TYPE && record.id === TASKS_SETTINGS_ID) {
          settings = tasksSettingsFromRecord(record);
        }
      }
      return { ...base, lists, tasks, days, settings };
    },
    clear() {
      // Nothing kept outside the state.
    },
  };
}
