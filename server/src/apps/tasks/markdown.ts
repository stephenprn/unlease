/**
 * Tasks in a backup, as people read it: `Tasks/Tasks.md`, each list with its open tasks as boxes to
 * tick (their day, their rhythm, their subtasks under them) and what was done; then the days as they
 * went, the newest first. Nothing when Tasks holds nothing but its empty first list. In French, as
 * the server's own words in an archive are.
 */
import { getLocale, setLocale } from '@unlease/core/i18n';
import { APP_NAME } from '@unlease/tasks/brand';
import { addTasksFrench } from '@unlease/tasks/i18n';
import { listsInOrder, listTitle, listView } from '@unlease/tasks/services/lists';
import { repeatWords } from '@unlease/tasks/services/repeat';
import { taskDayFromRecord, taskFromRecord, taskListFromRecord } from '@unlease/tasks/sync/entities';
import { TASK_LIST_TYPE, TASK_TYPE } from '@unlease/tasks/sync/types';
import { TASK_DAY_TYPE, type DayOutcome } from '@unlease/tasks/models/day';
import type { Task } from '@unlease/tasks/models/task';
import { escapeLabel, type MarkdownFile } from '../../backup/markdown';
import type { StoredRecord } from '../../sync/records';

export const FOLDER = APP_NAME;

let frenchAdded = false;

const OUTCOMES: Readonly<Record<DayOutcome, string>> = {
  done: 'faite',
  tomorrow: 'reportée au lendemain',
  moved: 'reportée',
  list: 'remise dans sa liste',
  dropped: 'laissée de côté',
  open: 'restée ouverte',
};

function taskLine(task: Task, indent: string): string {
  const parts = [`${indent}- [${task.done ? 'x' : ' '}] ${escapeLabel(task.title || 'Sans titre')}`];
  const meta: string[] = [];
  if (task.due) meta.push(task.time ? `${task.due} ${task.time}` : task.due);
  if (task.repeat) meta.push(repeatWords(task.repeat));
  if (task.starred) meta.push('suivie');
  if (meta.length > 0) parts.push(` (${meta.join(', ')})`);
  return parts.join('');
}

export function tasksMarkdown(all: readonly StoredRecord[]): MarkdownFile[] {
  const tasks = all.filter(record => record.type === TASK_TYPE).map(taskFromRecord);
  const days = all.filter(record => record.type === TASK_DAY_TYPE).map(taskDayFromRecord).filter(day => day.deletedAt === null && day.entries.length + day.note.length > 0);
  if (tasks.every(task => task.deletedAt !== null || task.trashedAt !== null) && days.length === 0) return [];
  if (!frenchAdded) {
    addTasksFrench();
    frenchAdded = true;
  }
  const lists = listsInOrder(all.filter(record => record.type === TASK_LIST_TYPE).map(taskListFromRecord));
  const before = getLocale();
  setLocale('fr');
  try {
    const lines = [`# ${FOLDER}`, ''];
    for (const list of lists) {
      const view = listView(list.id, tasks, list.sort);
      if (view.open.length + view.done.length === 0) continue;
      lines.push(`## ${escapeLabel(listTitle(list))}`, '');
      for (const row of view.open) {
        lines.push(taskLine(row.task, ''));
        if (row.task.notes.trim()) lines.push(...row.task.notes.trim().split('\n').map(line => `  ${line}`));
        for (const child of row.children) lines.push(taskLine(child, '  '));
      }
      if (view.done.length > 0) {
        lines.push('', 'Terminées :', '');
        for (const task of view.done) lines.push(taskLine(task, ''));
      }
      lines.push('');
    }
    if (days.length > 0) {
      lines.push('## Historique', '');
      for (const day of [...days].sort((a, b) => (a.day < b.day ? 1 : -1))) {
        lines.push(`### ${day.day}`, '');
        for (const entry of day.entries) lines.push(`- ${escapeLabel(entry.title || 'Sans titre')} : ${OUTCOMES[entry.outcome]}${entry.to ? ` (${entry.to})` : ''}${entry.planned ? '' : ', en plus du plan'}`);
        if (day.note.trim()) lines.push('', `> ${day.note.trim().split('\n').join('\n> ')}`);
        lines.push('');
      }
    }
    return [{ path: `${FOLDER}/${FOLDER}.md`, text: lines.join('\n') }];
  } finally {
    setLocale(before);
  }
}
