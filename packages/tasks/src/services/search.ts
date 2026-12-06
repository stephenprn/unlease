/**
 * Tasks' search: a task by its title or its details, accents or not, a title's hit first, open
 * tasks before done ones (the spotlight's documents, the search field of a list).
 */
import { foldText, queryTerms, scoreTerms } from '@unlease/core/services/search';
import { isLive, type Task } from '../models/task';

export interface TaskHit {
  readonly task: Task;
  readonly score: number;
}

export function searchTasks(tasks: readonly Task[], query: string): TaskHit[] {
  const terms = queryTerms(query);
  if (terms.length === 0) return [];
  const hits: TaskHit[] = [];
  for (const task of tasks) {
    if (!isLive(task)) continue;
    const score = scoreTerms(foldText(task.title), foldText(task.notes), terms);
    if (score !== null) hits.push({ task, score });
  }
  return hits.sort((a, b) => Number(a.task.done) - Number(b.task.done) || b.score - a.score || b.task.editedAt - a.task.editedAt);
}
