/**
 * Every change the person makes in Sport on the phone, as the web's (`web/sport/src/app/store/actions.ts`): each one `writeLocal` batch (one clock tick, pending,
 * synced), built by Sport's package (`services/session`, `routines`) so the phone writes the same;
 * those that can be taken back return their undo. A session's note is typed text (`saveSessionNote`).
 * Never mutate records another way.
 */
import { erasedCount } from '@unlease/core/services/erase';
import { createId } from '@unlease/core/services/ids';
import type { Fields } from '@unlease/core/sync/record';
import { mergeField } from '@unlease/core/sync/textMerge';
import { positionBetween } from '@unlease/core/services/fractionalIndex';
import type { Muscle, Track } from '@unlease/sport/data/catalogue';
import { EXERCISE_TYPE, exerciseRecordId, type ExerciseRecord } from '@unlease/sport/models/exercise';
import { ROUTINE_TYPE, type Routine } from '@unlease/sport/models/routine';
import { SESSION_TYPE, type Session, type SessionMetrics } from '@unlease/sport/models/session';
import { SPORT_SETTINGS_ID, SPORT_SETTINGS_TYPE, type SportSettings } from '@unlease/sport/models/settings';
import { eraseChanges } from '@unlease/sport/services/erase';
import { exerciseOf } from '@unlease/sport/services/exercises';
import { lastPerformance, previousSet } from '@unlease/sport/services/previous';
import { exercisesFromSession, freshLook, routinePatch } from '@unlease/sport/services/routines';
import { finishSession, newSession, restFor, sessionPatch, tickSet as tickSetIn } from '@unlease/sport/services/session';
import { exerciseRecordFields, routineFields, sessionFields } from '@unlease/sport/sync/entities';

import { bookNow, getRecord, useLibraryStore, writeLocal, type LocalChange } from './libraryStore';
import { beginRest, endRest } from './rest';

export type Undo = () => void;

const state = () => useLibraryStore.getState();
const book = bookNow;
const sessionList = (s: ReturnType<typeof state>) => Object.values(s.sessions);
const routineList = (s: ReturnType<typeof state>) => Object.values(s.routines);
const exerciseRecordList = (s: ReturnType<typeof state>) => Object.values(s.exercises);

/** Exactly these fields of these records back to what they were. */
function undoFor(changes: readonly LocalChange[]): Undo {
  const previous: LocalChange[] = changes.map(change => {
    const record = getRecord(change.type, change.id);
    const patch: Fields = {};
    for (const field of Object.keys(change.patch)) patch[field] = record?.fields[field] ?? null;
    return { type: change.type, id: change.id, patch };
  });
  return () => writeLocal(previous);
}

function write(changes: readonly LocalChange[], now: number = Date.now()): Undo {
  if (changes.length === 0) return () => undefined;
  const undo = undoFor(changes);
  writeLocal(changes, now);
  return undo;
}

// ── sessions ───────────────────────────────────────────────────────────────

/** A session started now, from a routine or for an activity (the weight room by default); its id. */
export function startSession(options: { readonly routineId?: string | null; readonly activity?: string } = {}, now: number = Date.now()): string {
  const routine = options.routineId ? (state().routines[options.routineId] ?? null) : null;
  const made = newSession({ routine, ...(options.activity ? { activity: options.activity } : {}), now, key: () => createId(now), history: sessionList(state()) });
  const id = createId(now);
  writeLocal([{ type: SESSION_TYPE, id, patch: sessionFields(made) }], now);
  return id;
}

/** A session changed by one of the package's builders, the fields that changed written. */
export function changeSession(id: string, change: (session: Session) => Session, now: number = Date.now()): Undo {
  const before = state().sessions[id];
  if (!before) return () => undefined;
  const after = change(before);
  const patch = sessionPatch(before, after);
  return Object.keys(patch).length > 0 ? write([{ type: SESSION_TYPE, id, patch }], now) : () => undefined;
}

/**
 * A set ticked done, or undone: ticked with its main number empty, it takes last time's. Ticked
 * done, the rest starts when the settings say so; undone, a rest after it stops.
 */
export function toggleSet(sessionId: string, key: string, index: number, now: number = Date.now()): void {
  const session = state().sessions[sessionId];
  const entry = session?.exercises.find(each => each.key === key);
  const set = entry?.sets[index];
  if (!session || !entry || !set) return;
  const last = lastPerformance(sessionList(state()), entry.exercise, { before: session.startedAt, except: session.id });
  changeSession(sessionId, current => tickSetIn(current, key, index, now, previousSet(last, entry.sets, index)), now);
  if (set.done) {
    endRest(sessionId, key, index);
    return;
  }
  const settings = state().settings;
  if (settings.autoRest && session.endedAt === null) beginRest(sessionId, key, index, restFor(entry, exerciseOf(book(), entry.exercise), settings), now);
}

/** The session over now, its undone sets taken out; the rest stops. */
export function finish(id: string, now: number = Date.now()): void {
  endRest(id);
  changeSession(id, session => finishSession(session, now), now);
}

/** An activity's numbers once it is over (its distance, laps…). */
export function setMetrics(id: string, metrics: SessionMetrics): void {
  changeSession(id, session => ({ ...session, metrics }));
}

export function setEffort(id: string, effort: number | null): void {
  changeSession(id, session => ({ ...session, effort }));
}

export function renameSession(id: string, title: string): void {
  changeSession(id, session => ({ ...session, title: title.slice(0, 120) }));
}

/** When it began and ended, corrected after (a session logged late). */
export function setTimes(id: string, startedAt: number, endedAt: number | null): void {
  changeSession(id, session => ({ ...session, startedAt, endedAt: endedAt === null ? null : Math.max(endedAt, startedAt) }));
}

/** Its note as typed (`since`: as the field last saved or showed it), an edit from elsewhere merged in. What is stored now. */
export function saveSessionNote(id: string, since: string | null, typed: string): string {
  const record = getRecord(SESSION_TYPE, id);
  if (!record) return typed;
  const stored = typeof record.fields.note === 'string' ? record.fields.note : '';
  const next = since === null || stored === since || stored === typed ? typed : mergeField(SESSION_TYPE, 'note', since, typed, stored, false);
  if (next !== stored) writeLocal([{ type: SESSION_TYPE, id, patch: { note: next } }]);
  return next;
}

/** To the bin (a session started by mistake, or one not wanted): its undo. */
export function trashSession(id: string, now: number = Date.now()): Undo {
  endRest(id);
  return write([{ type: SESSION_TYPE, id, patch: { trashedAt: now } }], now);
}

export function restoreSession(id: string): void {
  write([{ type: SESSION_TYPE, id, patch: { trashedAt: null } }]);
}

// ── routines ───────────────────────────────────────────────────────────────

/** A new routine, at the end, wearing a look no other wears yet; from a session's exercises when given. Its id. */
export function createRoutine(title: string, fromSession?: Session | null, now: number = Date.now()): string {
  const live = routineList(state()).filter(routine => routine.deletedAt === null && routine.trashedAt === null);
  const last = [...live].sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0)).pop();
  const { art, color } = freshLook(live);
  const id = createId(now);
  const exercises = fromSession ? exercisesFromSession(fromSession, () => createId(now)) : [];
  const routine: Omit<Routine, 'id' | 'editedAt'> = { title: title.slice(0, 120), art, color, exercises, position: positionBetween(last?.position ?? null, null), createdAt: now, trashedAt: null, deletedAt: null };
  writeLocal([{ type: ROUTINE_TYPE, id, patch: routineFields(routine) }], now);
  return id;
}

export function changeRoutine(id: string, change: (routine: Routine) => Routine, now: number = Date.now()): Undo {
  const before = state().routines[id];
  if (!before) return () => undefined;
  const patch = routinePatch(before, change(before));
  return Object.keys(patch).length > 0 ? write([{ type: ROUTINE_TYPE, id, patch }], now) : () => undefined;
}

export function trashRoutine(id: string, now: number = Date.now()): Undo {
  return write([{ type: ROUTINE_TYPE, id, patch: { trashedAt: now } }], now);
}

export function restoreRoutine(id: string): void {
  write([{ type: ROUTINE_TYPE, id, patch: { trashedAt: null } }]);
}

// ── exercises ──────────────────────────────────────────────────────────────

/** An exercise of one's own; its id. */
export function createExercise(draft: { readonly name: string; readonly muscle: Muscle; readonly equipment: string | null; readonly track: Track }, now: number = Date.now()): string {
  const id = createId(now);
  const fields: Omit<ExerciseRecord, 'id' | 'editedAt'> = { base: null, name: draft.name.trim().slice(0, 80), muscle: draft.muscle, equipment: draft.equipment, track: draft.track, rest: null, setting: '', hidden: false, createdAt: now, deletedAt: null };
  writeLocal([{ type: EXERCISE_TYPE, id, patch: exerciseRecordFields(fields) }], now);
  return id;
}

/**
 * What one keeps of an exercise: its rest, its machine's setting, hidden from the picker. A
 * catalogue's exercise gets its record (one id on every device) the first time.
 */
export function keepOnExercise(exerciseId: string, patch: Partial<Pick<ExerciseRecord, 'rest' | 'setting' | 'hidden' | 'name'>>, now: number = Date.now()): void {
  const own = state().exercises[exerciseId];
  if (own && own.base === null) {
    writeLocal([{ type: EXERCISE_TYPE, id: exerciseId, patch: { ...patch } }], now);
    return;
  }
  const id = exerciseRecordId(exerciseId);
  if (state().exercises[id]) {
    writeLocal([{ type: EXERCISE_TYPE, id, patch: { ...patch } }], now);
    return;
  }
  const exercise = exerciseOf(book(), exerciseId);
  const fields: Omit<ExerciseRecord, 'id' | 'editedAt'> = { base: exerciseId, name: '', muscle: exercise.muscle, equipment: exercise.equipment[0] ?? null, track: exercise.track, rest: exercise.rest, setting: exercise.setting, hidden: exercise.hidden, createdAt: now, deletedAt: null };
  writeLocal([{ type: EXERCISE_TYPE, id, patch: { ...exerciseRecordFields(fields), ...patch } }], now);
}

// ── settings, the bin, erasing ─────────────────────────────────────────────

export function setSportSettings(patch: Partial<SportSettings>): void {
  writeLocal([{ type: SPORT_SETTINGS_TYPE, id: SPORT_SETTINGS_ID, patch: { ...patch } }]);
}

/** Everything in the bin, gone for good: tombstones (an offline device would bring a removed record back). */
export function emptyBin(now: number = Date.now()): number {
  const changes: LocalChange[] = [
    ...sessionList(state())
      .filter(session => session.trashedAt !== null && session.deletedAt === null)
      .map(session => ({ type: SESSION_TYPE, id: session.id, patch: { deletedAt: now } })),
    ...routineList(state())
      .filter(routine => routine.trashedAt !== null && routine.deletedAt === null)
      .map(routine => ({ type: ROUTINE_TYPE, id: routine.id, patch: { deletedAt: now } })),
  ];
  if (changes.length > 0) writeLocal(changes, now);
  return changes.length;
}

export function eraseSport(chosen: ReadonlySet<string>, now: number = Date.now()): number {
  const changes = eraseChanges(sessionList(state()), routineList(state()), exerciseRecordList(state()), chosen, now);
  if (chosen.has('sessions')) endRest();
  if (changes.length > 0) writeLocal(changes, now);
  return erasedCount(changes);
}

/** A session or a routine in the bin, gone for good: a tombstone. */
export function deleteForGood(id: string, now: number = Date.now()): void {
  const type = state().routines[id] ? ROUTINE_TYPE : SESSION_TYPE;
  writeLocal([{ type, id, patch: { deletedAt: now } }], now);
}
