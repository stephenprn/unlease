/**
 * Tasks' tidying, hourly: a task in the bin past its week is tombstoned, its subtasks with it
 * (records are never removed, or an offline device would bring them back).
 */
import { taskFromRecord } from '@unlease/tasks/sync/entities';
import { TASK_TYPE } from '@unlease/tasks/sync/types';
import type { RecordStore } from '../../sync/records';
import type { ServerEdit, SyncService } from '../../sync/service';

const DAY = 86_400_000;
/** How long a task stays in the bin, as every app's bin. */
export const TRASH_RETENTION_DAYS = 7;

export function tidyTasks(records: RecordStore, sync: SyncService, now: number): number {
  const cutoff = now - TRASH_RETENTION_DAYS * DAY;
  const tasks = records.ofType(TASK_TYPE).map(taskFromRecord);
  const expired = new Set(tasks.filter(task => task.deletedAt === null && task.trashedAt !== null && task.trashedAt < cutoff).map(task => task.id));
  for (const task of tasks) if (task.deletedAt === null && task.parentId !== null && expired.has(task.parentId)) expired.add(task.id);
  const tombstone: ServerEdit['patch'] = current => (typeof current.fields.deletedAt === 'number' ? null : { deletedAt: now });
  const edits: ServerEdit[] = [...expired].map(id => ({ type: TASK_TYPE, id, patch: tombstone }));
  return edits.length > 0 ? sync.apply(edits).length : 0;
}
