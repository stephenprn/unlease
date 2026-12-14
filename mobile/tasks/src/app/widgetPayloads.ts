/**
 * What each home-screen widget draws, as plain data built from the library with the package's words
 * and order (`todayView`, `listView`, `starredTasks`), so the native widget only lays it out
 * (android/.../widget). A widget shows a first screenful; the rest is a tap away in the app.
 */
import { getLocale, t } from '@unlease/core/i18n';
import { formatDay, weekdayNames } from '@unlease/core/services/format';
import type { Task } from '@unlease/tasks/models/task';
import { todayOf } from '@unlease/tasks/services/days';
import { listTitle, listView, starredTasks } from '@unlease/tasks/services/lists';
import { doneOn, lastDoneWords } from '@unlease/tasks/services/repeat';
import { todayView } from '@unlease/tasks/services/today';
import { dayProgress, dueChip } from '@unlease/tasks/services/words';

import { dayOf } from './store/actions';
import { viewedLists } from './viewing';
import type { LibraryState } from './store/libraryStore';

export const WIDGET_LIMITS = { rows: 60 } as const;

/** « Suivies », as a list widget's target. */
export const STARRED_TARGET = 'starred';

export interface WidgetRow {
  readonly id: string;
  readonly title: string;
  /** Its day as a chip (« Demain 18:00 »), '' without one. */
  readonly meta: string;
  readonly late: boolean;
  readonly checked: boolean;
  /** A task of a list someone shares to view: its box is not this person's to tick (a tick on it is not written, `applyWidgetTicks`). Absent otherwise. */
  readonly readOnly?: true;
}

export interface TodayPayload {
  readonly v: 1;
  readonly kind: 'today';
  /** The same as the widget's target, '' (the store draws only a picture of what it shows). */
  readonly id: '';
  readonly gone: false;
  /** « Lun. 7 déc. ». */
  readonly day: string;
  /** « 3 sur 5 faites », or '' with nothing planned. */
  readonly progress: string;
  /** Nothing planned yet: the widget offers the plan. */
  readonly unplanned: boolean;
  readonly rows: readonly WidgetRow[];
}

export interface ListPayload {
  readonly v: 1;
  readonly kind: 'list';
  readonly id: string;
  readonly gone: boolean;
  readonly title: string;
  /** « 4 à faire ». */
  readonly count: string;
  readonly starred: boolean;
  readonly rows: readonly WidgetRow[];
}

export type WidgetPayload = TodayPayload | ListPayload;

/** « Lun. 7 déc. » (English « Mon 7 Dec »). */
function shortDay(now: number): string {
  const name = weekdayNames()[new Date(now).getDay()] ?? '';
  const weekday = getLocale() === 'fr' ? `${name.charAt(0).toUpperCase()}${name.slice(1, 3)}.` : name.slice(0, 3);
  return `${weekday} ${formatDay(now, now)}`;
}

function row(task: Task, checked: boolean, today: string, now: number): WidgetRow {
  const chip = dueChip(task, today, now);
  const meta = chip?.text ?? (task.repeat && !checked ? lastDoneWords(task, today) : '');
  return { id: task.id, title: task.title || t('Untitled task'), meta, late: chip?.late === true && !checked, checked, ...(viewedLists().has(task.listId) ? { readOnly: true as const } : {}) };
}

export function todayPayload(state: LibraryState, now: number): TodayPayload {
  const today = todayOf(now);
  const view = todayView(Object.values(state.tasks), Object.values(state.days), state.settings, today, dayOf);
  const rows = [...view.open.map(each => row(each.task, false, today, now)), ...view.done.map(each => row(each.task, true, today, now))].slice(0, WIDGET_LIMITS.rows);
  return { v: 1, kind: 'today', id: '', gone: false, day: shortDay(now), progress: view.total > 0 ? dayProgress(view.done.length, view.total) : '', unplanned: !view.planned && view.total === 0, rows };
}

export function listPayload(state: LibraryState, target: string, now: number): ListPayload {
  const today = todayOf(now);
  const all = Object.values(state.tasks);
  if (target === STARRED_TARGET) {
    const starred = starredTasks(all);
    return { v: 1, kind: 'list', id: target, gone: false, title: t('Starred'), count: t('{count} to do', { count: starred.length }), starred: true, rows: starred.slice(0, WIDGET_LIMITS.rows).map(task => row(task, false, today, now)) };
  }
  const list = state.lists[target];
  if (!list || list.deletedAt !== null) return { v: 1, kind: 'list', id: target, gone: true, title: '', count: '', starred: false, rows: [] };
  const view = listView(target, all, list.sort);
  return { v: 1, kind: 'list', id: target, gone: false, title: listTitle(list), count: t('{count} to do', { count: view.open.length }), starred: false, rows: view.open.slice(0, WIDGET_LIMITS.rows).map(each => row(each.task, doneOn(each.task, today, dayOf), today, now)) };
}

export function widgetPayload(kind: 'today' | 'list', target: string, state: LibraryState, now: number): WidgetPayload {
  return kind === 'today' ? todayPayload(state, now) : listPayload(state, target, now);
}
