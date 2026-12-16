/**
 * A session (`sportSession`): what was done, from « Commencer » to « Terminer ». In the weight room
 * it holds its exercises, each with its sets as they were done; elsewhere (a run, a swim, a class) its
 * time and what its activity counts (a distance, laps, rounds). A session running has no end yet;
 * its time is counted from `startedAt` on every device, so the web shows the one the phone runs.
 *
 * Weights are kilograms whatever the person reads (`services/units`), distances metres, times
 * seconds. The sets live inside the session (one field, `exercises`): a session is written by the
 * device it is done on, and a field holds a session of fifteen exercises of ten sets with room left.
 */

export const SESSION_TYPE = 'sportSession';

/**
 * A set's kind, as Strong and Hevy tag them: a warm-up (left out of records and totals), a working
 * set, a drop set (the load lowered at once), a set to failure.
 */
export const SET_KINDS = ['work', 'warmup', 'drop', 'failure'] as const;
export type SetKind = (typeof SET_KINDS)[number];

/** A set's numbers: those its exercise's track counts are filled, the others null. */
export interface SetValues {
  /** Kilograms: the load, the load added to the body (`reps`), or the help (`assisted`). */
  readonly weight: number | null;
  readonly reps: number | null;
  /** A hold, or a cardio's time. */
  readonly seconds: number | null;
  /** Metres. */
  readonly distance: number | null;
  /** A machine's resistance or incline. */
  readonly level: number | null;
}

export interface SessionSet extends SetValues {
  readonly kind: SetKind;
  readonly done: boolean;
  /** When it was ticked done. */
  readonly doneAt: number | null;
}

export interface SessionExercise {
  /** Its place in this session (an id), so two of the same exercise stay apart. */
  readonly key: string;
  /** A catalogue's id (`bench-press`) or one's own exercise's record id. */
  readonly exercise: string;
  readonly sets: readonly SessionSet[];
  /** Its rest between sets in this session, in seconds; null: the exercise's own, else the settings'. */
  readonly rest: number | null;
  /** A word on it this time (« Siège un cran plus bas »). */
  readonly note: string;
}

/** What an activity done outside the weight room counts (`catalogue`'s `METRICS`). */
export interface SessionMetrics {
  /** Metres. */
  readonly distance?: number;
  /** Metres climbed. */
  readonly elevation?: number;
  readonly laps?: number;
  readonly rounds?: number;
}

export interface Session {
  readonly id: string;
  /** '' : named by its routine, else by its activity. */
  readonly title: string;
  /** `weights`, or an activity of the catalogue. */
  readonly activity: string;
  /** The routine it was started from. */
  readonly routineId: string | null;
  readonly startedAt: number;
  /** Null while it runs. */
  readonly endedAt: number | null;
  readonly exercises: readonly SessionExercise[];
  readonly metrics: SessionMetrics;
  /** How it felt, 1 (easy) to 5 (all out); null when not said. */
  readonly effort: number | null;
  readonly note: string;
  /** The Strava activity it was imported from (its id, digits), written by the server alone; null: done here. */
  readonly strava: string | null;
  readonly createdAt: number;
  readonly trashedAt: number | null;
  readonly deletedAt: number | null;
  readonly editedAt: number;
}

export const SESSION_LIMITS = {
  title: 120,
  note: 4000,
  exerciseNote: 500,
  exercises: 40,
  sets: 30,
  /** The session's `exercises` field, as JSON. */
  json: 60_000,
  metrics: 400,
  /** The longest a weight, a rep count, a time or a distance may be: past it, a typing slip. */
  weight: 2000,
  reps: 9999,
  seconds: 86_400,
  distance: 1_000_000,
  level: 999,
} as const;

/** How hard it felt: a five-step scale, as Garmin's and Strava's « perceived effort » simplified. */
export const EFFORTS = [1, 2, 3, 4, 5] as const;

export const EMPTY_VALUES: SetValues = { weight: null, reps: null, seconds: null, distance: null, level: null };

export const isLive = (session: Pick<Session, 'trashedAt' | 'deletedAt'>): boolean => session.deletedAt === null && session.trashedAt === null;

/** Still running: started and not ended, neither binned nor gone. */
export const isRunning = (session: Session): boolean => isLive(session) && session.endedAt === null;
