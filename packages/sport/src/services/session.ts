/**
 * A session as it is done, the same on both clients: started empty, from a routine or for an
 * activity; its exercises added, moved, taken out; each set's numbers changed and the set ticked;
 * finished. Every builder returns the session as it becomes, and `sessionPatch` the fields that
 * changed, which the client writes in one batch (`writeLocal`).
 *
 * The numbers of last time come first: a session laid out from a routine takes, set by set, what
 * was lifted last time where the routine leaves the weight open; an exercise added takes last
 * time's sets whole; a set added copies the one before it.
 */
import { t } from '@unlease/core/i18n';
import type { Fields } from '@unlease/core/sync/record';
import { activityOf, WEIGHTS, type Track } from '../data/catalogue';
import type { Exercise } from '../models/exercise';
import type { Routine, RoutineSet } from '../models/routine';
import { EMPTY_VALUES, SESSION_LIMITS, type Session, type SessionExercise, type SessionSet, type SetKind, type SetValues } from '../models/session';
import type { SportSettings } from '../models/settings';
import { metricsFields, sessionExercisesFields } from '../sync/entities';
import { exerciseOf, type ExerciseBook } from './exercises';
import { lastPerformance } from './previous';

const blank = (kind: SetKind = 'work'): SessionSet => ({ kind, ...EMPTY_VALUES, done: false, doneAt: null });

/** A set to do with the same numbers as `from`, not done. */
const copyOf = (from: SetValues & { readonly kind: SetKind }): SessionSet => ({ kind: from.kind, weight: from.weight, reps: from.reps, seconds: from.seconds, distance: from.distance, level: from.level, done: false, doneAt: null });

export interface NewSession {
  readonly activity?: string;
  readonly routine?: Routine | null;
  readonly now: number;
  /** Mints each exercise's key in the session. */
  readonly key: () => string;
  /** The sessions before it, for last time's numbers. */
  readonly history?: readonly Session[];
}

/** A session started now: in the weight room, from a routine or empty, or for another activity. */
export function newSession(options: NewSession): Omit<Session, 'id' | 'editedAt'> {
  const routine = options.routine ?? null;
  const activity = routine ? WEIGHTS : (options.activity ?? WEIGHTS);
  const exercises = routine ? laidFrom(routine, options.history ?? [], options.key) : [];
  return {
    title: '',
    activity,
    routineId: routine?.id ?? null,
    startedAt: options.now,
    endedAt: null,
    exercises,
    metrics: {},
    effort: null,
    note: '',
    strava: null,
    createdAt: options.now,
    trashedAt: null,
    deletedAt: null,
  };
}

/** A routine's exercises as sets to do: its numbers, a weight it leaves open taken from last time's set at the same place. */
export function laidFrom(routine: Routine, history: readonly Session[], key: () => string): SessionExercise[] {
  return routine.exercises.slice(0, SESSION_LIMITS.exercises).map(entry => {
    const last = lastPerformance(history, entry.exercise);
    const sets = entry.sets.length > 0 ? entry.sets : [{ kind: 'work', ...EMPTY_VALUES } satisfies RoutineSet];
    return {
      key: key(),
      exercise: entry.exercise,
      sets: sets.map((target, index) => {
        const before = last?.sets[index];
        return copyOf({
          kind: target.kind,
          weight: target.weight ?? before?.weight ?? null,
          reps: target.reps ?? before?.reps ?? null,
          seconds: target.seconds ?? before?.seconds ?? null,
          distance: target.distance ?? before?.distance ?? null,
          level: target.level ?? before?.level ?? null,
        });
      }),
      rest: entry.rest,
      note: '',
    };
  });
}

const withExercises = <T extends Pick<Session, 'exercises'>>(session: T, exercises: readonly SessionExercise[]): T => ({ ...session, exercises });

const mapEntry = <T extends Pick<Session, 'exercises'>>(session: T, key: string, change: (entry: SessionExercise) => SessionExercise): T =>
  withExercises(
    session,
    session.exercises.map(entry => (entry.key === key ? change(entry) : entry)),
  );

/** An exercise added at the end, with last time's sets to do again, or one set to fill. */
export function addExercise<T extends Pick<Session, 'exercises'>>(session: T, exercise: string, history: readonly Session[], key: string): T {
  if (session.exercises.length >= SESSION_LIMITS.exercises) return session;
  const last = lastPerformance(history, exercise);
  const sets = last && last.sets.length > 0 ? last.sets.slice(0, SESSION_LIMITS.sets).map(copyOf) : [blank()];
  return withExercises(session, [...session.exercises, { key, exercise, sets, rest: null, note: '' }]);
}

export function removeExercise<T extends Pick<Session, 'exercises'>>(session: T, key: string): T {
  return withExercises(
    session,
    session.exercises.filter(entry => entry.key !== key),
  );
}

/** An exercise moved to `index` (in the order after it is taken out). */
export function moveExercise<T extends Pick<Session, 'exercises'>>(session: T, key: string, index: number): T {
  const from = session.exercises.findIndex(entry => entry.key === key);
  if (from < 0) return session;
  const rest = session.exercises.filter(entry => entry.key !== key);
  const to = Math.max(0, Math.min(rest.length, index));
  return withExercises(session, [...rest.slice(0, to), session.exercises[from]!, ...rest.slice(to)]);
}

/** Another set, the numbers of the one before it (a warm-up's turned into a working set). */
export function addSet<T extends Pick<Session, 'exercises'>>(session: T, key: string): T {
  return mapEntry(session, key, entry => {
    if (entry.sets.length >= SESSION_LIMITS.sets) return entry;
    const before = entry.sets[entry.sets.length - 1];
    const next = before ? copyOf({ ...before, kind: before.kind === 'warmup' ? 'work' : before.kind }) : blank();
    return { ...entry, sets: [...entry.sets, next] };
  });
}

export function removeSet<T extends Pick<Session, 'exercises'>>(session: T, key: string, index: number): T {
  return mapEntry(session, key, entry => ({ ...entry, sets: entry.sets.filter((_, at) => at !== index) }));
}

const LIMITS: Readonly<Record<keyof SetValues, number>> = { weight: SESSION_LIMITS.weight, reps: SESSION_LIMITS.reps, seconds: SESSION_LIMITS.seconds, distance: SESSION_LIMITS.distance, level: SESSION_LIMITS.level };

/** A value kept within its field's bounds: none below 0, a reps count whole. */
export function fitValue(field: keyof SetValues, value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const bounded = Math.min(LIMITS[field], Math.max(0, value));
  return field === 'reps' || field === 'seconds' || field === 'level' ? Math.round(bounded) : Math.round(bounded * 1000) / 1000;
}

/** A set's numbers or kind changed. */
export function updateSet<T extends Pick<Session, 'exercises'>>(session: T, key: string, index: number, change: Partial<SetValues> & { readonly kind?: SetKind }): T {
  return mapEntry(session, key, entry => ({
    ...entry,
    sets: entry.sets.map((set, at) => {
      if (at !== index) return set;
      const next: { -readonly [K in keyof SessionSet]: SessionSet[K] } = { ...set };
      for (const field of ['weight', 'reps', 'seconds', 'distance', 'level'] as const) if (field in change) next[field] = fitValue(field, change[field] ?? null);
      if (change.kind) next.kind = change.kind;
      return next;
    }),
  }));
}

/** What a track counts and must be given before a set means something. */
export const TRACK_FIELDS: Readonly<Record<Track, readonly (keyof SetValues)[]>> = {
  weight: ['weight', 'reps'],
  reps: ['reps', 'weight'],
  assisted: ['weight', 'reps'],
  time: ['seconds', 'weight'],
  cardio: ['seconds', 'distance', 'level'],
};

/** The field a set cannot go without (its reps, its time). */
export const MAIN_FIELD: Readonly<Record<Track, keyof SetValues>> = { weight: 'reps', reps: 'reps', assisted: 'reps', time: 'seconds', cardio: 'seconds' };

/**
 * A set ticked done (or undone). Ticked with its main number empty, it takes last time's (`fallback`),
 * as Hevy takes the greyed numbers shown beside it.
 */
export function tickSet<T extends Pick<Session, 'exercises'>>(session: T, key: string, index: number, now: number, fallback?: SetValues | null): T {
  return mapEntry(session, key, entry => ({
    ...entry,
    sets: entry.sets.map((set, at) => {
      if (at !== index) return set;
      if (set.done) return { ...set, done: false, doneAt: null };
      const filled = fallback ? { weight: set.weight ?? fallback.weight, reps: set.reps ?? fallback.reps, seconds: set.seconds ?? fallback.seconds, distance: set.distance ?? fallback.distance, level: set.level ?? fallback.level } : {};
      return { ...set, ...filled, done: true, doneAt: now };
    }),
  }));
}

export function setExerciseNote<T extends Pick<Session, 'exercises'>>(session: T, key: string, note: string): T {
  return mapEntry(session, key, entry => ({ ...entry, note: note.slice(0, SESSION_LIMITS.exerciseNote) }));
}

export function setExerciseRest<T extends Pick<Session, 'exercises'>>(session: T, key: string, rest: number | null): T {
  return mapEntry(session, key, entry => ({ ...entry, rest }));
}

/** An exercise swapped for another (the machine taken: the dumbbells instead), its sets kept. */
export function swapExercise<T extends Pick<Session, 'exercises'>>(session: T, key: string, exercise: string): T {
  return mapEntry(session, key, entry => ({ ...entry, exercise }));
}

/** How many sets were left undone: « Terminer » says they go. */
export const undoneSets = (session: Pick<Session, 'exercises'>): number => session.exercises.reduce((sum, entry) => sum + entry.sets.filter(set => !set.done).length, 0);

/** The session over at `now`: the sets left undone go, and the exercises left with none. */
export function finishSession(session: Session, now: number): Session {
  const exercises = session.exercises.map(entry => ({ ...entry, sets: entry.sets.filter(set => set.done) })).filter(entry => entry.sets.length > 0);
  return { ...session, exercises, endedAt: Math.max(now, session.startedAt) };
}

/** The fields that changed between two states of a session, as `writeLocal` takes them. */
export function sessionPatch(before: Session, after: Session): Fields {
  const patch: Record<string, unknown> = {};
  if (before.exercises !== after.exercises) patch.exercises = sessionExercisesFields(after.exercises);
  if (before.metrics !== after.metrics) patch.metrics = metricsFields(after.metrics);
  for (const field of ['title', 'activity', 'routineId', 'startedAt', 'endedAt', 'effort', 'trashedAt', 'deletedAt'] as const) if (before[field] !== after[field]) patch[field] = after[field];
  return patch;
}

/** Where the session is: the first set not done, in the session's order; null when all are. */
export interface Step {
  readonly key: string;
  readonly index: number;
}

export function currentStep(session: Pick<Session, 'exercises'>): Step | null {
  for (const entry of session.exercises) {
    const index = entry.sets.findIndex(set => !set.done);
    if (index >= 0) return { key: entry.key, index };
  }
  return null;
}

/** The step after `step`: the next set of its exercise, else the first left in the next ones. */
export function stepAfter(session: Pick<Session, 'exercises'>, step: Step): Step | null {
  const at = session.exercises.findIndex(entry => entry.key === step.key);
  for (let i = Math.max(0, at); i < session.exercises.length; i++) {
    const entry = session.exercises[i]!;
    const index = entry.sets.findIndex((set, k) => !set.done && (i !== at || k > step.index));
    if (index >= 0) return { key: entry.key, index };
  }
  return currentStep(session);
}

/** Seconds the session has run, or ran. */
export const elapsedSeconds = (session: Pick<Session, 'startedAt' | 'endedAt'>, now: number): number => Math.max(0, Math.floor(((session.endedAt ?? now) - session.startedAt) / 1000));

/** The rest after a set of this exercise: the session's choice, else the exercise's, else the settings'. */
export const restFor = (entry: Pick<SessionExercise, 'rest'>, exercise: Pick<Exercise, 'rest'>, settings: Pick<SportSettings, 'rest'>): number => entry.rest ?? exercise.rest ?? settings.rest;

/** A session's name: its own, its routine's, else its activity's. */
export function sessionTitle(session: Pick<Session, 'title' | 'activity' | 'routineId'>, routines: ReadonlyMap<string, Pick<Routine, 'title'>>): string {
  if (session.title.trim()) return session.title.trim();
  const routine = session.routineId ? routines.get(session.routineId) : undefined;
  if (routine?.title.trim()) return routine.title.trim();
  return t(activityOf(session.activity).name);
}

export interface SessionTotals {
  /** Working sets done (warm-ups left out). */
  readonly sets: number;
  readonly exercises: number;
  /** Kilograms lifted in all: weight × reps of the working sets (a load added to the body counts; help does not). */
  readonly volume: number;
  /** Metres covered on cardio machines, or the activity's own distance. */
  readonly distance: number;
  readonly seconds: number;
}

export function sessionTotals(session: Session, book: ExerciseBook, now: number): SessionTotals {
  let sets = 0;
  let volume = 0;
  let distance = 0;
  let exercises = 0;
  for (const entry of session.exercises) {
    const exercise = exerciseOf(book, entry.exercise);
    let any = false;
    for (const set of entry.sets) {
      if (!set.done) continue;
      any = true;
      if (set.kind === 'warmup') continue;
      sets += 1;
      if (exercise.track !== 'assisted' && set.weight !== null && set.reps !== null) volume += set.weight * set.reps;
      if (set.distance !== null) distance += set.distance;
    }
    if (any) exercises += 1;
  }
  distance += session.metrics.distance ?? 0;
  return { sets, exercises, volume, distance, seconds: elapsedSeconds(session, now) };
}
