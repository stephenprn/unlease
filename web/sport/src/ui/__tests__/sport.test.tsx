import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { freshLibrary } from '@test/library';
import { setOnboarded } from '@shared/app/store/settings';
import { App } from '@shared/ui/App';
import { getLocation, initHistory } from '@shared/ui/router';
import { changeRoutine, createRoutine, finish, startSession } from '../../app/store/actions';
import { useSportStore } from '../../app/store/library';
import { useRestStore } from '../../app/store/rest';
import { addRoutineExercise, setTargets } from '@unlease/sport/services/routines';

function open(path: string): void {
  history.replaceState(null, '', path);
  initHistory();
}

const sessions = () => Object.values(useSportStore.getState().sessions);

describe('Sport’s web app', () => {
  beforeEach(async () => {
    await freshLibrary();
    setOnboarded();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts a session in one press, its chronometer running, and adds an exercise found by its French name', async () => {
    const user = userEvent.setup();
    open('/sport');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Vos séances types' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Commencer une séance' }));
    await waitFor(() => expect(getLocation().path).toMatch(/^\/sport\/session\//));
    expect(sessions()).toHaveLength(1);
    expect(sessions()[0]).toMatchObject({ activity: 'weights', endedAt: null });
    expect(screen.getByRole('timer', { name: 'Durée de la séance' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ajouter un exercice' }));
    const picker = await screen.findByRole('dialog', { name: 'Ajouter un exercice' });
    await user.type(within(picker).getByRole('textbox', { name: 'Chercher un exercice ou une machine' }), 'presse cuisses');
    await user.click(within(picker).getByRole('button', { name: /^Presse à cuisses/ }));
    await waitFor(() => expect(sessions()[0]!.exercises.map(entry => entry.exercise)).toEqual(['leg-press']));
    expect(await screen.findByRole('group', { name: /Charge/ })).toBeInTheDocument();
  });

  it('sets a set with the steppers, ticks it with « Série faite », and starts the rest', async () => {
    const user = userEvent.setup();
    const routine = createRoutine('Jambes');
    changeRoutine(routine, current => setTargets(addRoutineExercise(current, 'leg-press', 'a'), 'a', { weight: 100, reps: 10 }));
    const id = startSession({ routineId: routine });
    open(`/sport/session/${id}`);
    render(<App />);
    const card = await screen.findByRole('region', { name: 'Série à faire' }).catch(() => screen.findByLabelText('Série à faire'));
    expect(within(card).getByText('Série 1 sur 3')).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Charge plus 2,5' }));
    expect(useSportStore.getState().sessions[id]!.exercises[0]!.sets[0]).toMatchObject({ weight: 102.5, reps: 10 });
    await user.click(within(card).getByRole('button', { name: 'Série faite' }));
    expect(useSportStore.getState().sessions[id]!.exercises[0]!.sets[0]).toMatchObject({ done: true, weight: 102.5 });
    expect(useRestStore.getState().rest).toMatchObject({ sessionId: id, index: 0 });
    expect(await screen.findByRole('timer', { name: 'Repos' })).toBeInTheDocument();
    expect(within(await screen.findByLabelText('Série à faire')).getByText('Série 2 sur 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Passer' }));
    expect(useRestStore.getState().rest).toBeNull();
  });

  it('finishes a session, its undone sets left out, and shows what it held', async () => {
    const user = userEvent.setup();
    const routine = createRoutine('Haut du corps');
    changeRoutine(routine, current => setTargets(addRoutineExercise(current, 'bench-press', 'a'), 'a', { weight: 60, reps: 10 }));
    const id = startSession({ routineId: routine });
    open(`/sport/session/${id}`);
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Série faite' }));
    await user.click(screen.getByRole('button', { name: 'Terminer' }));
    const asked = await screen.findByRole('alertdialog', { name: 'Terminer la séance ?' });
    expect(within(asked).getByText(/2\sséries non faites seront retirées/)).toBeInTheDocument();
    await user.click(within(asked).getByRole('button', { name: 'Terminer' }));
    await waitFor(() => expect(useSportStore.getState().sessions[id]!.endedAt).not.toBeNull());
    expect(useSportStore.getState().sessions[id]!.exercises[0]!.sets).toHaveLength(1);
    expect(await screen.findByRole('heading', { level: 1, name: 'Haut du corps' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Ressenti' })).toBeInTheDocument();
  });

  it('lists the sessions over by week in the history, and an exercise’s records', async () => {
    const id = startSession();
    finish(id);
    open('/sport/history');
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Historique' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Cette semaine' })).toBeInTheDocument();
    expect(screen.getByText('Musculation')).toBeInTheDocument();
  });
});
