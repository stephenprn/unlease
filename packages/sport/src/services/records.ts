/**
 * Personal records, exercise by exercise, as Hevy and Strong keep them: the heaviest load, the best
 * estimated one-rep max, the most reps, the best set (weight × reps), the longest hold, the longest
 * distance. Warm-ups never count, nor help on an assisted machine. A session's new records are the
 * ones it beat over every session before it: the finish says them, the history marks them.
 */
import { t, tx } from '@unlease/core/i18n';
import type { Track } from '../data/catalogue';
import type { WeightUnit } from '../models/settings';
import { isLive, type Session } from '../models/session';
import { formatClockTime, formatDistance, formatWeight } from './units';

/**
 * A one-rep max estimated from a set, by Epley's formula (w × (1 + r / 30)), as Strong does; a single
 * rep is itself. Past 12 reps the estimate means little: none.
 */
export function oneRepMax(weight: number, reps: number): number | null {
  if (weight <= 0 || reps <= 0 || reps > 12) return null;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

export const RECORD_KINDS = ['weight', 'oneRm', 'reps', 'volume', 'seconds', 'distance'] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

export const RECORD_NAMES: Readonly<Record<RecordKind, string>> = {
  weight: tx('Heaviest'),
  oneRm: tx('Estimated 1RM'),
  reps: tx('Most reps'),
  volume: tx('Best set'),
  seconds: tx('Longest'),
  distance: tx('Farthest'),
};

/** What each track keeps records of. */
export const TRACK_RECORDS: Readonly<Record<Track, readonly RecordKind[]>> = {
  weight: ['weight', 'oneRm', 'volume', 'reps'],
  reps: ['reps', 'weight'],
  assisted: ['reps'],
  time: ['seconds', 'weight'],
  cardio: ['distance', 'seconds'],
};

export interface PersonalRecord {
  readonly kind: RecordKind;
  readonly value: number;
  /** The set's own numbers, to say it (« 80 kg × 5 »). */
  readonly weight: number | null;
  readonly reps: number | null;
  readonly sessionId: string;
  readonly at: number;
}

/** What a set is worth for a record of `kind`, or null when it says nothing of it. */
function valueOf(kind: RecordKind, track: Track, set: { readonly weight: number | null; readonly reps: number | null; readonly seconds: number | null; readonly distance: number | null }): number | null {
  const weight = track === 'assisted' ? null : set.weight;
  switch (kind) {
    case 'weight':
      return weight !== null && weight > 0 ? weight : null;
    case 'oneRm':
      return weight !== null && set.reps !== null ? oneRepMax(weight, set.reps) : null;
    case 'reps':
      return set.reps !== null && set.reps > 0 ? set.reps : null;
    case 'volume':
      return weight !== null && set.reps !== null && weight * set.reps > 0 ? weight * set.reps : null;
    case 'seconds':
      return set.seconds !== null && set.seconds > 0 ? set.seconds : null;
    case 'distance':
      return set.distance !== null && set.distance > 0 ? set.distance : null;
    default:
      return null;
  }
}

/** Each record of an exercise over the sessions given, the first set to reach it keeping it. */
export function exerciseRecords(sessions: readonly Session[], exercise: string, track: Track): PersonalRecord[] {
  const best = new Map<RecordKind, PersonalRecord>();
  const ordered = sessions.filter(isLive).sort((a, b) => a.startedAt - b.startedAt);
  for (const session of ordered) {
    for (const entry of session.exercises) {
      if (entry.exercise !== exercise) continue;
      for (const set of entry.sets) {
        if (!set.done || set.kind === 'warmup') continue;
        for (const kind of TRACK_RECORDS[track]) {
          const value = valueOf(kind, track, set);
          if (value === null) continue;
          const held = best.get(kind);
          if (!held || value > held.value) best.set(kind, { kind, value, weight: set.weight, reps: set.reps, sessionId: session.id, at: session.startedAt });
        }
      }
    }
  }
  return TRACK_RECORDS[track].map(kind => best.get(kind)).filter((record): record is PersonalRecord => record !== undefined);
}

export interface NewRecord extends PersonalRecord {
  readonly exercise: string;
}

/**
 * The records `session` set: for each exercise, what beat every session before it. An exercise done
 * for the first time sets none (a first time is no record).
 */
export function newRecords(session: Session, sessions: readonly Session[], trackOf: (exercise: string) => Track): NewRecord[] {
  const before = sessions.filter(other => other.id !== session.id && other.startedAt < session.startedAt);
  const out: NewRecord[] = [];
  const seen = new Set<string>();
  for (const entry of session.exercises) {
    if (seen.has(entry.exercise)) continue;
    seen.add(entry.exercise);
    const track = trackOf(entry.exercise);
    const earlier = exerciseRecords(before, entry.exercise, track);
    if (earlier.length === 0) continue;
    const now = exerciseRecords([session], entry.exercise, track);
    for (const record of now) {
      const held = earlier.find(old => old.kind === record.kind);
      if (held && record.value > held.value) out.push({ ...record, exercise: entry.exercise });
    }
  }
  return out;
}

/** A record said: « 80 kg × 5 », « 1RM 93 kg », « 15 reps », « 1:30 », « 5,2 km ». */
export function recordWords(record: PersonalRecord, unit: WeightUnit): string {
  switch (record.kind) {
    case 'weight':
    case 'volume':
      return record.reps !== null && record.weight !== null ? t('{weight} × {reps}', { weight: formatWeight(record.weight, unit), reps: record.reps }) : formatWeight(record.value, unit);
    case 'oneRm':
      return formatWeight(Math.round(record.value * 2) / 2, unit);
    case 'reps':
      return t('{reps} reps', { reps: record.value });
    case 'seconds':
      return formatClockTime(record.value);
    case 'distance':
      return formatDistance(record.value);
    default:
      return '';
  }
}
