/**
 * Routines as they are made and changed, the same on both clients: a new one, its exercises added,
 * moved and taken out, how many sets each and their numbers, made from a session done (« Enregistrer
 * comme séance type »). Each builder returns the routine as it becomes; the client writes the fields
 * that changed (`routinePatch`) in one batch.
 */
import { t } from '@unlease/core/i18n';
import type { Fields } from '@unlease/core/sync/record';
import { LINE_COLORS, type LineColor } from '@unlease/design/colors';
import { SPORT_EMBLEMS } from '@unlease/design/sportEmblems';
import type { SportArt } from '../data/catalogue';
import { ROUTINE_LIMITS, type Routine, type RoutineExercise, type RoutineSet } from '../models/routine';
import { EMPTY_VALUES, type Session, type SetKind, type SetValues } from '../models/session';
import { routineExercisesFields } from '../sync/entities';
import { fitValue, sessionTitle } from './session';

/** A new routine's look: the next emblem and pigment not worn yet, so two routines tell apart at a glance. */
export function freshLook(routines: readonly Pick<Routine, 'art' | 'color'>[]): { readonly art: SportArt; readonly color: LineColor } {
  const arts = new Set(routines.map(routine => routine.art));
  const colors = new Set(routines.map(routine => routine.color));
  const art = SPORT_EMBLEMS.find(emblem => !arts.has(emblem)) ?? SPORT_EMBLEMS[routines.length % SPORT_EMBLEMS.length]!;
  const pigments = LINE_COLORS.filter(color => color !== 'grey');
  const color = pigments.find(pigment => !colors.has(pigment)) ?? pigments[routines.length % pigments.length]!;
  return { art, color };
}

/** A routine's default sets: three working sets, their numbers to fill. */
export const DEFAULT_SETS = 3;

const target = (kind: SetKind = 'work', values: SetValues = EMPTY_VALUES): RoutineSet => ({ kind, weight: values.weight, reps: values.reps, seconds: values.seconds, distance: values.distance, level: values.level });

const withExercises = (routine: Routine, exercises: readonly RoutineExercise[]): Routine => ({ ...routine, exercises });

export function addRoutineExercise(routine: Routine, exercise: string, key: string): Routine {
  if (routine.exercises.length >= ROUTINE_LIMITS.exercises) return routine;
  return withExercises(routine, [...routine.exercises, { key, exercise, sets: Array.from({ length: DEFAULT_SETS }, () => target()), rest: null }]);
}

export function removeRoutineExercise(routine: Routine, key: string): Routine {
  return withExercises(
    routine,
    routine.exercises.filter(entry => entry.key !== key),
  );
}

export function moveRoutineExercise(routine: Routine, key: string, index: number): Routine {
  const from = routine.exercises.findIndex(entry => entry.key === key);
  if (from < 0) return routine;
  const rest = routine.exercises.filter(entry => entry.key !== key);
  const to = Math.max(0, Math.min(rest.length, index));
  return withExercises(routine, [...rest.slice(0, to), routine.exercises[from]!, ...rest.slice(to)]);
}

const mapEntry = (routine: Routine, key: string, change: (entry: RoutineExercise) => RoutineExercise): Routine =>
  withExercises(
    routine,
    routine.exercises.map(entry => (entry.key === key ? change(entry) : entry)),
  );

/** How many sets an exercise has: added sets copy the last one, taken ones go from the end. */
export function setCount(routine: Routine, key: string, count: number): Routine {
  const wanted = Math.max(1, Math.min(ROUTINE_LIMITS.sets, Math.round(count)));
  return mapEntry(routine, key, entry => {
    if (entry.sets.length >= wanted) return { ...entry, sets: entry.sets.slice(0, wanted) };
    const last = entry.sets[entry.sets.length - 1] ?? target();
    return { ...entry, sets: [...entry.sets, ...Array.from({ length: wanted - entry.sets.length }, () => ({ ...last, kind: last.kind === 'warmup' ? ('work' as const) : last.kind }))] };
  });
}

/** Every working set of an exercise aimed at the same numbers (« 3 × 12 à 40 kg »). */
export function setTargets(routine: Routine, key: string, change: Partial<SetValues>): Routine {
  return mapEntry(routine, key, entry => ({
    ...entry,
    sets: entry.sets.map(set => {
      if (set.kind === 'warmup') return set;
      const next = { ...set };
      for (const field of ['weight', 'reps', 'seconds', 'distance', 'level'] as const) if (field in change) next[field] = fitValue(field, change[field] ?? null);
      return next;
    }),
  }));
}

/** One set's numbers or kind. */
export function setTarget(routine: Routine, key: string, index: number, change: Partial<SetValues> & { readonly kind?: SetKind }): Routine {
  return mapEntry(routine, key, entry => ({
    ...entry,
    sets: entry.sets.map((set, at) => {
      if (at !== index) return set;
      const next = { ...set };
      for (const field of ['weight', 'reps', 'seconds', 'distance', 'level'] as const) if (field in change) next[field] = fitValue(field, change[field] ?? null);
      if (change.kind) next.kind = change.kind;
      return next;
    }),
  }));
}

export function setRoutineRest(routine: Routine, key: string, rest: number | null): Routine {
  return mapEntry(routine, key, entry => ({ ...entry, rest }));
}

/** A session's exercises as a routine's: each with its sets done, their numbers aimed at next time. */
export function exercisesFromSession(session: Session, key: () => string): RoutineExercise[] {
  return session.exercises
    .map(entry => ({ key: key(), exercise: entry.exercise, sets: entry.sets.filter(set => set.done).map(set => target(set.kind, set)), rest: entry.rest }))
    .filter(entry => entry.sets.length > 0)
    .slice(0, ROUTINE_LIMITS.exercises);
}

/** A routine's title as shown: its own, or « Séance type sans titre ». */
export const routineTitle = (routine: Pick<Routine, 'title'>): string => routine.title.trim() || t('Untitled routine');

/** What a session started from no routine would be named as a routine made of it. */
export const titleFromSession = (session: Session, routines: ReadonlyMap<string, Pick<Routine, 'title'>>): string => sessionTitle(session, routines);

/** The fields that changed between two states of a routine. */
export function routinePatch(before: Routine, after: Routine): Fields {
  const patch: Record<string, unknown> = {};
  if (before.exercises !== after.exercises) patch.exercises = routineExercisesFields(after.exercises);
  for (const field of ['title', 'art', 'color', 'position', 'trashedAt', 'deletedAt'] as const) if (before[field] !== after[field]) patch[field] = after[field];
  return patch;
}

/** « 4 exercices · 14 séries ». */
export function routineFacts(routine: Routine): { readonly exercises: number; readonly sets: number } {
  return { exercises: routine.exercises.length, sets: routine.exercises.reduce((sum, entry) => sum + entry.sets.filter(set => set.kind !== 'warmup').length, 0) };
}
