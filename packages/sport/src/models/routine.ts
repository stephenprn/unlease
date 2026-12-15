/**
 * A routine (`sportRoutine`, « Séance type »): the exercises one does together (« Haut du corps »,
 * « Jambes »), each with the sets aimed at, in its order. A session started from it is laid out from
 * it, the numbers of last time put in where there were some. It wears an emblem on its stone and a
 * pigment, as a collection of Carnet does.
 */
import type { LineColor } from '@unlease/design/colors';
import type { SportArt } from '../data/catalogue';
import type { SetKind, SetValues } from './session';

export const ROUTINE_TYPE = 'sportRoutine';

/** A set aimed at: its kind and its numbers (a weight left empty takes last time's). */
export interface RoutineSet extends SetValues {
  readonly kind: SetKind;
}

export interface RoutineExercise {
  readonly key: string;
  readonly exercise: string;
  readonly sets: readonly RoutineSet[];
  /** Its rest, seconds; null: the exercise's own, else the settings'. */
  readonly rest: number | null;
}

export interface Routine {
  readonly id: string;
  readonly title: string;
  readonly art: SportArt;
  readonly color: LineColor;
  readonly exercises: readonly RoutineExercise[];
  readonly position: string;
  readonly createdAt: number;
  readonly trashedAt: number | null;
  readonly deletedAt: number | null;
  readonly editedAt: number;
}

export const ROUTINE_LIMITS = {
  title: 120,
  exercises: 40,
  sets: 30,
  json: 40_000,
} as const;

export const isLiveRoutine = (routine: Pick<Routine, 'trashedAt' | 'deletedAt'>): boolean => routine.deletedAt === null && routine.trashedAt === null;
