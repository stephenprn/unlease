/**
 * A list someone shares with this person, on Tasks' screens, read in French. To view: its tasks are
 * read wherever they show (the day, the list, the form), never ticked, starred, put off, planned,
 * decided at the review nor binned, and who shares it is said once; a member's list is left, never
 * deleted. To edit: its tasks are ticked as one's own.
 */
import { Linking, TextInput } from 'react-native';
import { act, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import type { ShareInfo } from '@unlease/core/sync/sharing';
import { DEFAULT_LIST_ID } from '@unlease/tasks/models/task';
import { setShares } from '@shared/app/store/sharesStore';
import { addList, addTask } from '@app/store/actions';
import { useLibraryStore, writeLocal } from '@app/store/libraryStore';

import { __reset as resetNotifee } from '../../../../__mocks__/@notifee/react-native';
import { boot, fakeFetch, go, inputs, press, pressables, pressableWithText, settle, textOf, unmountAll } from './harness';

jest.useFakeTimers();

/** Monday 7 December 2026, 10:00 on this phone. */
const NOW = new Date(2026, 11, 7, 10, 0, 0).getTime();
const TODAY = '2026-12-07';
const LEA = { id: 'u-lea', name: 'Léa', color: 'peach' };
const SENTENCE = 'Léa vous partage cette liste : vous pouvez la voir.';

let list = '';
const byTitle = (title: string) => Object.values(useLibraryStore.getState().tasks).find(task => task.title === title)!;

/** Léa's list « Maison » as her share sends it: a task for today put off often, one in the list, a subtask; and a task of one's own. */
function prepare(): void {
  list = addList('Maison', NOW);
  const stale = addTask({ title: 'Arroser', listId: list, planned: TODAY }, NOW);
  writeLocal([{ type: 'task', id: stale, patch: { deferrals: 3, plannedFirst: '2026-12-01' } }], NOW);
  const parent = addTask({ title: 'Tondre', listId: list }, NOW);
  addTask({ title: 'Sortir la tondeuse', listId: list, parentId: parent }, NOW);
  addTask({ title: 'Rapport', listId: DEFAULT_LIST_ID, planned: TODAY }, NOW);
}

async function shareAs(role: ShareInfo['role']): Promise<void> {
  await act(async () => setShares([{ id: 's1', root: { type: 'taskList', id: list }, owner: LEA, members: [], role }]));
  await settle();
}

const checkbox = (tree: ReactTestRenderer, label: string): ReactTestInstance => {
  const found = tree.root.findAll(node => node.props.accessibilityRole === 'checkbox' && node.props.accessibilityLabel === label && typeof node.props.onPress === 'function', { deep: false });
  if (found.length === 0) throw new Error(`no checkbox « ${label} »`);
  return found[0]!;
};

describe('a list someone shares, on Tasks’ screens', () => {
  beforeEach(() => {
    resetNotifee();
    jest.setSystemTime(NOW);
    global.fetch = jest.fn(fakeFetch) as unknown as typeof fetch;
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  });

  afterAll(unmountAll);

  it('reads a viewer’s task in the day: its box does nothing, no star, no way to put it off', async () => {
    const tree = await boot({ onboarded: true, prepare });
    // Before it is known to be shared to view, it is a task like another.
    expect(textOf(tree)).toContain('La laisser');
    await shareAs('viewer');
    const box = checkbox(tree, 'Marquer comme faite : Arroser');
    expect(box.props.disabled).toBe(true);
    expect(box.props.accessibilityState).toMatchObject({ checked: false, disabled: true });
    // One's own task beside it keeps its box and its star; Léa's face is on her list in the drawer.
    expect(checkbox(tree, 'Marquer comme faite : Rapport').props.disabled).toBe(false);
    expect(pressables(tree, 'Suivre')).toHaveLength(1);
    expect(tree.root.findAll(node => node.props.accessibilityLabel === 'Partagé par Léa').length).toBeGreaterThan(0);
    // Put off three times, yet nothing is offered under it: it is Léa's to split, date or let go.
    const text = textOf(tree);
    expect(text).toMatch(/Reportée\s3\sfois/);
    expect(text).not.toContain('La laisser');
    expect(text).not.toContain('Lui donner une date');
    expect(byTitle('Arroser')).toMatchObject({ done: false, starred: false, trashedAt: null });
  });

  it('reads the list: no field to add, subtasks’ boxes still, « Quitter la liste » in its menu', async () => {
    const tree = await boot({ onboarded: true, prepare });
    await shareAs('viewer');
    await go('Home', { place: `list:${list}` });
    expect(textOf(tree)).toContain(SENTENCE);
    expect(inputs(tree, 'Ajouter une tâche')).toHaveLength(0);
    expect(checkbox(tree, 'Marquer comme faite : Tondre').props.disabled).toBe(true);
    expect(checkbox(tree, 'Sortir la tondeuse').props.disabled).toBe(true);
    expect(pressables(tree, 'Suivre')).toHaveLength(0);
    await press(pressables(tree, 'Actions de la liste')[0]!);
    const menu = textOf(tree);
    expect(menu).toContain('Quitter la liste');
    expect(menu).toContain('Trier par');
    expect(menu).not.toContain('Supprimer la liste');
    expect(menu).not.toContain('Renommer');
    expect(menu).not.toContain('Supprimer les tâches terminées');
  });

  it('opens a viewer’s task to read: who shares it, fields that take nothing, no save and no bin', async () => {
    const tree = await boot({ onboarded: true, prepare });
    await shareAs('viewer');
    await go('Task', { id: byTitle('Tondre').id });
    const text = textOf(tree);
    expect(text).toContain(SENTENCE);
    expect(text).toContain('Fermer');
    expect(text).not.toContain('Enregistrer');
    expect(text).not.toContain('Mettre à la corbeille');
    expect(tree.root.findAll(node => node.type === TextInput && node.props.value === 'Tondre')[0]?.props.editable).toBe(false);
    expect(checkbox(tree, 'Sortir la tondeuse').props.disabled).toBe(true);
    expect(inputs(tree, 'Ajouter une sous-tâche')).toHaveLength(0);
    // One's own task still has its whole form.
    await press(pressableWithText(tree, 'Fermer'));
    await settle();
    await go('Task', { id: byTitle('Rapport').id });
    expect(textOf(tree)).toContain('Enregistrer');
    expect(textOf(tree)).toContain('Mettre à la corbeille');
    expect(textOf(tree)).not.toContain(SENTENCE);
  });

  it('offers none of a viewer’s tasks to the planner, and leaves them out of the review', async () => {
    const tree = await boot({
      onboarded: true,
      prepare: () => {
        prepare();
        addTask({ title: 'Lessive', listId: DEFAULT_LIST_ID }, NOW);
      },
    });
    await shareAs('viewer');
    await go('Plan');
    const plan = textOf(tree);
    expect(plan).toContain('Lessive');
    expect(plan).not.toContain('Tondre');
    await press(pressableWithText(tree, 'C’est parti'));
    await settle();
    await go('Review');
    // Of the two tasks in the day, one is this person's to decide.
    // The review lies over the home: read from its own title on.
    const whole = textOf(tree);
    const review = whole.slice(whole.lastIndexOf('Faire le point'));
    expect(review).toContain('0 sur 1 faites');
    expect(review).toContain('Rapport');
    expect(review).not.toContain('Arroser');
  });

  it('lets an editor tick, with the list still left rather than deleted', async () => {
    const tree = await boot({ onboarded: true, prepare });
    await shareAs('editor');
    const box = checkbox(tree, 'Marquer comme faite : Arroser');
    expect(box.props.disabled).toBe(false);
    await press(box);
    expect(byTitle('Arroser').done).toBe(true);
    expect(textOf(tree)).toContain('Faite');
    await go('Home', { place: `list:${list}` });
    expect(textOf(tree)).not.toContain(SENTENCE);
    expect(inputs(tree, 'Ajouter une tâche')).toHaveLength(1);
    await press(pressables(tree, 'Actions de la liste')[0]!);
    const menu = textOf(tree);
    expect(menu).toContain('Quitter la liste');
    expect(menu).toContain('Renommer');
    expect(menu).not.toContain('Supprimer la liste');
  });
});
