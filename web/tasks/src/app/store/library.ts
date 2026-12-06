/**
 * Tasks' library: every list, task and day kept, and the settings every device shares, in memory,
 * folded from the shell's records (`@shared/app/store/records`, which writes them through to
 * IndexedDB and syncs them). A leaf: it pulls in none of Tasks' screens.
 *
 * Re-render discipline (load-bearing): each map is copied on write and an entry is replaced only when
 * its own record changed, so a selector on one task re-renders for that task alone.
 */
import { create } from 'zustand';

import type { TaskDay } from '@unlease/tasks/models/day';
import { TASKS_SETTINGS_DEFAULTS, TASKS_SETTINGS_TYPE, type TasksSettings } from '@unlease/tasks/models/settings';
import type { Task, TaskList } from '@unlease/tasks/models/task';
import { taskDayFromRecord, taskFromRecord, taskListFromRecord, tasksSettingsFromRecord } from '@unlease/tasks/sync/entities';
import { TASKS_SETTINGS_ID, TASKS_TYPES } from '@unlease/tasks/sync/types';

import type { Projection } from '@shared/app/store/records';

export interface TasksState {
  readonly lists: Readonly<Record<string, TaskList>>;
  readonly tasks: Readonly<Record<string, Task>>;
  readonly days: Readonly<Record<string, TaskDay>>;
  readonly settings: TasksSettings;
  /** Bumped by every change: cheap invalidation for derived caches. */
  readonly revision: number;
}

const EMPTY: TasksState = { lists: {}, tasks: {}, days: {}, settings: TASKS_SETTINGS_DEFAULTS, revision: 0 };

export const useTasksStore = create<TasksState>(() => EMPTY);

/** What the shell feeds: Tasks' records, and only those. */
export const tasksProjection: Projection = {
  types: TASKS_TYPES,
  apply(changed, fresh) {
    useTasksStore.setState(state => {
      const base = fresh ? EMPTY : state;
      let lists = base.lists as Record<string, TaskList>;
      let tasks = base.tasks as Record<string, Task>;
      let days = base.days as Record<string, TaskDay>;
      let settings = base.settings;
      for (const record of changed) {
        if (record.type === 'task') {
          if (tasks === base.tasks) tasks = { ...base.tasks };
          tasks[record.id] = taskFromRecord(record);
        } else if (record.type === 'taskList') {
          if (lists === base.lists) lists = { ...base.lists };
          lists[record.id] = taskListFromRecord(record);
        } else if (record.type === 'taskDay') {
          if (days === base.days) days = { ...base.days };
          days[record.id] = taskDayFromRecord(record);
        } else if (record.type === TASKS_SETTINGS_TYPE && record.id === TASKS_SETTINGS_ID) {
          settings = tasksSettingsFromRecord(record);
        }
      }
      return { lists, tasks, days, settings, revision: base.revision + 1 };
    }, true);
  },
  clear() {
    useTasksStore.setState(EMPTY, true);
  },
};

export const taskList = (state: TasksState): Task[] => Object.values(state.tasks);
export const listList = (state: TasksState): TaskList[] => Object.values(state.lists);
export const dayList = (state: TasksState): TaskDay[] => Object.values(state.days);
