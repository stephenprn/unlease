/**
 * Tasks on the server: its records sync like every app's; it has no routes of its own. Its work is
 * Carnet's reminders moved into tasks (`reminders.ts`: at start, and whenever a push brings a note
 * with a reminder); hourly, its bin empties (`bin.ts`); archives hold its lists and its days
 * (`markdown.ts`).
 */
import '@unlease/tasks/sync/types';
import type { SyncRecord } from '@unlease/core/sync/record';
import { DEFAULT_LIST_ID } from '@unlease/tasks/models/task';
import { TASK_LIST_TYPE } from '@unlease/tasks/sync/types';
import type { RecordStore } from '../../sync/records';
import type { SyncService } from '../../sync/service';
import type { ServerApp } from '../types';
import { tidyTasks } from './bin';
import { FOLDER, tasksMarkdown } from './markdown';
import { moveReminders } from './reminders';

export interface TasksAppOptions {
  readonly sync: SyncService;
  readonly records: RecordStore;
  readonly now: () => number;
}

export interface TasksApp extends ServerApp {
  /** Carnet's reminders moved into tasks now; how many. */
  moveReminders(): number;
}

export function createTasksApp(options: TasksAppOptions): TasksApp {
  let running = false;
  const move = (): number => moveReminders(options.records, options.sync, options.now());
  return {
    id: 'tasks',
    seeded: [{ type: TASK_LIST_TYPE, id: DEFAULT_LIST_ID }],
    readme: `\`${FOLDER}/\` : vos listes de tâches, ce qui a été fait, et l’historique de vos journées (\`${FOLDER}.md\`).`,
    moveReminders: move,
    stored: (records: readonly SyncRecord[]) => {
      if (!running) return;
      if (records.some(record => record.type === 'note' && typeof record.fields.reminderAt === 'number')) queueMicrotask(move);
    },
    start: () => {
      running = true;
      move();
    },
    stop: () => {
      running = false;
    },
    chores: now => tidyTasks(options.records, options.sync, now),
    markdown: all => tasksMarkdown(all),
  };
}
