/**
 * Tasks on the phone (Notifee mocked): a task's time armed with its buttons, answered with « Fait »
 * and « Demain »; the morning's prompt until the day is planned; the day settled when a later one is
 * looked at; a tick from a widget written; what the widgets are handed.
 */
import { closeDatabase, openDatabase } from '@shared/data/db/database';
import { resetReminders } from '@shared/platform/reminders';
import { bootstrap, resetBootstrap } from '@app/bootstrap';
import { answerNotice, reconcileNotices } from '@app/notices';
import { addTask, planTask, quickAdd, setSettings, settleDays, toggleDone } from '@app/store/actions';
import { resetLibrary, useLibraryStore } from '@app/store/libraryStore';
import { setPrefs } from '@app/store/prefs';
import { listPayload, todayPayload, STARRED_TARGET } from '@app/widgetPayloads';
import { DEFAULT_LIST_ID } from '@unlease/tasks/models/task';
import { taskDayId } from '@unlease/tasks/models/day';

import { state as notifee, __reset as resetNotifee } from '../../../__mocks__/@notifee/react-native';
import { __reset as resetNative } from '../../../../shared/__mocks__/NativeReminders';

/** Monday 7 December 2026, 10:00 on this machine's clock. */
const NOW = new Date(2026, 11, 7, 10, 0).getTime();
const HOUR = 3_600_000;

beforeEach(() => {
  resetNotifee();
  resetNative();
  resetReminders();
  closeDatabase();
  resetLibrary();
  resetBootstrap();
  openDatabase({ name: 'app.sqlite' });
  bootstrap();
  setPrefs({ ringsHere: true });
});

describe('Tasks on the phone', () => {
  it('seeds the first list', () => {
    expect(useLibraryStore.getState().lists[DEFAULT_LIST_ID]).toBeDefined();
  });

  it('rings a task at its time, and « Demain » moves it, counted', async () => {
    const id = quickAdd('Appeler le garage aujourd’hui 18h', DEFAULT_LIST_ID, false, NOW)!;
    await reconcileNotices(NOW);
    const armed = notifee.armed.get(`task-${id}`)!;
    expect(armed.title).toBe('Appeler le garage');
    expect(armed.timestamp).toBe(new Date(2026, 11, 7, 18, 0).getTime());
    await answerNotice({ kind: 'tomorrow', taskId: id, id: `task-${id}` }, NOW);
    const task = useLibraryStore.getState().tasks[id]!;
    expect(task.due).toBe('2026-12-08');
    expect(task.deferrals).toBe(1);
  });

  it('prompts to plan the day until it is planned', async () => {
    setSettings({ planOn: true, planAt: '11:00' }, NOW);
    await reconcileNotices(NOW);
    expect(notifee.armed.has('plan-2026-12-07')).toBe(true);
    const id = addTask({ title: 'Lessive', listId: DEFAULT_LIST_ID }, NOW);
    planTask(id, '2026-12-07', NOW);
    await reconcileNotices(NOW + 1000);
    expect(notifee.armed.has('plan-2026-12-07')).toBe(false);
  });

  it('keeps a day gone by and carries what was left when the settings say so', () => {
    setSettings({ leftover: 'carry' }, NOW - 24 * HOUR);
    const id = addTask({ title: 'Rapport', listId: DEFAULT_LIST_ID, planned: '2026-12-06' }, NOW - 24 * HOUR);
    settleDays(NOW);
    const state = useLibraryStore.getState();
    expect(state.tasks[id]).toMatchObject({ planned: '2026-12-07', deferrals: 1 });
    expect(state.days[taskDayId('2026-12-06')]?.entries[0]).toMatchObject({ task: id, outcome: 'open' });
  });

  it('hands the widgets the day and a list', () => {
    const planned = addTask({ title: 'Courses', listId: DEFAULT_LIST_ID, planned: '2026-12-07', starred: true }, NOW);
    const done = addTask({ title: 'Pain', listId: DEFAULT_LIST_ID, planned: '2026-12-07' }, NOW);
    toggleDone(done, NOW);
    const today = todayPayload(useLibraryStore.getState(), NOW);
    expect(today.rows.map(row => [row.id, row.checked])).toEqual([
      [planned, false],
      [done, true],
    ]);
    expect(today.progress).toBe('1 sur 2 faites');
    expect(listPayload(useLibraryStore.getState(), STARRED_TARGET, NOW).rows.map(row => row.id)).toEqual([planned]);
    expect(listPayload(useLibraryStore.getState(), 'gone', NOW).gone).toBe(true);
  });
});
