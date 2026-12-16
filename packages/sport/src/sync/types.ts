/**
 * Sport's record types (sessions, routines, one's word on exercises, the settings every device
 * shares), declared to the suite's sync (`@unlease/core/sync/schema`) when this module loads: every
 * program that reads them imports it through `sync/entities`. Adding a field is safe; renaming or
 * removing one is a migration on every device.
 */
import { LINE_COLORS } from '@unlease/design/colors';
import { EMBLEMS } from '@unlease/design/emblems';
import { SPORT_EMBLEMS } from '@unlease/design/sportEmblems';
import { bool, defineRecordTypes, id, int, isObject, nullableId, nullableTime, oneOf, position, signed, smallJson, str, time, type Check } from '@unlease/core/sync/schema';
import { MUSCLES, TRACKS } from '../data/catalogue';
import { EXERCISE_LIMITS } from '../models/exercise';
import { ROUTINE_LIMITS } from '../models/routine';
import { SESSION_LIMITS, SET_KINDS } from '../models/session';
import { REST_RANGE, REST_SOUNDS, SOUND_OUTPUTS, SPORT_SETTINGS_DEFAULTS, STEP_RANGE, UNITS } from '../models/settings';

const isNumberOrNull = (value: unknown): boolean => value === undefined || value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0);

/** A set: its kind known, its numbers numbers or empty; keys a newer client adds pass on. */
const isSet = (value: unknown): boolean =>
  isObject(value) && (SET_KINDS as readonly unknown[]).includes(value.kind) && ['weight', 'reps', 'seconds', 'distance', 'level'].every(key => isNumberOrNull(value[key]));

/** A list of exercises with their sets (a session's as done, a routine's as aimed at), bounded whole. */
const exerciseList = (max: number, json: number): Check =>
  signed(value => {
    if (!Array.isArray(value) || value.length > max || !smallJson(json)(value)) return false;
    return value.every(entry => isObject(entry) && typeof entry.key === 'string' && id(entry.exercise) && Array.isArray(entry.sets) && entry.sets.length <= SESSION_LIMITS.sets && entry.sets.every(isSet));
  }, `sportExercises:${max}:${json}`);

const metrics: Check = signed(value => isObject(value) && smallJson(SESSION_LIMITS.metrics)(value) && Object.values(value).every(isNumberOrNull), `sportMetrics:${SESSION_LIMITS.metrics}`);
const nullableEffort: Check = signed(value => value === null || (Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5), 'effort?');
const nullableRest: Check = signed(value => value === null || (Number.isInteger(value) && (value as number) >= REST_RANGE.min && (value as number) <= REST_RANGE.max), `rest?:${REST_RANGE.min}:${REST_RANGE.max}`);
const nullableBase: Check = signed(value => value === null || id(value), 'base?');
/** A Strava activity's id: digits, as Strava's `id_str`. */
const nullableStrava: Check = signed(value => value === null || (typeof value === 'string' && /^[0-9]{1,20}$/.test(value)), 'strava?');
const nullableEquipment: Check = signed(value => value === null || id(value), 'equipment?');
const step: Check = int(STEP_RANGE.min, STEP_RANGE.max);

export const SPORT_RECORD_TYPES = defineRecordTypes({
  sportSession: {
    app: 'sport',
    fields: {
      title: str(SESSION_LIMITS.title),
      // An activity this build does not know (a newer client's) passes, and reads as « Autre activité ».
      activity: id,
      routineId: nullableId,
      startedAt: time,
      endedAt: nullableTime,
      exercises: exerciseList(SESSION_LIMITS.exercises, SESSION_LIMITS.json),
      metrics,
      effort: nullableEffort,
      note: str(SESSION_LIMITS.note),
      // Written by the server's import from Strava (`server/src/apps/sport/strava`), never by a device.
      strava: nullableStrava,
      createdAt: time,
      trashedAt: nullableTime,
      deletedAt: nullableTime,
    },
    merged: { note: { limit: SESSION_LIMITS.note } },
    defaults: { metrics: {}, effort: null, note: '', routineId: null, strava: null },
  },
  sportRoutine: {
    app: 'sport',
    fields: {
      title: str(ROUTINE_LIMITS.title),
      art: oneOf([...SPORT_EMBLEMS, ...EMBLEMS]),
      color: oneOf(LINE_COLORS),
      exercises: exerciseList(ROUTINE_LIMITS.exercises, ROUTINE_LIMITS.json),
      position,
      createdAt: time,
      trashedAt: nullableTime,
      deletedAt: nullableTime,
    },
  },
  sportExercise: {
    app: 'sport',
    fields: {
      base: nullableBase,
      name: str(EXERCISE_LIMITS.name),
      muscle: oneOf(MUSCLES),
      equipment: nullableEquipment,
      track: oneOf(TRACKS),
      rest: nullableRest,
      setting: str(EXERCISE_LIMITS.setting),
      hidden: bool,
      createdAt: time,
      deletedAt: nullableTime,
    },
    defaults: { rest: null, setting: '', hidden: false },
  },
  sportSettings: {
    app: 'sport',
    fields: {
      unit: oneOf(UNITS),
      rest: int(REST_RANGE.min, REST_RANGE.max),
      autoRest: bool,
      flashFor: step,
      vibrateFor: step,
      soundFor: step,
      output: oneOf(SOUND_OUTPUTS),
      sound: oneOf(REST_SOUNDS),
    },
    defaults: { ...SPORT_SETTINGS_DEFAULTS },
  },
});

export type SportRecordType = keyof typeof SPORT_RECORD_TYPES;

export const SPORT_TYPES = Object.keys(SPORT_RECORD_TYPES) as readonly SportRecordType[];

/** One of Sport's own types: a store may also hold another app's records. */
export function isSportType(value: string): value is SportRecordType {
  return Object.hasOwn(SPORT_RECORD_TYPES, value);
}
