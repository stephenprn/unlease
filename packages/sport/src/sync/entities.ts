/**
 * Sport's records (sessions, routines, one's exercises, its settings) to and from their entities. A
 * record may be partial (a field added later, a list a newer client wrote more into): reading fills
 * in defaults, keeps what it can of a list and never throws.
 */
import { editedAt, type Fields, type SyncRecord } from '@unlease/core/sync/record';
import { isLineColor } from '@unlease/design/colors';
import { isEmblem } from '@unlease/design/emblems';
import { isSportEmblem } from '@unlease/design/sportEmblems';
import { isMuscle, isTrack, METRICS, type SportArt } from '../data/catalogue';
import { EXERCISE_LIMITS, type ExerciseRecord } from '../models/exercise';
import type { Routine, RoutineExercise, RoutineSet } from '../models/routine';
import { ROUTINE_LIMITS } from '../models/routine';
import { SESSION_LIMITS, SET_KINDS, type Session, type SessionExercise, type SessionMetrics, type SessionSet, type SetKind, type SetValues } from '../models/session';
import { REST_RANGE, REST_SOUNDS, SOUND_OUTPUTS, SPORT_SETTINGS_DEFAULTS, STEP_RANGE, UNITS, type RestSound, type SoundOutput, type SportSettings, type WeightUnit } from '../models/settings';
// Declares Sport's record types to the sync before any record is read.
import './types';

const asString = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);
const asTime = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const asNullableTime = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const asId = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A number within [0, max], or null. */
const amount = (value: unknown, max: number): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? value : null);

const LIMIT_OF = { weight: SESSION_LIMITS.weight, reps: SESSION_LIMITS.reps, seconds: SESSION_LIMITS.seconds, distance: SESSION_LIMITS.distance, level: SESSION_LIMITS.level } as const;

function readValues(raw: Record<string, unknown>): SetValues {
  return {
    weight: amount(raw.weight, LIMIT_OF.weight),
    reps: amount(raw.reps, LIMIT_OF.reps),
    seconds: amount(raw.seconds, LIMIT_OF.seconds),
    distance: amount(raw.distance, LIMIT_OF.distance),
    level: amount(raw.level, LIMIT_OF.level),
  };
}

const readKind = (value: unknown): SetKind => ((SET_KINDS as readonly unknown[]).includes(value) ? (value as SetKind) : 'work');

/** A set's numbers as stored: the empty ones left out, so a session stays small. */
function valuesFields(values: SetValues): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of ['weight', 'reps', 'seconds', 'distance', 'level'] as const) {
    const value = values[key];
    if (value !== null) out[key] = Math.round(value * 1000) / 1000;
  }
  return out;
}

function readRest(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= REST_RANGE.min && value <= REST_RANGE.max ? value : null;
}

function readSessionExercises(value: unknown): SessionExercise[] {
  if (!Array.isArray(value)) return [];
  const out: SessionExercise[] = [];
  for (const raw of value) {
    if (out.length >= SESSION_LIMITS.exercises) break;
    if (!isObject(raw) || !asId(raw.exercise)) continue;
    const sets: SessionSet[] = [];
    for (const set of Array.isArray(raw.sets) ? raw.sets : []) {
      if (sets.length >= SESSION_LIMITS.sets || !isObject(set)) continue;
      sets.push({ kind: readKind(set.kind), ...readValues(set), done: set.done === true, doneAt: asNullableTime(set.doneAt) });
    }
    out.push({ key: asString(raw.key) || `${out.length}`, exercise: raw.exercise as string, sets, rest: readRest(raw.rest), note: asString(raw.note).slice(0, SESSION_LIMITS.exerciseNote) });
  }
  return out;
}

/** A session's exercises as they are stored. */
export function sessionExercisesFields(exercises: readonly SessionExercise[]): unknown[] {
  return exercises.slice(0, SESSION_LIMITS.exercises).map(entry => ({
    key: entry.key,
    exercise: entry.exercise,
    sets: entry.sets.slice(0, SESSION_LIMITS.sets).map(set => ({ kind: set.kind, ...valuesFields(set), ...(set.done ? { done: true } : {}), ...(set.doneAt !== null ? { doneAt: set.doneAt } : {}) })),
    ...(entry.rest !== null ? { rest: entry.rest } : {}),
    ...(entry.note ? { note: entry.note.slice(0, SESSION_LIMITS.exerciseNote) } : {}),
  }));
}

function readMetrics(value: unknown): SessionMetrics {
  if (!isObject(value)) return {};
  const out: Record<string, number> = {};
  for (const key of METRICS) {
    const read = amount(value[key], SESSION_LIMITS.distance);
    if (read !== null) out[key] = read;
  }
  return out;
}

export function sessionFromRecord(record: SyncRecord): Session {
  const f = record.fields;
  const effort = typeof f.effort === 'number' && Number.isInteger(f.effort) && f.effort >= 1 && f.effort <= 5 ? f.effort : null;
  return {
    id: record.id,
    title: asString(f.title),
    activity: asId(f.activity) ?? 'weights',
    routineId: asId(f.routineId),
    startedAt: asTime(f.startedAt),
    endedAt: asNullableTime(f.endedAt),
    exercises: readSessionExercises(f.exercises),
    metrics: readMetrics(f.metrics),
    effort,
    note: asString(f.note),
    strava: typeof f.strava === 'string' && /^[0-9]{1,20}$/.test(f.strava) ? f.strava : null,
    createdAt: asTime(f.createdAt),
    trashedAt: asNullableTime(f.trashedAt),
    deletedAt: asNullableTime(f.deletedAt),
    editedAt: editedAt(record),
  };
}

/** A new session's synced fields, whole. */
export function sessionFields(session: Omit<Session, 'id' | 'editedAt'>): Fields {
  return {
    title: session.title,
    activity: session.activity,
    routineId: session.routineId,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    exercises: sessionExercisesFields(session.exercises),
    metrics: metricsFields(session.metrics),
    effort: session.effort,
    note: session.note,
    strava: session.strava,
    createdAt: session.createdAt,
    trashedAt: session.trashedAt,
    deletedAt: session.deletedAt,
  };
}

export function metricsFields(metrics: SessionMetrics): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of METRICS) {
    const value = metrics[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) out[key] = Math.round(value * 100) / 100;
  }
  return out;
}

const readArt = (value: unknown): SportArt => (isSportEmblem(value) || isEmblem(value) ? value : 'haltere');

function readRoutineExercises(value: unknown): RoutineExercise[] {
  if (!Array.isArray(value)) return [];
  const out: RoutineExercise[] = [];
  for (const raw of value) {
    if (out.length >= ROUTINE_LIMITS.exercises) break;
    if (!isObject(raw) || !asId(raw.exercise)) continue;
    const sets: RoutineSet[] = [];
    for (const set of Array.isArray(raw.sets) ? raw.sets : []) {
      if (sets.length >= ROUTINE_LIMITS.sets || !isObject(set)) continue;
      sets.push({ kind: readKind(set.kind), ...readValues(set) });
    }
    out.push({ key: asString(raw.key) || `${out.length}`, exercise: raw.exercise as string, sets, rest: readRest(raw.rest) });
  }
  return out;
}

export function routineExercisesFields(exercises: readonly RoutineExercise[]): unknown[] {
  return exercises.slice(0, ROUTINE_LIMITS.exercises).map(entry => ({
    key: entry.key,
    exercise: entry.exercise,
    sets: entry.sets.slice(0, ROUTINE_LIMITS.sets).map(set => ({ kind: set.kind, ...valuesFields(set) })),
    ...(entry.rest !== null ? { rest: entry.rest } : {}),
  }));
}

export function routineFromRecord(record: SyncRecord): Routine {
  const f = record.fields;
  return {
    id: record.id,
    title: asString(f.title),
    art: readArt(f.art),
    color: isLineColor(f.color) ? f.color : 'orange',
    exercises: readRoutineExercises(f.exercises),
    position: asString(f.position, 'a0') || 'a0',
    createdAt: asTime(f.createdAt),
    trashedAt: asNullableTime(f.trashedAt),
    deletedAt: asNullableTime(f.deletedAt),
    editedAt: editedAt(record),
  };
}

export function routineFields(routine: Omit<Routine, 'id' | 'editedAt'>): Fields {
  return {
    title: routine.title,
    art: routine.art,
    color: routine.color,
    exercises: routineExercisesFields(routine.exercises),
    position: routine.position,
    createdAt: routine.createdAt,
    trashedAt: routine.trashedAt,
    deletedAt: routine.deletedAt,
  };
}

export function exerciseRecordFromRecord(record: SyncRecord): ExerciseRecord {
  const f = record.fields;
  return {
    id: record.id,
    base: asId(f.base),
    name: asString(f.name).slice(0, EXERCISE_LIMITS.name),
    muscle: isMuscle(f.muscle) ? f.muscle : 'full',
    equipment: asId(f.equipment),
    track: isTrack(f.track) ? f.track : 'weight',
    rest: readRest(f.rest),
    setting: asString(f.setting).slice(0, EXERCISE_LIMITS.setting),
    hidden: f.hidden === true,
    createdAt: asTime(f.createdAt),
    deletedAt: asNullableTime(f.deletedAt),
    editedAt: editedAt(record),
  };
}

export function exerciseRecordFields(exercise: Omit<ExerciseRecord, 'id' | 'editedAt'>): Fields {
  return {
    base: exercise.base,
    name: exercise.name,
    muscle: exercise.muscle,
    equipment: exercise.equipment,
    track: exercise.track,
    rest: exercise.rest,
    setting: exercise.setting,
    hidden: exercise.hidden,
    createdAt: exercise.createdAt,
    deletedAt: exercise.deletedAt,
  };
}

const clampStep = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isInteger(value) ? Math.min(STEP_RANGE.max, Math.max(STEP_RANGE.min, value)) : fallback;

export function sportSettingsFromRecord(record: SyncRecord | undefined): SportSettings {
  const f = record?.fields ?? {};
  const d = SPORT_SETTINGS_DEFAULTS;
  return {
    unit: (UNITS as readonly unknown[]).includes(f.unit) ? (f.unit as WeightUnit) : d.unit,
    rest: readRest(f.rest) ?? d.rest,
    autoRest: typeof f.autoRest === 'boolean' ? f.autoRest : d.autoRest,
    flashFor: clampStep(f.flashFor, d.flashFor),
    vibrateFor: clampStep(f.vibrateFor, d.vibrateFor),
    soundFor: clampStep(f.soundFor, d.soundFor),
    output: (SOUND_OUTPUTS as readonly unknown[]).includes(f.output) ? (f.output as SoundOutput) : d.output,
    sound: (REST_SOUNDS as readonly unknown[]).includes(f.sound) ? (f.sound as RestSound) : d.sound,
  };
}
