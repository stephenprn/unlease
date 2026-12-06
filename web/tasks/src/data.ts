/**
 * Tasks' records as its web app holds them. A leaf: it pulls in none of Tasks' screens. Agenda shows
 * the tasks with a day of their own through Tasks' package, never through this web app.
 */
import type { AppData } from '@shared/modules';
import { ensureFirstList } from './app/store/actions';
import { tasksProjection } from './app/store/library';

export const tasksData: AppData = {
  id: 'tasks',
  projection: tasksProjection,
  boot: ensureFirstList,
  refPaths: { task: id => `/tasks/task/${encodeURIComponent(id)}` },
};
