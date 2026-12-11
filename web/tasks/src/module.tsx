/**
 * Tasks' web app: everything it brings to the shell (`shared/modules`). « Ma journée » first, the
 * starred tasks, those that come back, the history, each list; a task, a new one, the day's planner
 * and its review over the page they were opened from; the bin; « Journée » in Réglages; « Nouvelle
 * tâche » (C), « Planifier ma journée » (P) and a task made from what was typed in the spotlight;
 * « Effacer des données ». The notifications ring on the phones; the web shows the day's panel.
 */
import { t, tx } from '@unlease/core/i18n';
import { eraseParts } from '@unlease/tasks/services/erase';
import { binnedTasks } from '@unlease/tasks/services/lists';
import { TASKS_SETTINGS_PLACES } from '@unlease/tasks/services/settingsPlaces';
import { DEFAULT_LIST_ID } from '@unlease/tasks/models/task';

import type { AppModule } from '@shared/modules';
import { navigate } from '@shared/ui/router';
import { emptyBin, eraseTasks, quickAdd, settleDays } from './app/store/actions';
import { dayList, listList, taskList, useTasksStore } from './app/store/library';
import { tasksData } from './data';
import { isNarrow } from './ui/features/narrow';
import { openNewTask, openPlanner, openReview, openTask } from './ui/features/open';
import { TASKS_SETTINGS } from './ui/features/settings/TasksSettings';
import { TasksImport } from './ui/features/importing/TasksImport';
import { isTasksPlace, TasksBottomBar, TasksHeaderActions, TasksNav, TasksNavFoot, TasksOverlays, tasksPageUnder, tasksPathOf, TasksScreen, tasksStillThere, useTasksTitle } from './ui/TasksShell';
import { HOME, parseTasksRoute, paths, TASKS_ROUTES } from './ui/routes';

export const tasksModule: AppModule = {
  id: 'tasks',
  home: HOME,
  data: tasksData,
  start: () => settleDays(),

  routes: { names: TASKS_ROUTES, parse: parseTasksRoute },
  Screen: TasksScreen,
  pageUnder: tasksPageUnder,
  pathOf: tasksPathOf,
  // Under 720px « Suivies » and each list are places of the home, as the phone's tabs: the search header heads them.
  isHome: route => route.name === 'tasks' || (isNarrow() && (route.name === 'tasksStarred' || route.name === 'tasksList')),
  backTo: () => HOME,
  useTitle: (page, overlay) => useTasksTitle(page, overlay),
  stillThere: tasksStillThere,
  opened: route => (route.name === 'tasksTask' ? `task:${route.id}` : null),
  Overlays: TasksOverlays,

  Nav: TasksNav,
  NavFoot: TasksNavFoot,
  HeaderActions: TasksHeaderActions,
  BottomBar: TasksBottomBar,
  searchHome: HOME,

  commands: [
    { title: tx('New task'), icon: 'plus', key: 'c', run: () => openNewTask({ today: false }) },
    { title: tx('Plan my day'), icon: 'sun', key: 'p', run: openPlanner },
    { title: tx('Look back on the day'), icon: 'moon', run: () => openReview(null) },
    { title: tx('Starred'), icon: 'star', run: () => navigate(paths.starred) },
    { title: tx('Recurring'), icon: 'refresh', run: () => navigate(paths.routines) },
    { title: tx('History'), icon: 'calendar', run: () => navigate(paths.history) },
    { title: tx('Bin'), icon: 'trash', run: () => navigate(paths.bin) },
  ],
  spotCreates: [
    {
      type: 'task',
      title: typed => t('Add “{task}” to my day', { task: typed.trim() }),
      icon: 'sun',
      run: typed => {
        const id = quickAdd(typed, DEFAULT_LIST_ID, true);
        if (id) openTask(id);
      },
    },
  ],

  settingsSections: TASKS_SETTINGS,
  importer: {
    source: () => 'Google Tasks',
    Wizard: TasksImport,
  },
  emptyBin: () => emptyBin(),
  binCount: () => binnedTasks(taskList(useTasksStore.getState())).length,
  erase: {
    parts: () => {
      const state = useTasksStore.getState();
      return eraseParts(taskList(state), listList(state), dayList(state));
    },
    run: chosen => eraseTasks(chosen),
  },
  settingsPlaces: TASKS_SETTINGS_PLACES,
};

export { isTasksPlace };
