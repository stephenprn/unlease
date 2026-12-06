/**
 * Tasks' main screens, rendered whole on a fresh database and read in French: the day with what was
 * left over and a task put off too often, the planner, the review, a list, the task's form filled by
 * a share, and the history.
 */
import { Linking } from 'react-native';
import { act } from 'react-test-renderer';

import { taskDayId } from '@unlease/tasks/models/day';
import { DEFAULT_LIST_ID } from '@unlease/tasks/models/task';
import { addList, addTask, reviewDay, setSettings } from '@app/store/actions';
import { useLibraryStore, writeLocal } from '@app/store/libraryStore';

import { __reset as resetNotifee } from '../../../../__mocks__/@notifee/react-native';
import { boot, fakeFetch, go, inputs, press, pressables, pressableWithText, textOf, unmountAll } from './harness';

jest.useFakeTimers();

/** Monday 7 December 2026, 10:00 on this phone. */
const NOW = new Date(2026, 11, 7, 10, 0, 0).getTime();
const TODAY = '2026-12-07';

const tasks = () => Object.values(useLibraryStore.getState().tasks);
const byTitle = (title: string) => tasks().find(task => task.title === title)!;

describe('Tasks, its screens', () => {
  beforeEach(() => {
    resetNotifee();
    jest.setSystemTime(NOW);
    global.fetch = jest.fn(fakeFetch) as unknown as typeof fetch;
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  });

  afterAll(unmountAll);

  it('shows the day: its progress, what is left from before, a task put off too often and its way out', async () => {
    const tree = await boot({
      onboarded: true,
      prepare: () => {
        addTask({ title: 'Rapport', listId: DEFAULT_LIST_ID, planned: '2026-12-05' }, NOW - 2 * 86_400_000);
        const stale = addTask({ title: 'Ranger le garage', listId: DEFAULT_LIST_ID, planned: TODAY }, NOW);
        writeLocal([{ type: 'task', id: stale, patch: { deferrals: 3, plannedFirst: '2026-12-01' } }], NOW);
        addTask({ title: 'Pain', listId: DEFAULT_LIST_ID, planned: TODAY }, NOW);
      },
    });
    const text = textOf(tree);
    expect(text).toContain('Lundi 7 décembre');
    expect(text).toContain('0 sur 2 faites');
    expect(text).toContain('D’avant, 1 attendent une décision');
    expect(text).toContain('Reportée 3 fois : la découper, lui donner une date, ou la laisser ?');
    // Something is planned: no invitation to plan.
    expect(text).not.toContain('Planifiez votre journée');
    await press(pressableWithText(tree, 'Laisser'));
    expect(byTitle('Ranger le garage').trashedAt).not.toBeNull();
    expect(textOf(tree)).toContain('Tâche mise à la corbeille');
  });

  it('invites to plan an empty day, and the planner puts what was left over back into it', async () => {
    const tree = await boot({
      onboarded: true,
      prepare: () => {
        addTask({ title: 'Rapport', listId: DEFAULT_LIST_ID, planned: '2026-12-04' }, NOW - 3 * 86_400_000);
        addTask({ title: 'Lessive', listId: DEFAULT_LIST_ID, repeat: { mode: 'after', every: 7, unit: 'day', days: [] } }, NOW);
      },
    });
    expect(textOf(tree)).toContain('Planifiez votre journée');
    await press(pressableWithText(tree, 'Planifier'));
    const text = textOf(tree);
    expect(text).toContain('Planifier ma journée');
    expect(text).toContain('Restées d’avant');
    expect(text).toContain('À refaire');
    await press(pressableWithText(tree, 'Rapport'));
    expect(byTitle('Rapport').planned).toBe(TODAY);
    await press(pressableWithText(tree, 'C’est parti'));
  });

  it('looks back on the day: a task put off to tomorrow, the day closed with its word', async () => {
    const tree = await boot({
      onboarded: true,
      prepare: () => {
        addTask({ title: 'Appeler la banque', listId: DEFAULT_LIST_ID, planned: TODAY }, NOW);
      },
    });
    await go('Review');
    expect(textOf(tree)).toContain('0 sur 1 faites');
    await press(pressableWithText(tree, 'Demain'));
    await act(async () => {
      tree.root.findAll(node => typeof node.props.onChangeText === 'function' && String(node.props.accessibilityLabel ?? '').startsWith('Un mot sur la journée'))[0]!.props.onChangeText('Journée calme');
    });
    await press(pressableWithText(tree, 'Clore la journée'));
    expect(byTitle('Appeler la banque')).toMatchObject({ planned: '2026-12-08', deferrals: 1 });
    expect(useLibraryStore.getState().days[taskDayId(TODAY)]).toMatchObject({ note: 'Journée calme' });
  });

  it('shows a list with its tasks, and adds one on top from what is typed', async () => {
    let list = '';
    const tree = await boot({
      onboarded: true,
      prepare: () => {
        list = addList('Courses', NOW);
        addTask({ title: 'Café', listId: list }, NOW);
      },
    });
    await go('Home', { place: `list:${list}` });
    expect(textOf(tree)).toContain('Courses');
    expect(textOf(tree)).toContain('Café');
    await act(async () => {
      inputs(tree, 'Ajouter une tâche')[0]!.props.onChangeText('Pommes demain');
    });
    await press(pressables(tree, 'Ajouter')[0]!);
    expect(byTitle('Pommes')).toMatchObject({ listId: list, due: '2026-12-08' });
  });

  it('opens the form filled by a share, and keeps nothing before « Enregistrer »', async () => {
    const tree = await boot({ onboarded: true });
    await go('Task', { title: 'Lire l’article', notes: 'https://example.org/article' });
    expect(tasks()).toHaveLength(0);
    expect(textOf(tree)).toContain('Nouvelle tâche');
    await press(pressableWithText(tree, 'Enregistrer'));
    expect(byTitle('Lire l’article')).toMatchObject({ notes: 'https://example.org/article', listId: DEFAULT_LIST_ID });
  });

  it('keeps the days in the history, a day opened with what became of each task', async () => {
    const tree = await boot({
      onboarded: true,
      prepare: () => {
        setSettings({ leftover: 'ask' }, NOW - 86_400_000);
        addTask({ title: 'Courir', listId: DEFAULT_LIST_ID, planned: '2026-12-06' }, NOW - 86_400_000);
        reviewDay('2026-12-06', [{ task: byTitle('Courir').id, kind: 'list' }], { close: true, note: 'Pluie' }, NOW - 3_600_000 * 12);
      },
    });
    await go('History');
    expect(textOf(tree)).toContain('Pluie');
    await go('HistoryDay', { day: '2026-12-06' });
    const text = textOf(tree);
    expect(text).toContain('Le plan');
    expect(text).toContain('Courir');
    expect(text).toContain('Dans sa liste');
  });
});
