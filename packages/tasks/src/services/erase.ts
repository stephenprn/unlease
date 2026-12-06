/**
 * « Effacer des données » in Tasks (`core/services/erase`): the tasks (with every list but the first,
 * which every device seeds), and the history of the days (the tasks kept).
 */
import { t } from '@unlease/core/i18n';
import { tombstones, type EraseChange, type ErasePart } from '@unlease/core/services/erase';
import { plural } from '@unlease/core/services/format';
import { TASK_DAY_TYPE, type TaskDay } from '../models/day';
import { DEFAULT_LIST_ID, type Task, type TaskList } from '../models/task';
import { TASK_LIST_TYPE, TASK_TYPE } from '../sync/types';

export const TASKS_ERASE_PARTS = ['tasks', 'history'] as const;

const live = <T extends { readonly deletedAt: number | null }>(records: readonly T[]): T[] => records.filter(record => record.deletedAt === null);

export function eraseParts(tasks: readonly Task[], lists: readonly TaskList[], days: readonly TaskDay[]): ErasePart[] {
  const taskCount = live(tasks).length;
  const listCount = live(lists).filter(list => list.id !== DEFAULT_LIST_ID).length;
  const dayCount = live(days).length;
  return [
    {
      id: 'tasks',
      title: t('Tasks and lists'),
      detail: taskCount + listCount === 0 ? t('No tasks') : t('{tasks}, in {lists}', { tasks: plural(taskCount, 'task'), lists: plural(listCount + 1, 'list') }),
      count: taskCount + listCount,
      glyph: 'checklist',
    },
    { id: 'history', title: t('History of your days'), detail: dayCount === 0 ? t('No days kept') : t('{days}; the tasks stay', { days: plural(dayCount, 'day') }), count: dayCount, glyph: 'calendar' },
  ];
}

export function eraseChanges(tasks: readonly Task[], lists: readonly TaskList[], days: readonly TaskDay[], chosen: ReadonlySet<string>, now: number): EraseChange[] {
  const changes: EraseChange[] = [];
  if (chosen.has('tasks')) {
    changes.push(...tombstones(TASK_TYPE, live(tasks).map(task => task.id), now));
    changes.push(...tombstones(TASK_LIST_TYPE, live(lists).filter(list => list.id !== DEFAULT_LIST_ID).map(list => list.id), now));
  }
  if (chosen.has('history')) changes.push(...tombstones(TASK_DAY_TYPE, live(days).map(day => day.id), now));
  return changes;
}
