/**
 * Tasks' places, all under `/tasks`: the day (`/tasks`, « Ma journée »), the starred tasks
 * (`/tasks/starred`), the tasks that come back (`/tasks/routines`), the history and a day of it
 * (`/tasks/history`, `/tasks/history/2026-12-07`), a list (`/tasks/list/<id>`), the bin
 * (`/tasks/bin`); over the page they were opened from: a task (`/tasks/task/<id>`), a new one
 * (`/tasks/new?title=…&ref=note:<id>`, Carnet's « Ajouter à Tasks »), the day's planner
 * (`/tasks/plan`) and its review (`/tasks/review`, `/tasks/review/<day>` for a day gone by). The
 * Réglages are the shell's (`/tasks/settings`).
 */
import { decodePart, type Route } from '@shared/ui/router';

declare module '@shared/ui/router' {
  interface Routes {
    readonly tasks: object;
    readonly tasksStarred: object;
    readonly tasksRoutines: object;
    readonly tasksHistory: object;
    readonly tasksDay: { readonly day: string };
    readonly tasksList: { readonly id: string };
    readonly tasksTask: { readonly id: string };
    readonly tasksNew: object;
    readonly tasksPlan: object;
    readonly tasksReview: { readonly day: string | null };
    readonly tasksBin: object;
  }
}

export const TASKS_ROUTES = ['tasks', 'tasksStarred', 'tasksRoutines', 'tasksHistory', 'tasksDay', 'tasksList', 'tasksTask', 'tasksNew', 'tasksPlan', 'tasksReview', 'tasksBin'] as const satisfies readonly Route['name'][];

export const HOME = '/tasks';

export const paths = {
  home: HOME,
  starred: `${HOME}/starred`,
  routines: `${HOME}/routines`,
  history: `${HOME}/history`,
  day: (day: string): string => `${HOME}/history/${encodeURIComponent(day)}`,
  list: (id: string): string => `${HOME}/list/${encodeURIComponent(id)}`,
  task: (id: string): string => `${HOME}/task/${encodeURIComponent(id)}`,
  create: `${HOME}/new`,
  plan: `${HOME}/plan`,
  review: (day?: string | null): string => (day ? `${HOME}/review/${encodeURIComponent(day)}` : `${HOME}/review`),
  bin: `${HOME}/bin`,
} as const;

const PLAIN: Readonly<Record<string, Route>> = {
  [HOME]: { name: 'tasks' },
  [paths.starred]: { name: 'tasksStarred' },
  [paths.routines]: { name: 'tasksRoutines' },
  [paths.history]: { name: 'tasksHistory' },
  [paths.create]: { name: 'tasksNew' },
  [paths.plan]: { name: 'tasksPlan' },
  [paths.review()]: { name: 'tasksReview', day: null },
  [paths.bin]: { name: 'tasksBin' },
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseTasksRoute(path: string): Route | null {
  const plain = PLAIN[path];
  if (plain) return plain;
  const one = /^\/tasks\/(list|task|history|review)\/([^/]+)$/.exec(path);
  if (!one) return null;
  const value = decodePart(one[2]!);
  switch (one[1]) {
    case 'list':
      return { name: 'tasksList', id: value };
    case 'task':
      return { name: 'tasksTask', id: value };
    case 'history':
      return DAY.test(value) ? { name: 'tasksDay', day: value } : null;
    default:
      return DAY.test(value) ? { name: 'tasksReview', day: value } : null;
  }
}

/** The pages that are places of their own (not drawn over another). */
export const isTasksPlace = (route: Route): boolean => route.name === 'tasks' || route.name === 'tasksStarred' || route.name === 'tasksList' || route.name === 'tasksRoutines';

/** What is drawn over the page it was opened from. */
export const isTasksOverlay = (route: Route): boolean => route.name === 'tasksTask' || route.name === 'tasksNew' || route.name === 'tasksPlan' || route.name === 'tasksReview';
