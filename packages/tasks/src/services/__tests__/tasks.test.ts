import { describe, expect, it } from 'vitest';

import { setLocale } from '@unlease/core/i18n';
import type { SyncRecord } from '@unlease/core/sync/record';
import { taskDayId } from '../../models/day';
import { TASKS_SETTINGS_DEFAULTS } from '../../models/settings';
import { DEFAULT_LIST_ID, TASK_FIELD_DEFAULTS, type Task } from '../../models/task';
import { taskFields, taskFromRecord } from '../../sync/entities';
import { addDays, addMonths, momentOf, weekdayOf } from '../days';
import { dayEntries, historyDays } from '../history';
import { listView, listsInOrder } from '../lists';
import { planNotices } from '../notices';
import { complete, inDay, isLeftover, putOff, settleLeftovers, suggestions } from '../plan';
import { readQuickTask } from '../quickAdd';
import { dueness, lastDoneWords, nextAfter, nextScheduled, repeatWords } from '../repeat';
import { reviewChanges } from '../review';

const TODAY = '2026-12-07'; // a Monday
const NOW = new Date(2026, 11, 7, 10, 0).getTime();
const dayOf = (at: number): string => {
  const date = new Date(at);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

let seq = 0;
function task(fields: Partial<Task> = {}): Task {
  seq += 1;
  return { ...TASK_FIELD_DEFAULTS, doneDays: [], id: `t${seq}`, listId: DEFAULT_LIST_ID, title: `Task ${seq}`, position: `a${seq}`, createdAt: 0, deletedAt: null, editedAt: 0, ...fields };
}

describe('days', () => {
  it('counts on the calendar, not the clock', () => {
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(weekdayOf(TODAY)).toBe(1);
    expect(new Date(momentOf('2026-12-07', '08:30')).getHours()).toBe(8);
  });
});

describe('a task that comes back', () => {
  it('on a calendar, moves to the next day of its rhythm after today', () => {
    const weekly = { mode: 'schedule', every: 1, unit: 'week', days: [1, 4] } as const;
    expect(nextScheduled(weekly, '2026-12-01', TODAY)).toBe('2026-12-10');
    expect(nextScheduled({ mode: 'schedule', every: 2, unit: 'week', days: [1] }, '2026-11-30', TODAY)).toBe('2026-12-14');
    expect(nextScheduled({ mode: 'schedule', every: 1, unit: 'month', days: [] }, '2026-01-31', TODAY)).toBe('2026-12-31');
    expect(nextScheduled({ mode: 'schedule', every: 1, unit: 'day', days: [] }, '2026-11-01', TODAY)).toBe('2026-12-08');
  });

  it('after it was done, grows due with the time since', () => {
    const laundry = task({ repeat: { mode: 'after', every: 7, unit: 'day', days: [] }, doneDays: ['2026-12-01'] });
    expect(nextAfter(laundry, TODAY)).toBe('2026-12-08');
    expect(dueness(laundry, TODAY)).toBeCloseTo(6 / 7);
    expect(dueness({ ...laundry, doneDays: [] }, TODAY)).toBe(1);
    setLocale('fr');
    expect(lastDoneWords(laundry, TODAY)).toBe('Faite il y a 6 jours');
    expect(repeatWords(laundry.repeat!)).toBe('7\u00a0jours après la dernière fois');
    expect(repeatWords({ mode: 'schedule', every: 1, unit: 'week', days: [4, 1] })).toBe('Chaque semaine, le lundi et jeudi');
    setLocale('en');
  });

  it('done, stays and keeps the day; a calendar one moves on', () => {
    const bins = task({ repeat: { mode: 'schedule', every: 1, unit: 'week', days: [1] }, due: TODAY, planned: TODAY });
    const [change] = complete(bins, [], TODAY, NOW);
    expect(change!.patch).toMatchObject({ doneDays: [TODAY], due: '2026-12-14' });
    expect(change!.patch.done).toBeUndefined();
    const groceries = task({ repeat: { mode: 'free', every: 1, unit: 'day', days: [] } });
    expect(complete(groceries, [], TODAY, NOW)[0]!.patch).toEqual({ doneDays: [TODAY], deferrals: 0, plannedFirst: null });
  });
});

describe('the day', () => {
  it('holds what is planned and what falls on it', () => {
    expect(inDay(task({ planned: TODAY }), TODAY, false)).toBe(true);
    expect(inDay(task({ due: '2026-12-01' }), TODAY, false)).toBe(true);
    expect(inDay(task({ due: '2026-12-01', planned: '2026-12-09' }), TODAY, false)).toBe(false);
    expect(inDay(task({ due: TODAY, repeat: { mode: 'after', every: 3, unit: 'day', days: [] } }), TODAY, false)).toBe(false);
    expect(inDay(task({ planned: TODAY, done: true, doneAt: NOW }), TODAY, true)).toBe(true);
    expect(inDay(task({ planned: TODAY, done: true, doneAt: NOW - 86_400_000 * 3 }), TODAY, false)).toBe(false);
  });

  it('counts a task put off, and settles what was left over', () => {
    const left = task({ planned: '2026-12-05' });
    expect(isLeftover(left, TODAY)).toBe(true);
    expect(putOff(left, TODAY, TODAY).patch).toEqual({ planned: TODAY, deferrals: 1, plannedFirst: '2026-12-05' });
    const late = task({ due: '2026-12-04' });
    expect(putOff(late, '2026-12-08', TODAY).patch).toMatchObject({ due: '2026-12-08', planned: null, deferrals: 1 });
    expect(settleLeftovers([left], TODAY, 'ask')).toEqual([]);
    expect(settleLeftovers([left], TODAY, 'list')[0]!.patch).toEqual({ planned: null, plannedFirst: null, deferrals: 0 });
  });

  it('offers what was left over first, then what comes back due, starred and soon', () => {
    const left = task({ planned: '2026-12-06' });
    const laundry = task({ repeat: { mode: 'after', every: 7, unit: 'day', days: [] }, doneDays: ['2026-11-25'] });
    const fresh = task({ repeat: { mode: 'after', every: 7, unit: 'day', days: [] }, doneDays: ['2026-12-06'] });
    const starred = task({ starred: true, starredAt: 5 });
    const soon = task({ due: '2026-12-09' });
    const groups = suggestions([soon, starred, fresh, laundry, left], TODAY, new Set()).map(each => [each.task.id, each.group]);
    expect(groups).toEqual([
      [left.id, 'leftover'],
      [laundry.id, 'routine'],
      [starred.id, 'starred'],
      [soon.id, 'soon'],
      [fresh.id, 'list'],
    ]);
  });
});

describe('the history', () => {
  it('keeps a day with what became of its plan', () => {
    const done = task({ planned: TODAY, done: true, doneAt: NOW });
    const open = task({ planned: TODAY, title: 'Write the report' });
    const besides = task({ done: true, doneAt: NOW });
    const changes = reviewChanges(TODAY, TODAY, [done, open, besides], undefined, [{ task: open.id, kind: 'moved', to: '2026-12-08' }], { now: NOW, close: true, note: 'Good day', dayOf });
    const day = changes.find(each => each.type === 'taskDay')!;
    expect(day.id).toBe(taskDayId(TODAY));
    expect(day.patch.entries).toEqual([
      { task: done.id, title: done.title, list: DEFAULT_LIST_ID, planned: true, outcome: 'done' },
      { task: open.id, title: 'Write the report', list: DEFAULT_LIST_ID, planned: true, outcome: 'tomorrow', to: '2026-12-08' },
      { task: besides.id, title: besides.title, list: DEFAULT_LIST_ID, planned: false, outcome: 'done' },
    ]);
    expect(day.patch).toMatchObject({ closedAt: NOW, note: 'Good day' });
    expect(changes.find(each => each.id === open.id)!.patch).toMatchObject({ planned: '2026-12-08', deferrals: 1 });
  });

  it('takes a task dated today out of the day at the review, its date with it', () => {
    const dated = task({ due: TODAY, time: '10:00' });
    const bins = task({ due: TODAY, repeat: { mode: 'schedule', every: 1, unit: 'week', days: [1] } });
    const changes = reviewChanges(TODAY, TODAY, [dated, bins], undefined, [{ task: dated.id, kind: 'list' }, { task: bins.id, kind: 'list' }], { now: NOW, close: false, dayOf });
    expect(changes.find(each => each.id === dated.id)!.patch).toMatchObject({ due: null, time: null, planned: null });
    expect(changes.find(each => each.id === bins.id)!.patch).toMatchObject({ due: '2026-12-14' });
  });

  it('reads the days gone by from what was done, newest first', () => {
    const routine = task({ repeat: { mode: 'free', every: 1, unit: 'day', days: [] }, doneDays: ['2026-12-01', '2026-12-05'] });
    const days = historyDays([routine], [], TODAY, dayOf);
    expect(days.map(day => [day.day, day.done])).toEqual([
      ['2026-12-05', 1],
      ['2026-12-01', 1],
    ]);
    expect(dayEntries('2026-12-05', [routine], [], [], dayOf)[0]).toMatchObject({ outcome: 'done', routine: true });
  });
});

describe('a list', () => {
  it('shows its open tasks with their subtasks, and the done ones apart', () => {
    const parent = task({ position: 'a1' });
    const child = task({ parentId: parent.id, position: 'a0' });
    const other = task({ position: 'a2', due: '2026-12-08' });
    const closed = task({ done: true, doneAt: 4 });
    const view = listView(DEFAULT_LIST_ID, [other, child, closed, parent], 'mine');
    expect(view.open.map(row => [row.task.id, row.children.map(each => each.id)])).toEqual([
      [parent.id, [child.id]],
      [other.id, []],
    ]);
    expect(view.done.map(each => each.id)).toEqual([closed.id]);
    expect(listView(DEFAULT_LIST_ID, [parent, other], 'date').open[0]!.task.id).toBe(other.id);
  });

  it('puts the first list first', () => {
    const lists = [
      { id: 'b', title: 'Courses', position: 'a1', sort: 'mine', createdAt: 0, deletedAt: null, editedAt: 0 },
      { id: DEFAULT_LIST_ID, title: '', position: 'zz', sort: 'mine', createdAt: 0, deletedAt: null, editedAt: 0 },
    ] as const;
    expect(listsInOrder(lists).map(list => list.id)).toEqual([DEFAULT_LIST_ID, 'b']);
  });
});

describe('quick add', () => {
  it('reads a day, a time, a rhythm and a star at the end', () => {
    expect(readQuickTask('Appeler le garage demain 9h', NOW)).toEqual({ title: 'Appeler le garage', due: '2026-12-08', time: '09:00', repeat: null, starred: false, list: null });
    expect(readQuickTask('Lait #courses demain', NOW)).toMatchObject({ title: 'Lait', due: '2026-12-08', list: 'courses' });
    expect(readQuickTask('Sortir les poubelles tous les lundis', NOW)).toMatchObject({ title: 'Sortir les poubelles', due: '2026-12-07', repeat: { mode: 'schedule', unit: 'week', days: [1] } });
    expect(readQuickTask('Lessive tous les 7 jours après', NOW)).toMatchObject({ title: 'Lessive', repeat: { mode: 'after', every: 7, unit: 'day' } });
    expect(readQuickTask('Pay rent every month *', NOW)).toMatchObject({ title: 'Pay rent', starred: true, repeat: { mode: 'schedule', unit: 'month' }, due: TODAY });
    expect(readQuickTask('Demain', NOW).title).toBe('Demain');
    // NOW is 10:00: 18h is today, 9h30 tomorrow.
    expect(readQuickTask('Appeler maman à 18h', NOW)).toMatchObject({ title: 'Appeler maman', due: TODAY, time: '18:00' });
    expect(readQuickTask('Courir 9h30', NOW)).toMatchObject({ title: 'Courir', due: '2026-12-08', time: '09:30' });
    expect(readQuickTask('Acheter 2 pains', NOW)).toMatchObject({ title: 'Acheter 2 pains', due: null });
  });
});

describe('what rings', () => {
  it('a task at its time, the plan on its weekdays until planned, the review of a planned day', () => {
    const timed = task({ due: TODAY, time: '18:00', title: 'Call' });
    const planned = task({ planned: TODAY });
    const settings = { ...TASKS_SETTINGS_DEFAULTS, planOn: true, reviewOn: true };
    const notices = planNotices([timed, planned], settings, new Set(), NOW);
    const kinds = notices.filter(notice => notice.day === TODAY).map(notice => notice.key);
    expect(kinds).toEqual([`task-${timed.id}`, `review-${TODAY}`]);
    expect(notices.find(notice => notice.key === 'plan-2026-12-08')).toBeDefined();
    expect(notices.find(notice => notice.key === 'plan-2026-12-12')).toBeUndefined();
  });
});

describe('records', () => {
  it('read back what they wrote, and drop a time without a day', () => {
    const original = task({ due: '2026-12-08', time: '07:30', repeat: { mode: 'schedule', every: 2, unit: 'week', days: [2, 5] }, doneDays: ['2026-12-01'] });
    const { id, editedAt, ...rest } = original;
    void editedAt;
    const record: SyncRecord = { type: 'task', id, fields: taskFields(rest), clocks: {} };
    expect(taskFromRecord(record)).toMatchObject({ due: '2026-12-08', time: '07:30', repeat: { every: 2, days: [2, 5] }, doneDays: ['2026-12-01'] });
    expect(taskFromRecord({ ...record, fields: { ...record.fields, due: null } }).time).toBeNull();
  });
});

describe('edits and the day’s view', () => {
  it('adds on top, a subtask last, and moves a task with its subtasks', async () => {
    const { createTask, moveToList, restoreTask, trashTask, deleteList, editTask } = await import('../edits');
    const top = task({ position: 'a5' });
    const made = createTask({ title: '  Acheter du pain\n', listId: DEFAULT_LIST_ID, planned: TODAY }, [top], NOW, 'new');
    expect(made.change.patch).toMatchObject({ title: 'Acheter du pain', planned: TODAY, plannedFirst: TODAY });
    expect((made.change.patch.position as string) < 'a5').toBe(true);
    const child = task({ parentId: top.id });
    const moved = moveToList(top, 'other', [top, child]);
    expect(moved.map(change => [change.id, change.patch.listId])).toEqual([
      [top.id, 'other'],
      [child.id, 'other'],
    ]);
    const binned = trashTask(top, [top, child], NOW);
    expect(binned).toHaveLength(2);
    const gone = { ...top, listId: 'gone', trashedAt: NOW };
    expect(restoreTask(gone, [gone], [])[0]!.patch).toMatchObject({ trashedAt: null, listId: DEFAULT_LIST_ID });
    expect(deleteList({ id: DEFAULT_LIST_ID, title: '', position: 'a0', sort: 'mine', createdAt: 0, deletedAt: null, editedAt: 0 }, [], NOW)).toEqual([]);
    expect(editTask(top, { title: top.title, repeat: { mode: 'schedule', every: 1, unit: 'day', days: [] } }, NOW, TODAY)!.patch).toMatchObject({ due: TODAY });
  });

  it('lays out today: late first, done apart, leftovers counted, full past the cap', async () => {
    const { todayView } = await import('../today');
    const late = task({ due: '2026-12-01', title: 'Late' });
    const planned = task({ planned: TODAY, position: 'a0' });
    const done = task({ planned: TODAY, done: true, doneAt: NOW });
    const left = task({ planned: '2026-12-05' });
    const view = todayView([planned, late, done, left], [], { dayCap: 2 }, TODAY, dayOf);
    expect(view.open.map(row => row.task.id)).toEqual([late.id, planned.id]);
    expect(view.open[0]).toMatchObject({ late: true, falling: true });
    expect(view.done.map(row => row.task.id)).toEqual([done.id]);
    expect(view.leftovers.map(each => each.id)).toEqual([left.id]);
    expect(view).toMatchObject({ planned: true, closed: false, total: 3, full: true });
  });
});

describe('Google Tasks’ export', () => {
  it('reads Takeout’s Tasks.json and plans each list into the one of the same name, subtasks under their parent', async () => {
    const { readGoogleTasks, planGoogleImport } = await import('../importing');
    const read = readGoogleTasks({
      kind: 'tasks#taskLists',
      items: [
        {
          kind: 'tasks#taskList',
          id: 'g1',
          title: 'My Tasks',
          items: [
            { kind: 'tasks#task', id: 'a', title: 'Pay the rent', status: 'needsAction', due: '2026-12-01T00:00:00.000Z', position: '00000000000000000001' },
            { kind: 'tasks#task', id: 'b', title: 'Old thing', status: 'completed', completed: '2026-11-01T10:00:00.000Z', position: '00000000000000000002' },
            { kind: 'tasks#task', id: 'c', title: 'Sub', status: 'needsAction', parent: 'a', position: '00000000000000000000' },
            { kind: 'tasks#task', id: 'd', title: 'Gone', deleted: true },
          ],
        },
        { kind: 'tasks#taskList', id: 'g2', title: 'Groceries', items: [{ kind: 'tasks#task', id: 'e', title: 'Milk', status: 'needsAction', position: '0' }] },
      ],
    })!;
    expect(read.map(list => list.tasks.length)).toEqual([3, 1]);
    let n = 0;
    const plan = planGoogleImport(read, [], [task({ title: 'Pay the rent', due: '2026-12-01' })], { done: false }, NOW, () => `id${(n += 1)}`);
    expect(plan.counts).toEqual({ tasks: 1, lists: 1, same: 1, doneLeft: 1 });
    const fate = Object.fromEntries(plan.entries.map(entry => [entry.title, entry.fate]));
    expect(fate).toEqual({ 'Pay the rent': 'same', 'Old thing': 'skip', Sub: 'skip', Milk: 'new' });
    const all = planGoogleImport(read, [], [], { done: true }, NOW, () => `id${(n += 1)}`);
    const sub = all.changes.find(change => change.patch.title === 'Sub')!;
    const parent = all.changes.find(change => change.patch.title === 'Pay the rent')!;
    expect(sub.patch.parentId).toBe(parent.id);
    expect(all.changes.find(change => change.patch.title === 'Old thing')!.patch).toMatchObject({ done: true, doneAt: Date.parse('2026-11-01T10:00:00.000Z') });
    expect(parent.patch.listId).toBe(DEFAULT_LIST_ID);
  });
});

describe('a list typed after « # »', () => {
  it('is found by its name, then by its start, accents aside', async () => {
    const { findList } = await import('../lists');
    const lists = [
      { id: 'a', title: 'Courses du marché', position: 'a1', sort: 'mine', createdAt: 0, deletedAt: null, editedAt: 0 },
      { id: 'b', title: 'Été', position: 'a2', sort: 'mine', createdAt: 0, deletedAt: null, editedAt: 0 },
    ] as const;
    expect(findList(lists, 'courses')?.id).toBe('a');
    expect(findList(lists, 'ete')?.id).toBe('b');
    expect(findList(lists, 'my')?.id).toBe('my-tasks');
    expect(findList(lists, 'nothing')).toBeNull();
  });
});
