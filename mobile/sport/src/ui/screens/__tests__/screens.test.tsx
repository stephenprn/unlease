/**
 * Sport's screens on the phone, rendered whole on a fresh database and read in French: the home
 * with its large start, a session started from a routine (the set's card, « Série faite », the rest
 * and the engine handed it), a session finished, and the history.
 */
import { Linking } from 'react-native';

import { addRoutineExercise, setTargets } from '@unlease/sport/services/routines';
import { changeRoutine, createRoutine, finish, startSession } from '@app/store/actions';
import { resetEngine } from '@app/engine';
import { useLibraryStore } from '@app/store/libraryStore';
import { useRestStore } from '@app/store/rest';

import { plans } from '../../../../../shared/__mocks__/NativeSportEngine';
import { boot, fakeFetch, go, press, pressables, pressableWithText, textOf, unmountAll } from './harness';

jest.useFakeTimers();

/** Tuesday 15 December 2026, 18:00 on this phone. */
const NOW = new Date(2026, 11, 15, 18, 0, 0).getTime();

const sessions = () => Object.values(useLibraryStore.getState().sessions);

describe('Sport, its screens', () => {
  beforeEach(() => {
    jest.setSystemTime(NOW);
    global.fetch = jest.fn(fakeFetch) as unknown as typeof fetch;
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
    plans.length = 0;
    resetEngine();
  });

  afterAll(unmountAll);

  it('opens on one large « Commencer une séance », and invites to make a routine', async () => {
    const tree = await boot({ onboarded: true });
    const text = textOf(tree);
    expect(text).toContain('Commencer une séance');
    expect(text).toContain('Autre activité');
    expect(text).toContain('Vos séances types');
    await press(pressableWithText(tree, 'Commencer une séance'));
    expect(sessions()).toHaveLength(1);
    expect(sessions()[0]).toMatchObject({ activity: 'weights', endedAt: null });
    expect(textOf(tree)).toContain('Ajoutez votre premier exercice');
    // The engine holds the session running, for its notification.
    expect(JSON.parse(plans[plans.length - 1]!)).toMatchObject({ sessionId: sessions()[0]!.id, rest: null });
  });

  it('lays a routine out as sets to do, ticks one with « Série faite » and starts the rest the engine rings', async () => {
    let routine = '';
    let id = '';
    const tree = await boot({
      onboarded: true,
      prepare: () => {
        routine = createRoutine('Jambes', null, NOW - 86_400_000);
        changeRoutine(routine, current => setTargets(addRoutineExercise(current, 'leg-press', 'a'), 'a', { weight: 100, reps: 10 }), NOW - 86_400_000);
        id = startSession({ routineId: routine }, NOW);
      },
    });
    await go('Session', { id });
    let text = textOf(tree);
    expect(text).toContain('Presse à cuisses');
    expect(text).toContain('Série 1 sur 3');
    await press(pressables(tree, 'Charge plus 2,5')[0]!);
    expect(useLibraryStore.getState().sessions[id]!.exercises[0]!.sets[0]).toMatchObject({ weight: 102.5, reps: 10 });
    await press(pressableWithText(tree, 'Série faite'));
    expect(useLibraryStore.getState().sessions[id]!.exercises[0]!.sets[0]).toMatchObject({ done: true });
    expect(useRestStore.getState().rest).toMatchObject({ sessionId: id, index: 0 });
    text = textOf(tree);
    expect(text).toContain('Repos');
    expect(text).toContain('Série 2 sur 3');
    const plan = JSON.parse(plans[plans.length - 1]!);
    // The settings' rest, the leg press having none of its own.
    expect(plan.rest.endsAt - plan.rest.startedAt).toBe(90_000);
    expect(plan.alert).toMatchObject({ flashFor: 3, vibrateFor: 3, soundFor: 3, output: 'headphones' });
    await press(pressableWithText(tree, 'Passer'));
    expect(useRestStore.getState().rest).toBeNull();
  });

  it('shows a session over: its time, its sets and how it felt; and the history by week', async () => {
    let id = '';
    const tree = await boot({
      onboarded: true,
      prepare: () => {
        id = startSession({ activity: 'running' }, NOW - 40 * 60_000);
        finish(id, NOW - 5 * 60_000);
      },
    });
    await go('Session', { id });
    let text = textOf(tree);
    expect(text).toContain('Course à pied');
    expect(text).toContain('35 min');
    expect(text).toContain('Ressenti');
    await go('History');
    text = textOf(tree);
    expect(text).toContain('Historique');
    expect(text).toContain('Cette semaine');
    expect(text).toContain('Course à pied');
  });
});
