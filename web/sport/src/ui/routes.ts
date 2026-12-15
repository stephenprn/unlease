/**
 * Sport's places, all under `/sport`: the home (`/sport`: « Commencer une séance », the routines), a
 * session as it runs or as it went (`/sport/session/<id>`), a session started from the installed
 * app's shortcut (`/sport/start`), the history (`/sport/history`), the exercises and one's progress
 * on each (`/sport/exercises`, `/sport/exercise/<id>`), a routine (`/sport/routine/<id>`), the bin
 * (`/sport/bin`). The Réglages are the shell's (`/sport/settings`).
 */
import { decodePart, type Route } from '@shared/ui/router';

declare module '@shared/ui/router' {
  interface Routes {
    readonly sport: object;
    readonly sportStart: object;
    readonly sportSession: { readonly id: string };
    readonly sportHistory: object;
    readonly sportExercises: object;
    readonly sportExercise: { readonly id: string };
    readonly sportRoutine: { readonly id: string };
    readonly sportBin: object;
  }
}

export const SPORT_ROUTES = ['sport', 'sportStart', 'sportSession', 'sportHistory', 'sportExercises', 'sportExercise', 'sportRoutine', 'sportBin'] as const satisfies readonly Route['name'][];

export const HOME = '/sport';

export const paths = {
  home: HOME,
  start: `${HOME}/start`,
  session: (id: string): string => `${HOME}/session/${encodeURIComponent(id)}`,
  history: `${HOME}/history`,
  exercises: `${HOME}/exercises`,
  exercise: (id: string): string => `${HOME}/exercise/${encodeURIComponent(id)}`,
  routine: (id: string): string => `${HOME}/routine/${encodeURIComponent(id)}`,
  bin: `${HOME}/bin`,
} as const;

const PLAIN: Readonly<Record<string, Route>> = {
  [HOME]: { name: 'sport' },
  [paths.start]: { name: 'sportStart' },
  [paths.history]: { name: 'sportHistory' },
  [paths.exercises]: { name: 'sportExercises' },
  [paths.bin]: { name: 'sportBin' },
};

export function parseSportRoute(path: string): Route | null {
  const plain = PLAIN[path];
  if (plain) return plain;
  const one = /^\/sport\/(session|exercise|routine)\/([^/]+)$/.exec(path);
  if (!one) return null;
  const id = decodePart(one[2]!);
  if (one[1] === 'session') return { name: 'sportSession', id };
  if (one[1] === 'exercise') return { name: 'sportExercise', id };
  return { name: 'sportRoutine', id };
}

/** The places of their own the navigation lists. */
export const isSportPlace = (route: Route): boolean => route.name === 'sport' || route.name === 'sportHistory' || route.name === 'sportExercises';
