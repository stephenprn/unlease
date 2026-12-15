/**
 * Sport's places as the shell draws them, and its frame: the navigation (« Séance », « Historique »,
 * « Exercices »; the bin at its foot; Réglages and the Administration are the shell's), « Commencer »
 * beside the search and as the pebble at the foot of a phone-sized window (« Reprendre » while a
 * session runs), the tab's title. The rest this browser counts follows the other tabs.
 */
import { useEffect, useMemo } from 'react';

import { t } from '@unlease/core/i18n';
import { routinesById, runningSession, sessionLook } from '@unlease/sport/services/history';
import { routineTitle } from '@unlease/sport/services/routines';
import { exerciseOf, exerciseBook } from '@unlease/sport/services/exercises';

import { useQuery } from '@shared/app/store/search';
import { FabMenu } from '@shared/ui/components/FabMenu';
import { Icon } from '@shared/ui/components/Icon';
import { NavGlyph, NavRow } from '@shared/ui/navigation/NavParts';
import shell from '@shared/ui/navigation/shell.module.css';
import { navigate, type Arrival, type Route } from '@shared/ui/router';
import { followRest } from '../app/store/rest';
import { useSportStore } from '../app/store/library';
import { HOME, isSportPlace, paths } from './routes';
import { BinScreen } from './screens/BinScreen';
import { ExerciseScreen } from './screens/ExerciseScreen';
import { ExercisesScreen } from './screens/ExercisesScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { begin, HomeScreen } from './screens/HomeScreen';
import { RoutineScreen } from './screens/RoutineScreen';
import { SessionScreen } from './screens/SessionScreen';

/** `/sport/start` (the installed app's shortcut): a session started, or the one running opened. */
function Start() {
  useEffect(() => {
    const running = runningSession(Object.values(useSportStore.getState().sessions));
    if (running) navigate(paths.session(running.id), { replace: true });
    else begin();
  }, []);
  return null;
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'sport':
      return <HomeScreen />;
    case 'sportStart':
      return <Start />;
    case 'sportSession':
      return <SessionScreen key={route.id} id={route.id} />;
    case 'sportHistory':
      return <HistoryScreen />;
    case 'sportExercises':
      return <ExercisesScreen />;
    case 'sportExercise':
      return <ExerciseScreen key={route.id} id={route.id} />;
    case 'sportRoutine':
      return <RoutineScreen key={route.id} id={route.id} />;
    case 'sportBin':
      return <BinScreen />;
    default:
      return null;
  }
}

export function SportScreen({ route }: { route: Route }) {
  useEffect(() => followRest(), []);
  return <Screen route={route} />;
}

export function sportPathOf(route: Route): string {
  switch (route.name) {
    case 'sportStart':
      return paths.start;
    case 'sportSession':
      return paths.session(route.id);
    case 'sportHistory':
      return paths.history;
    case 'sportExercises':
      return paths.exercises;
    case 'sportExercise':
      return paths.exercise(route.id);
    case 'sportRoutine':
      return paths.routine(route.id);
    case 'sportBin':
      return paths.bin;
    default:
      return HOME;
  }
}

/** Where Back goes from a page of Sport. */
export function sportBackTo(route: Route): string {
  if (route.name === 'sportExercise') return paths.exercises;
  if (route.name === 'sportSession') {
    const session = useSportStore.getState().sessions[route.id];
    return session && session.endedAt !== null ? paths.history : HOME;
  }
  return HOME;
}

/** The tab names the session, the routine or the exercise on screen. */
export function useSportTitle(page: Route): string | null {
  const session = useSportStore(state => (page.name === 'sportSession' ? state.sessions[page.id] : undefined));
  const routines = useSportStore(state => state.routines);
  const routine = page.name === 'sportRoutine' ? routines[page.id] : undefined;
  const records = useSportStore(state => state.exercises);
  const exercise = useMemo(() => (page.name === 'sportExercise' ? exerciseOf(exerciseBook(Object.values(records)), page.id) : null), [page, records]);
  if (session) return sessionLook(session, routinesById(Object.values(routines))).title;
  if (routine) return routineTitle(routine);
  if (exercise) return exercise.name;
  switch (page.name) {
    case 'sport':
      return t('Session');
    case 'sportHistory':
      return t('History');
    case 'sportExercises':
      return t('Exercises');
    case 'sportBin':
      return t('Bin');
    default:
      return null;
  }
}

export function sportStillThere(route: Route): boolean {
  const state = useSportStore.getState();
  if (route.name === 'sportSession') {
    const session = state.sessions[route.id];
    return session !== undefined && session.deletedAt === null && session.trashedAt === null;
  }
  if (route.name === 'sportRoutine') {
    const routine = state.routines[route.id];
    return routine !== undefined && routine.deletedAt === null && routine.trashedAt === null;
  }
  return true;
}

export function SportNav({ route, onNavigate }: { route: Route; onNavigate: () => void }) {
  const onHome = route.name === 'sport' || route.name === 'sportRoutine' || (route.name === 'sportSession' && useSportStore.getState().sessions[route.id]?.endedAt === null);
  return (
    <>
      <NavRow to={paths.home} label={t('Session')} leading={<NavGlyph name="dumbbell" />} current={onHome} onNavigate={onNavigate} />
      <NavRow to={paths.history} label={t('History')} leading={<NavGlyph name="calendar" />} current={route.name === 'sportHistory' || (route.name === 'sportSession' && !onHome)} onNavigate={onNavigate} />
      <NavRow to={paths.exercises} label={t('Exercises')} leading={<NavGlyph name="progress" />} current={route.name === 'sportExercises' || route.name === 'sportExercise'} onNavigate={onNavigate} />
    </>
  );
}

export function SportNavFoot({ route, onNavigate }: { route: Route; onNavigate: () => void }) {
  return <NavRow to={paths.bin} label={t('Bin')} leading={<NavGlyph name="trash" />} current={route.name === 'sportBin'} onNavigate={onNavigate} />;
}

function useRunning(): string | null {
  const sessions = useSportStore(state => state.sessions);
  return useMemo(() => runningSession(Object.values(sessions))?.id ?? null, [sessions]);
}

export function SportHeaderActions({ route }: { route: Route }) {
  const running = useRunning();
  // The home has its own large button (or the session running, with « Reprendre »).
  if (!isSportPlace(route) || route.name === 'sport') return null;
  const label = running ? t('Resume the session') : t('Start a session');
  return (
    <button type="button" className={`${shell.classify} paper`} onClick={() => (running ? navigate(paths.session(running)) : begin())} aria-label={label} data-tip={label}>
      <Icon name="go" size={20} />
      <span className={shell.classifyLabel}>{label}</span>
    </button>
  );
}

/** A phone-sized window's pebble on Sport's places: start a session, or go back to the one running; away while a search is shown. */
export function SportBottomBar({ route }: { route: Route; enter: Arrival | null }) {
  const searching = useQuery().trim().length > 0;
  const running = useRunning();
  return <FabMenu actions={[{ icon: 'go', label: running ? t('Resume the session') : t('Start a session'), run: () => (running ? navigate(paths.session(running)) : begin()) }]} visible={isSportPlace(route) && route.name !== 'sport' && !searching} />;
}
