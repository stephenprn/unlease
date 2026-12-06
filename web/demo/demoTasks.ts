/**
 * The demo's tasks, all made up: the first list with the day's errands, a home list with the chores
 * that come back (the laundry due again, the bathroom late, the groceries whenever needed, the bins on
 * their days), a work list with a task and its subtasks; today planned, one task left over from
 * yesterday, one put off three times; and the last week kept in the history, with a word on a day.
 */
import { DEFAULT_LIST_ID, TASK_FIELD_DEFAULTS, type Task } from '@unlease/tasks/models/task';
import { taskDayId, type DayEntry } from '@unlease/tasks/models/day';
import { addDays, todayOf } from '@unlease/tasks/services/days';
import { taskFields, taskListFields } from '@unlease/tasks/sync/entities';
import { TASK_LIST_TYPE, TASK_TYPE } from '@unlease/tasks/sync/types';

import type { LocalChange } from '@shared/app/store/records';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const HOME_LIST = 'demo-tasks-home';
const WORK_LIST = 'demo-tasks-work';

export function tasksChanges(now: number): { readonly time: number; readonly changes: LocalChange[] }[] {
  const today = todayOf(now);
  const day = (offset: number): string => addDays(today, offset);
  let position = 0;
  const task = (id: string, title: string, fields: Partial<Omit<Task, 'id' | 'editedAt'>> = {}): LocalChange => {
    position += 1;
    return {
      type: TASK_TYPE,
      id,
      patch: taskFields({ ...TASK_FIELD_DEFAULTS, doneDays: [], listId: DEFAULT_LIST_ID, title, position: `a${String(position).padStart(2, '0')}`, createdAt: now - 10 * DAY, deletedAt: null, ...fields }),
    };
  };
  const entry = (id: string, title: string, list: string, outcome: DayEntry['outcome'], planned = true, extra: Partial<DayEntry> = {}): DayEntry => ({ task: id, title, list, planned, outcome, ...extra });
  const keptDay = (offset: number, entries: DayEntry[], note = ''): LocalChange => ({
    type: 'taskDay',
    id: taskDayId(day(offset)),
    patch: { day: day(offset), entries, note, closedAt: now + offset * DAY + 2 * HOUR, deletedAt: null },
  });
  return [
    {
      time: now - 14 * DAY,
      changes: [
        { type: TASK_LIST_TYPE, id: HOME_LIST, patch: taskListFields({ title: 'Home', position: 'a1', sort: 'mine', createdAt: now - 14 * DAY }) },
        { type: TASK_LIST_TYPE, id: WORK_LIST, patch: taskListFields({ title: 'Work', position: 'a2', sort: 'date', createdAt: now - 14 * DAY }) },
      ],
    },
    {
      time: now - 6 * DAY,
      changes: [
        // The first list: today's errands.
        task('demo-task-plumber', 'Call the plumber about the boiler', { due: today, time: '10:00', planned: today, plannedFirst: today }),
        task('demo-task-invoice', 'Send the invoice to Atelier Nord', { planned: today, plannedFirst: today, starred: true, starredAt: now - 2 * DAY, notes: 'November, with the two extra days of the workshop.' }),
        task('demo-task-train', 'Book the train to Lyon for the 18th', { planned: today, plannedFirst: day(-3), deferrals: 3 }),
        task('demo-task-passport', 'Renew the passport photos', { planned: day(-1), plannedFirst: day(-1) }),
        task('demo-task-gift', 'Find a present for Inès', { due: day(4), starred: true, starredAt: now - 5 * DAY }),
        task('demo-task-library', 'Return the library books', { done: true, doneAt: now - 2 * HOUR, planned: today, plannedFirst: today }),
        // Home: what comes back.
        task('demo-task-laundry', 'Laundry', { listId: HOME_LIST, repeat: { mode: 'after', every: 4, unit: 'day', days: [] }, doneDays: [day(-12), day(-8), day(-4)] }),
        task('demo-task-bathroom', 'Clean the bathroom', { listId: HOME_LIST, repeat: { mode: 'after', every: 7, unit: 'day', days: [] }, doneDays: [day(-18), day(-10)] }),
        task('demo-task-groceries', 'Groceries', { listId: HOME_LIST, repeat: { mode: 'free', every: 1, unit: 'day', days: [] }, doneDays: [day(-9), day(-5), day(-2)], notes: 'Oat milk, lemons, rice, coffee.' }),
        task('demo-task-plants', 'Water the plants', { listId: HOME_LIST, repeat: { mode: 'after', every: 3, unit: 'day', days: [] }, doneDays: [day(-6), day(-3), today], planned: today, plannedFirst: today }),
        task('demo-task-bins', 'Take the bins out', { listId: HOME_LIST, repeat: { mode: 'schedule', every: 1, unit: 'week', days: [1, 4] }, due: day(1), time: '20:00', doneDays: [day(-6), day(-3)] }),
        task('demo-task-rent', 'Pay the rent', { listId: HOME_LIST, repeat: { mode: 'schedule', every: 1, unit: 'month', days: [] }, due: day(9), doneDays: [day(-21)] }),
        // Work: a task and its subtasks.
        task('demo-task-review', 'Prepare the quarterly review', { listId: WORK_LIST, due: day(2), starred: true, starredAt: now - DAY }),
        task('demo-task-review-1', 'Gather the numbers from finance', { listId: WORK_LIST, parentId: 'demo-task-review', done: true, doneAt: now - 2 * DAY }),
        task('demo-task-review-2', 'Draft the slides', { listId: WORK_LIST, parentId: 'demo-task-review', done: true, doneAt: now - DAY }),
        task('demo-task-review-3', 'Book a room for Thursday', { listId: WORK_LIST, parentId: 'demo-task-review' }),
        task('demo-task-offsite', 'Reply to Camille about the offsite', { listId: WORK_LIST, due: day(-1) }),
        task('demo-task-badge', 'Order a new badge', { listId: WORK_LIST, done: true, doneAt: now - 3 * DAY }),
      ],
    },
    {
      time: now - 2 * HOUR,
      changes: [
        keptDay(-1, [entry('demo-task-groceries', 'Groceries', HOME_LIST, 'done', true, { routine: true }), entry('demo-task-passport', 'Renew the passport photos', DEFAULT_LIST_ID, 'open'), entry('demo-task-train', 'Book the train to Lyon for the 18th', DEFAULT_LIST_ID, 'tomorrow', true, { to: today }), entry('demo-task-review-2', 'Draft the slides', WORK_LIST, 'done', false)]),
        keptDay(-2, [entry('demo-task-groceries', 'Groceries', HOME_LIST, 'done', true, { routine: true }), entry('demo-task-train', 'Book the train to Lyon for the 18th', DEFAULT_LIST_ID, 'tomorrow', true, { to: day(-1) }), entry('demo-task-review-1', 'Gather the numbers from finance', WORK_LIST, 'done')], 'Long day, but the numbers are in.'),
        keptDay(-3, [entry('demo-task-plants', 'Water the plants', HOME_LIST, 'done', true, { routine: true }), entry('demo-task-badge', 'Order a new badge', WORK_LIST, 'done'), entry('demo-task-train', 'Book the train to Lyon for the 18th', DEFAULT_LIST_ID, 'tomorrow', true, { to: day(-2) })]),
        keptDay(-4, [entry('demo-task-laundry', 'Laundry', HOME_LIST, 'done', true, { routine: true }), entry('demo-task-dentist', 'Call the dentist', DEFAULT_LIST_ID, 'done'), entry('demo-task-tax', 'Look at the tax form', DEFAULT_LIST_ID, 'list')]),
        keptDay(-5, [entry('demo-task-groceries', 'Groceries', HOME_LIST, 'done', true, { routine: true }), entry('demo-task-old', 'Sort the old photos', DEFAULT_LIST_ID, 'dropped')], 'Let the photos go: not this month.'),
      ],
    },
  ];
}
