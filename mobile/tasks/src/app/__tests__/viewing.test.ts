/**
 * A list someone shares with this person to view, where no screen stands between a gesture and the
 * library: a tick on a home-screen widget is not written and the widget is handed the truth again,
 * a notification rings without « Fait » nor « Demain » and answers nothing, and the day settled leaves
 * what is left over in that list to its owner, without a word. An editor still ticks. A member's
 * list is never deleted from here: the library asks whether to leave it, and writes nothing.
 */
import type { ShareInfo } from '@unlease/core/sync/sharing';
import { closeDatabase, openDatabase } from '@shared/data/db/database';
import { onLeaveAsked, onRefusedWrite } from '@shared/app/store/library';
import { setShares } from '@shared/app/store/sharesStore';
import { resetReminders } from '@shared/platform/reminders';
import { bootstrap, resetBootstrap } from '@app/bootstrap';
import { answerNotice, reconcileNotices } from '@app/notices';
import { addList, addTask, removeList, setSettings, settleDays } from '@app/store/actions';
import { resetLibrary, useLibraryStore } from '@app/store/libraryStore';
import { setPrefs } from '@app/store/prefs';
import { listPayload, todayPayload, type WidgetPayload } from '@app/widgetPayloads';
import { applyWidgetTicks, publishWidgets } from '@app/widgets';
import { DEFAULT_LIST_ID } from '@unlease/tasks/models/task';

import { state as notifee, __reset as resetNotifee } from '../../../__mocks__/@notifee/react-native';
import { __reset as resetNative } from '../../../../shared/__mocks__/NativeReminders';

interface FakeWidgets {
  ticks: { id: string; checked: boolean }[];
  placed: { id: number; kind: 'today' | 'list'; target: string }[];
  published: [number, WidgetPayload][];
}

/** The native widgets: what is placed, what was ticked on the home screen, and each picture handed over. */
jest.mock('@platform/widgets', () => {
  const fake: FakeWidgets = { ticks: [], placed: [], published: [] };
  return {
    __fake: fake,
    widgetsAvailable: () => true,
    placedWidgets: async () => fake.placed,
    publishWidget: (id: number, payload: string) => fake.published.push([id, JSON.parse(payload) as WidgetPayload]),
    shareWithWidgets: () => undefined,
    setWidgetTarget: () => undefined,
    takeWidgetTicks: async () => fake.ticks.splice(0),
    clearQuickScrim: () => undefined,
    closeQuick: () => undefined,
  };
});
const widgets = (jest.requireMock('@platform/widgets') as { __fake: FakeWidgets }).__fake;

/** Monday 7 December 2026, 10:00 on this machine's clock. */
const NOW = new Date(2026, 11, 7, 10, 0).getTime();
const TODAY = '2026-12-07';
const HOUR = 3_600_000;
const lea = { id: 'u-lea', name: 'Léa', color: 'violet' };

let list = '';
/** Léa's list « Maison » and a task of it planned for today, held here as her share sends them. */
let hers = '';

const shareAs = (role: ShareInfo['role']): void => setShares([{ id: 's1', root: { type: 'taskList', id: list }, owner: lea, members: [], role }]);
const task = (id: string) => useLibraryStore.getState().tasks[id]!;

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
  widgets.ticks = [];
  widgets.placed = [];
  widgets.published = [];
  list = addList('Maison', NOW);
  hers = addTask({ title: 'Arroser', listId: list, planned: TODAY }, NOW);
});

describe('a list shared to view, on the home screen', () => {
  it('writes nothing of a widget’s tick, and hands the widget the truth again', async () => {
    shareAs('viewer');
    widgets.placed = [{ id: 7, kind: 'list', target: list }];
    await publishWidgets();
    expect(widgets.published).toHaveLength(1);
    expect(widgets.published[0]![1].rows).toEqual([expect.objectContaining({ id: hers, checked: false, readOnly: true })]);
    const told: string[] = [];
    const stop = onRefusedWrite(share => told.push(share.owner.name));
    // The widget ticked its box by itself; JavaScript takes the tick.
    widgets.ticks = [{ id: hers, checked: true }];
    expect(await applyWidgetTicks(NOW)).toBe(1);
    await publishWidgets();
    stop();
    expect(task(hers)).toMatchObject({ done: false, doneAt: null, doneDays: [] });
    // Never tried, so nothing to refuse nor to say where no screen shows.
    expect(told).toEqual([]);
    // The same picture, sent again all the same: the box the home screen ticked goes back.
    expect(widgets.published).toHaveLength(2);
    expect(widgets.published[1]).toEqual(widgets.published[0]);
    expect(todayPayload(useLibraryStore.getState(), NOW).rows).toEqual([expect.objectContaining({ id: hers, checked: false, readOnly: true })]);
    expect(todayPayload(useLibraryStore.getState(), NOW).progress).toBe('0 sur 1 faites');
  });

  it('writes an editor’s tick, and one’s own, as ever', async () => {
    shareAs('editor');
    const mine = addTask({ title: 'Pain', listId: DEFAULT_LIST_ID, planned: TODAY }, NOW);
    widgets.placed = [{ id: 7, kind: 'list', target: list }];
    await publishWidgets();
    widgets.ticks = [
      { id: hers, checked: true },
      { id: mine, checked: true },
    ];
    await applyWidgetTicks(NOW);
    expect(task(hers).done).toBe(true);
    expect(task(mine).done).toBe(true);
    expect(todayPayload(useLibraryStore.getState(), NOW).rows.map(row => [row.id, row.checked, row.readOnly])).toEqual(expect.arrayContaining([[hers, true, undefined], [mine, true, undefined]]));
    // Done, it leaves the list's open tasks: the widget is handed its list without it.
    expect(listPayload(useLibraryStore.getState(), list, NOW).rows).toEqual([]);
  });
});

describe('a list shared to view, with the app closed', () => {
  it('rings its task without « Fait » nor « Demain », and answers nothing', async () => {
    const timed = addTask({ title: 'Sortir les poubelles', listId: list, due: TODAY, time: '18:00' }, NOW);
    const mine = addTask({ title: 'Appeler le garage', listId: DEFAULT_LIST_ID, due: TODAY, time: '17:00' }, NOW);
    shareAs('viewer');
    await reconcileNotices(NOW);
    expect(notifee.armed.get(`task-${timed}`)).toMatchObject({ title: 'Sortir les poubelles', actions: [] });
    expect(notifee.armed.get(`task-${mine}`)?.actions).toEqual(['Faite', 'Demain']);
    // One armed with its buttons before the list became one to view.
    const told: string[] = [];
    const stop = onRefusedWrite(share => told.push(share.owner.name));
    await answerNotice({ kind: 'done', taskId: timed, id: `task-${timed}` }, NOW);
    await answerNotice({ kind: 'tomorrow', taskId: timed, id: `task-${timed}` }, NOW);
    stop();
    expect(task(timed)).toMatchObject({ done: false, due: TODAY, deferrals: 0 });
    expect(told).toEqual([]);
  });

  it('leaves what is left over in it to its owner when the day is settled, and carries one’s own', () => {
    setSettings({ leftover: 'carry' }, NOW - 24 * HOUR);
    const left = addTask({ title: 'Tondre', listId: list, planned: '2026-12-06' }, NOW - 24 * HOUR);
    const mine = addTask({ title: 'Rapport', listId: DEFAULT_LIST_ID, planned: '2026-12-06' }, NOW - 24 * HOUR);
    shareAs('viewer');
    const told: string[] = [];
    const stop = onRefusedWrite(share => told.push(share.owner.name));
    settleDays(NOW);
    stop();
    expect(task(left)).toMatchObject({ planned: '2026-12-06', deferrals: 0 });
    expect(task(mine)).toMatchObject({ planned: TODAY, deferrals: 1 });
    expect(told).toEqual([]);
  });
});

describe('a list someone shares, deleted by a member', () => {
  it('asks whether to leave it, and neither the list nor its tasks go', () => {
    for (const role of ['editor', 'viewer'] as const) {
      shareAs(role);
      const asked: string[][] = [];
      const stop = onLeaveAsked(shares => asked.push(shares.map(share => share.id)));
      removeList(list, NOW);
      stop();
      expect(asked).toEqual([['s1']]);
      expect(useLibraryStore.getState().lists[list]?.deletedAt).toBeNull();
      expect(task(hers)).toMatchObject({ trashedAt: null, deletedAt: null, listId: list });
    }
  });
});
