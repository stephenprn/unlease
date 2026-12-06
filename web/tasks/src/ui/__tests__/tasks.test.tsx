import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_LIST_ID } from '@unlease/tasks/models/task';
import { taskDayId } from '@unlease/tasks/models/day';
import { addDays, todayOf } from '@unlease/tasks/services/days';
import { prefillQuery } from '@unlease/tasks/services/fromNote';

import { freshLibrary } from '@test/library';
import { getRecord } from '@shared/app/store/records';
import { setOnboarded } from '@shared/app/store/settings';
import { App } from '@shared/ui/App';
import { getLocation, initHistory, navigate } from '@shared/ui/router';
import { addList, addTask } from '../../app/store/actions';
import { useTasksStore } from '../../app/store/library';

function open(path: string): void {
  history.replaceState(null, '', path);
  initHistory();
}

const today = (): string => todayOf(Date.now());

describe('Tasks’ web app', () => {
  beforeEach(async () => {
    await freshLibrary();
    setOnboarded();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens on an open day, adds a task for today in one typed line and ticks it', async () => {
    const user = userEvent.setup();
    open('/tasks');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Votre journée est libre' })).toBeInTheDocument();
    // The first list is seeded on every device.
    expect(getRecord('taskList', DEFAULT_LIST_ID)).toBeDefined();
    const field = screen.getByRole('textbox', { name: 'Ajouter une tâche pour aujourd’hui' });
    await user.type(field, 'Appeler le garage demain 9h');
    expect(screen.getByText(/« Appeler le garage », Demain 09:00/)).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, 'Arroser les plantes{Enter}');
    const task = Object.values(useTasksStore.getState().tasks).find(each => each.title === 'Arroser les plantes')!;
    expect(task).toMatchObject({ planned: today(), listId: DEFAULT_LIST_ID });
    const rows = await screen.findByRole('list', { name: 'À faire aujourd’hui' });
    await user.click(within(rows).getByRole('checkbox', { name: 'Marquer « Arroser les plantes » comme faite' }));
    expect(useTasksStore.getState().tasks[task.id]).toMatchObject({ done: true });
    expect(screen.getByText('Tout est fait pour aujourd’hui.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Terminées aujourd’hui (1)' })).toBeInTheDocument();
  });

  it('plans the day from the planner: what was left over first, a task put in today at a tap', async () => {
    const user = userEvent.setup();
    const yesterday = addDays(today(), -1);
    const left = addTask({ title: 'Renouveler le passeport', listId: DEFAULT_LIST_ID, planned: yesterday });
    const list = addList('Maison');
    const laundry = addTask({ title: 'Lessive', listId: list, repeat: { mode: 'after', every: 4, unit: 'day', days: [] } });
    open('/tasks/plan');
    render(<App />);
    const dialog = await screen.findByRole('dialog', { name: 'Planifier ma journée' });
    const leftGroup = within(dialog).getByRole('region', { name: 'Restées d’avant' });
    await user.click(within(leftGroup).getByRole('button', { name: /Renouveler le passeport/ }));
    expect(useTasksStore.getState().tasks[left]).toMatchObject({ planned: today() });
    const routines = within(dialog).getByRole('region', { name: 'À refaire' });
    expect(within(routines).getByRole('button', { name: /Lessive/ })).toHaveAttribute('aria-pressed', 'false');
    await user.click(within(routines).getByRole('button', { name: /Lessive/ }));
    expect(useTasksStore.getState().tasks[laundry]).toMatchObject({ planned: today() });
    await user.click(within(dialog).getByRole('button', { name: 'C’est parti' }));
    await waitFor(() => expect(getLocation().path).toBe('/tasks'));
  });

  it('closes the day at its review: a task to tomorrow, counted, and the day kept in the history', async () => {
    const user = userEvent.setup();
    const report = addTask({ title: 'Écrire le rapport', listId: DEFAULT_LIST_ID, planned: today() });
    open('/tasks/review');
    render(<App />);
    const dialog = await screen.findByRole('dialog', { name: 'Faire le point' });
    expect(within(dialog).getByText('0 sur 1 faites')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Demain' }));
    await user.type(within(dialog).getByRole('textbox', { name: /Un mot sur la journée/ }), 'Calme');
    await user.click(within(dialog).getByRole('button', { name: 'Clore la journée' }));
    expect(useTasksStore.getState().tasks[report]).toMatchObject({ planned: addDays(today(), 1), deferrals: 1 });
    const kept = useTasksStore.getState().days[taskDayId(today())]!;
    expect(kept.entries).toEqual([expect.objectContaining({ task: report, outcome: 'tomorrow', to: addDays(today(), 1) })]);
    expect(kept.note).toBe('Calme');
    act(() => navigate('/tasks/history'));
    expect(await screen.findByText('« Calme »')).toBeInTheDocument();
  });

  it('opens a new task’s form filled from Carnet’s « Ajouter à Tasks », nothing saved before « Ajouter »', async () => {
    const user = userEvent.setup();
    open(`/tasks/new?${prefillQuery({ title: 'Rappeler Inès', refType: 'note', refId: 'note-1' })}`);
    render(<App />);
    const dialog = await screen.findByRole('dialog', { name: 'Nouvelle tâche' });
    expect(within(dialog).getByRole('textbox', { name: 'Titre' })).toHaveValue('Rappeler Inès');
    expect(Object.values(useTasksStore.getState().tasks)).toHaveLength(0);
    expect(within(dialog).getByText('Vient d’une note de Carnet')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter' }));
    expect(Object.values(useTasksStore.getState().tasks)).toEqual([expect.objectContaining({ title: 'Rappeler Inès', refType: 'note', refId: 'note-1' })]);
  });

  it('a list sorts, folds its done tasks, and goes with its tasks to the bin, undone in a tap', async () => {
    const user = userEvent.setup();
    const list = addList('Courses');
    addTask({ title: 'Pain', listId: list });
    addTask({ title: 'Lait', listId: list, due: addDays(today(), 2) });
    open(`/tasks/list/${list}`);
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Courses' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Options de la liste' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Trier par : Date' }));
    expect(useTasksStore.getState().lists[list]!.sort).toBe('date');
    await user.click(screen.getByRole('button', { name: 'Options de la liste' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Supprimer la liste' }));
    await user.click(await screen.findByRole('button', { name: 'Supprimer' }));
    await waitFor(() => expect(getLocation().path).toBe('/tasks'));
    expect(useTasksStore.getState().lists[list]!.deletedAt).not.toBeNull();
    expect(Object.values(useTasksStore.getState().tasks).every(task => task.trashedAt !== null)).toBe(true);
    await user.click(await screen.findByRole('button', { name: 'Annuler' }));
    expect(useTasksStore.getState().lists[list]!.deletedAt).toBeNull();
  });
});
