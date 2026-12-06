/**
 * What Agenda does to Tasks' tasks it shows: « Fait », as Tasks ticks one (one that comes back moves
 * to its next day; its open subtasks are done with it), in one batch, with its undo.
 */
import { todayOf } from '@unlease/tasks/services/days';
import { complete } from '@unlease/tasks/services/plan';

import { getRecord, useLibraryStore, writeLocal, type LocalChange } from './libraryStore';

/** Ticks a task; its undo, or null when it is not open here. */
export function completeTask(id: string, now: number = Date.now()): (() => void) | null {
  const tasks = useLibraryStore.getState().todo.tasks;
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
