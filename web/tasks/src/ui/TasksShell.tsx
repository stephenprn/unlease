/**
 * Tasks' places as the shell draws them, and its frame: the navigation (« Ma journée », « Suivies »,
 * « Récurrentes », « Historique », then the lists and « Nouvelle liste »; the bin at its foot;
 * Réglages and the Administration are the shell's), « Nouvelle tâche » beside the search and as the
 * pebble at the foot of a phone-sized window, the overlays (a task, a new one, the planner, the
 * review) over the page they were opened from, the tab's title.
 */
import { useMemo, useState, type AnimationEvent } from 'react';

import { t } from '@unlease/core/i18n';
import { listsInOrder, listTitle, openCount } from '@unlease/tasks/services/lists';
import { todayOf } from '@unlease/tasks/services/days';
import { todayView } from '@unlease/tasks/services/today';

import { useMinute } from '@shared/app/hooks/useMinute';
import { Icon } from '@shared/ui/components/Icon';
import { useLeaving, usePresence } from '@shared/ui/components/presence';
import { NavAction, NavGlyph, NavRow } from '@shared/ui/navigation/NavParts';
import shell from '@shared/ui/navigation/shell.module.css';
import { goBack, parseRoute, type Arrival, type Route } from '@shared/ui/router';
import { dayOf } from '../app/store/actions';
import { useTasksStore } from '../app/store/library';
import { NewListDialog } from './features/ListDialogs';
import { openNewTask } from './features/open';
import { Planner } from './features/Planner';
import { Review } from './features/Review';
import { TaskEditor } from './features/TaskEditor';
import { HOME, isTasksOverlay, isTasksPlace, paths } from './routes';
import { BinScreen } from './screens/BinScreen';
import { HistoryDayScreen, HistoryScreen } from './screens/HistoryScreen';
import { ListScreen } from './screens/ListScreen';
import { RoutinesScreen } from './screens/RoutinesScreen';
import { TodayScreen } from './screens/TodayScreen';
import styles from './tasks.module.css';

export function TasksScreen({ route }: { route: Route }) {
  switch (route.name) {
    case 'tasks':
      return <TodayScreen route={route} />;
    case 'tasksStarred':
      return <ListScreen route={route} listId={null} />;
    case 'tasksList':
      return <ListScreen key={route.id} route={route} listId={route.id} />;
    case 'tasksRoutines':
      return <RoutinesScreen />;
    case 'tasksHistory':
      return <HistoryScreen />;
    case 'tasksDay':
      return <HistoryDayScreen day={route.day} />;
    case 'tasksBin':
      return <BinScreen />;
    default:
      return null;
  }
}

/** An overlay lies over the page it was opened from, else over the day. */
export function tasksPageUnder(route: Route, background: string | undefined): Route | null {
  if (!isTasksOverlay(route)) return null;
  if (background) return parseRoute(new URL(background, location.origin).pathname);
  return { name: 'tasks' };
}

export function tasksPathOf(route: Route): string {
  switch (route.name) {
    case 'tasksStarred':
      return paths.starred;
    case 'tasksRoutines':
      return paths.routines;
    case 'tasksHistory':
      return paths.history;
    case 'tasksDay':
      return paths.day(route.day);
    case 'tasksList':
      return paths.list(route.id);
    case 'tasksTask':
      return paths.task(route.id);
    case 'tasksNew':
      return paths.create;
    case 'tasksPlan':
      return paths.plan;
    case 'tasksReview':
      return paths.review(route.day);
    case 'tasksBin':
      return paths.bin;
    default:
      return HOME;
  }
}

export { isTasksPlace };

/** The tab names the list or the task on screen. */
export function useTasksTitle(page: Route, overlay: Route): string | null {
  const list = useTasksStore(state => (page.name === 'tasksList' ? state.lists[page.id] : undefined));
  const task = useTasksStore(state => (overlay.name === 'tasksTask' ? state.tasks[overlay.id] : undefined));
  if (overlay.name === 'tasksNew') return t('New task');
  if (overlay.name === 'tasksPlan') return t('Plan my day');
  if (overlay.name === 'tasksReview') return t('Look back on the day');
  if (task) return task.title || t('Untitled task');
  switch (page.name) {
    case 'tasks':
      return t('My day');
    case 'tasksStarred':
      return t('Starred');
    case 'tasksRoutines':
      return t('Recurring');
    case 'tasksHistory':
    case 'tasksDay':
      return t('History');
    case 'tasksBin':
      return t('Bin');
    default:
      return list ? listTitle(list) : null;
  }
}

export function tasksStillThere(route: Route): boolean {
  const state = useTasksStore.getState();
  if (route.name === 'tasksList') return route.id === 'my-tasks' || (state.lists[route.id]?.deletedAt ?? null) === null;
  if (route.name === 'tasksTask') {
    const task = state.tasks[route.id];
    return task !== undefined && task.deletedAt === null && task.trashedAt === null;
  }
  return true;
}

export function TasksNav({ route, onNavigate }: { route: Route; onNavigate: () => void }) {
  const now = useMinute();
  const today = todayOf(now);
  const lists = useTasksStore(state => state.lists);
  const tasksById = useTasksStore(state => state.tasks);
  const days = useTasksStore(state => state.days);
  const settings = useTasksStore(state => state.settings);
  const all = useMemo(() => Object.values(tasksById), [tasksById]);
  const ordered = useMemo(() => listsInOrder(Object.values(lists)), [lists]);
  const left = useMemo(() => todayView(all, Object.values(days), settings, today, dayOf).open.length, [all, days, settings, today]);
  const starred = useMemo(() => all.filter(task => task.starred && !task.done && task.trashedAt === null && task.deletedAt === null).length, [all]);
  const [making, setMaking] = useState(false);
  const count = (value: number) => (value > 0 ? <span className={`${styles.navCount} t-label-small tabular`}>{value}</span> : undefined);
  return (
    <>
      <NavRow to={paths.home} label={t('My day')} leading={<NavGlyph name="sun" />} trailing={count(left)} current={route.name === 'tasks'} onNavigate={onNavigate} />
      <NavRow to={paths.starred} label={t('Starred')} leading={<NavGlyph name="star" />} trailing={count(starred)} current={route.name === 'tasksStarred'} onNavigate={onNavigate} />
      <NavRow to={paths.routines} label={t('Recurring')} leading={<NavGlyph name="refresh" />} current={route.name === 'tasksRoutines'} onNavigate={onNavigate} />
      <NavRow to={paths.history} label={t('History')} leading={<NavGlyph name="calendar" />} current={route.name === 'tasksHistory' || route.name === 'tasksDay'} onNavigate={onNavigate} />
      <div className={styles.navLists} role="group" aria-label={t('Lists')}>
        {ordered.map(list => (
          <NavRow key={list.id} to={paths.list(list.id)} label={listTitle(list)} leading={<NavGlyph name="list" />} trailing={count(openCount(list.id, all))} current={route.name === 'tasksList' && route.id === list.id} onNavigate={onNavigate} />
        ))}
        <NavAction label={t('New list')} icon="plus" onClick={() => setMaking(true)} />
      </div>
      <NewListDialog
        open={making}
        onClose={() => {
          setMaking(false);
          onNavigate();
        }}
      />
    </>
  );
}

export function TasksNavFoot({ route, onNavigate }: { route: Route; onNavigate: () => void }) {
  return <NavRow to={paths.bin} label={t('Bin')} leading={<NavGlyph name="trash" />} current={route.name === 'tasksBin'} onNavigate={onNavigate} />;
}

/** A new task where it is asked: in the list shown, else planned for today from the day. */
function newHere(route: Route): void {
  openNewTask(route.name === 'tasksList' ? { listId: route.id } : { today: route.name === 'tasks' });
}

export function TasksHeaderActions({ route }: { route: Route }) {
  if (!isTasksPlace(route)) return null;
  const label = t('New task');
  return (
    <button type="button" className={`${shell.classify} paper`} onClick={() => newHere(route)} aria-label={label} data-tip={label}>
      <Icon name="plus" size={20} />
      <span className={shell.classifyLabel}>{label}</span>
    </button>
  );
}

const BAR_EXIT_MS = 200;

export function TasksBottomBar({ route, enter }: { route: Route; enter: Arrival | null }) {
  const { present, closing, done } = usePresence(isTasksPlace(route), BAR_EXIT_MS);
  const [arrival] = useState(enter);
  if (!present) return null;
  const gone = (event: AnimationEvent<HTMLDivElement>): void => {
    if (closing && event.target === event.currentTarget) done();
  };
  return (
    <div className={`${shell.bottomBar} paper`} data-enter={(!closing && arrival) || undefined} data-closing={closing || undefined} inert={closing} onAnimationEnd={gone}>
      <div className={shell.bottomActions} />
      <button type="button" className={shell.fab} data-pebble-under={0} aria-label={t('New task')} onClick={() => newHere(route)}>
        <Icon name="plus" size={26} />
      </button>
    </div>
  );
}

const EXIT_MS = 340;
const NEW = '\u0000new';

export function TasksOverlays({ route, pagePath }: { route: Route; pagePath: string }) {
  const edited = useLeaving(route.name === 'tasksTask' ? route.id : route.name === 'tasksNew' ? NEW : null, EXIT_MS);
  const planning = useLeaving(route.name === 'tasksPlan' ? 'plan' : null, EXIT_MS);
  const reviewing = useLeaving(route.name === 'tasksReview' ? (route.day ?? 'today') : null, EXIT_MS);
  const close = (): void => goBack(pagePath);
  return (
    <>
      {edited.value !== null ? <TaskEditor key={edited.value} id={edited.value === NEW ? null : edited.value} closing={edited.leaving} under={pagePath} onClose={close} /> : null}
      {planning.value !== null ? <Planner closing={planning.leaving} onClose={close} /> : null}
      {reviewing.value !== null ? <Review key={reviewing.value} day={reviewing.value === 'today' ? null : reviewing.value} closing={reviewing.leaving} onClose={close} /> : null}
    </>
  );
}
