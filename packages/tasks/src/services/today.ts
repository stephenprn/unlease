/**
 * « Ma journée » as both clients draw it, from the tasks, the lists and the days kept: today's tasks
 * (planned, or falling on today) in their order, those done today apart, what was left over from the
 * days before, whether the day was planned and looked back on, and how full it is. The same model
 * feeds the phone's widget.
 */
import { taskDayId, type TaskDay } from '../models/day';
import { STALE_AFTER, type TasksSettings } from '../models/settings';
import { isOpen, type Day, type Task } from '../models/task';
import { fallsOn, inDay, isLeftover, isStale } from './plan';
import { doneOn } from './repeat';

export interface DayRow {
  readonly task: Task;
  readonly done: boolean;
  /** It is there because its day is today or past, not because it was planned. */
  readonly falling: boolean;
  /** Its own day is past. */
  readonly late: boolean;
  /** Put off often enough to ask what to do with it. */
  readonly stale: boolean;
}

export interface TodayView {
  readonly day: Day;
  /** Still to do, in the day's order: what falls on it late first, then planned and falling, by position. */
  readonly open: readonly DayRow[];
  /** Done today, the latest first. */
  readonly done: readonly DayRow[];
  /** Left over from the days before, still to decide. */
  readonly leftovers: readonly Task[];
  /** Something was planned for today (not only what fell on it). */
  readonly planned: boolean;
  /** Looked back on (« Faire le point »). */
  readonly closed: boolean;
  /** How many tasks make the day, done ones included, and whether that is past a full day. */
  readonly total: number;
  readonly full: boolean;
}

const byPosition = (a: Task, b: Task): number => (a.position < b.position ? -1 : a.position > b.position ? 1 : a.id < b.id ? -1 : 1);

export function todayView(tasks: readonly Task[], days: readonly TaskDay[], settings: Pick<TasksSettings, 'dayCap'>, today: Day, dayOf: (at: number) => Day): TodayView {
  const rows: DayRow[] = [];
  for (const task of tasks) {
    const done = doneOn(task, today, dayOf);
    if (!inDay(task, today, done)) continue;
    const falling = task.planned !== today && fallsOn(task, today);
    rows.push({ task, done, falling, late: task.due !== null && task.due < today && !done, stale: !done && isStale(task, STALE_AFTER) });
  }
  const open = rows.filter(row => !row.done).sort((a, b) => Number(b.late) - Number(a.late) || (a.task.time ?? '99').localeCompare(b.task.time ?? '99') || byPosition(a.task, b.task));
  const doneAt = (row: DayRow): number => row.task.doneAt ?? row.task.editedAt;
  const done = rows.filter(row => row.done).sort((a, b) => doneAt(b) - doneAt(a));
  const kept = days.find(day => day.id === taskDayId(today) && day.deletedAt === null);
  return {
    day: today,
    open,
    done,
    leftovers: tasks.filter(task => isLeftover(task, today)),
    planned: tasks.some(task => task.planned === today && task.parentId === null && (isOpen(task) || doneOn(task, today, dayOf))),
    closed: kept?.closedAt != null,
    total: rows.length,
    full: rows.length > settings.dayCap,
  };
}
