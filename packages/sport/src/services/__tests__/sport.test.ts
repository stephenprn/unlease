import { beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '@unlease/core/i18n';
import type { SyncRecord } from '@unlease/core/sync/record';
import { EXERCISES, EQUIPMENT, ACTIVITIES, activityOf } from '../../data/catalogue';
import type { Routine } from '../../models/routine';
import type { Session, SessionSet } from '../../models/session';
import { SPORT_SETTINGS_DEFAULTS } from '../../models/settings';
import { exerciseRecordFields, exerciseRecordFromRecord, routineFields, routineFromRecord, sessionFields, sessionFromRecord, sportSettingsFromRecord } from '../../sync/entities';
import { isValidField } from '@unlease/core/sync/schema';
import { exerciseBook, exerciseOf, searchExercises, byMuscle } from '../exercises';
import { addExercise, addSet, currentStep, finishSession, newSession, removeSet, sessionPatch, sessionTotals, stepAfter, tickSet, undoneSets, updateSet } from '../session';
import { lastPerformance, previousSet } from '../previous';
import { exerciseRecords, newRecords, oneRepMax, recordWords } from '../records';
import { chartLayout, exerciseSeries, weeklyTotals } from '../progress';
import { alertAt, alertPlan, restLeft, shiftRest, startRest } from '../rest';
import { sessionsByWeek, sessionFacts, runningSession } from '../history';
import { addRoutineExercise, exercisesFromSession, freshLook, setCount, setTargets } from '../routines';
import { formatClockTime, formatDistance, formatLength, formatPace, formatWeight, fromKg, readDuration, readTyped, toKg } from '../units';
import { sessionsIn } from '../agenda';
import { exerciseRecordId } from '../../models/exercise';

const T0 = Date.UTC(2026, 11, 14, 17, 0);
const MIN = 60_000;
const DAY = 86_400_000;

let n = 0;
const key = (): string => `k${++n}`;
/** Spaces as typed: the no-break ones the language puts between a number and its unit made plain. */
const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');

const record = (type: string, id: string, fields: Record<string, unknown>): SyncRecord => ({ type, id, fields, clocks: {} }) as unknown as SyncRecord;

const done = (weight: number | null, reps: number | null, at = T0, kind: SessionSet['kind'] = 'work'): SessionSet => ({ kind, weight, reps, seconds: null, distance: null, level: null, done: true, doneAt: at });

function session(id: string, startedAt: number, exercises: Session['exercises'], extra: Partial<Session> = {}): Session {
  return { id, title: '', activity: 'weights', routineId: null, startedAt, endedAt: startedAt + 50 * MIN, exercises, metrics: {}, effort: null, note: '', strava: null, createdAt: startedAt, trashedAt: null, deletedAt: null, editedAt: startedAt, ...extra };
}

const routine: Routine = {
  id: 'r1',
  title: 'Haut du corps',
  art: 'haltere',
  color: 'orange',
  exercises: [
    { key: 'a', exercise: 'bench-press', sets: [{ kind: 'warmup', weight: 20, reps: 10, seconds: null, distance: null, level: null }, ...Array.from({ length: 3 }, () => ({ kind: 'work' as const, weight: null, reps: 10, seconds: null, distance: null, level: null }))], rest: 120 },
    { key: 'b', exercise: 'lat-pulldown', sets: [{ kind: 'work', weight: 45, reps: 12, seconds: null, distance: null, level: null }], rest: null },
  ],
  position: 'a0',
  createdAt: T0,
  trashedAt: null,
  deletedAt: null,
  editedAt: T0,
};

beforeEach(() => {
  setLocale('fr');
  n = 0;
});

describe('the catalogue', () => {
  it('names every exercise, machine and activity in French, each id once, each exercise on known equipment', () => {
    const ids = new Set(EXERCISES.map(exercise => exercise.id));
    expect(ids.size).toBe(EXERCISES.length);
    const gear = new Set(EQUIPMENT.map(item => item.id));
    for (const exercise of EXERCISES) for (const id of exercise.equipment) expect(gear.has(id), `${exercise.id} on ${id}`).toBe(true);
    const book = exerciseBook([]);
    expect(exerciseOf(book, 'leg-press').name).toBe('Presse à cuisses');
    expect(exerciseOf(book, 'lat-pulldown').name).toBe('Tirage vertical');
    expect(activityOf('running').name).toBe('Running');
    expect(activityOf('a-newer-sport').id).toBe('other');
    expect(ACTIVITIES[0]!.id).toBe('weights');
  });

  it('finds an exercise by its French or English name, its machine or its muscle, accents or not', () => {
    const book = exerciseBook([]);
    expect(searchExercises(book, 'developpe couche')[0]!.id).toBe('bench-press');
    expect(searchExercises(book, 'bench press')[0]!.id).toBe('bench-press');
    expect(searchExercises(book, 'poulie haute').map(exercise => exercise.id)).toContain('lat-pulldown');
    expect(searchExercises(book, 'mollets').every(exercise => exercise.muscle === 'calves')).toBe(true);
    expect(byMuscle(book.shown)[0]!.name).toBe('Pectoraux');
  });

  it('lays one’s own word over a catalogue exercise, and keeps one’s own exercises', () => {
    const kept = record('sportExercise', exerciseRecordId('leg-press'), { ...exerciseRecordFields({ base: 'leg-press', name: '', muscle: 'quads', equipment: 'leg-press', track: 'weight', rest: 150, setting: 'Siège 4', hidden: false, createdAt: T0, deletedAt: null }) });
    const own = record('sportExercise', 'own1', exerciseRecordFields({ base: null, name: 'Presse à mollets de la salle', muscle: 'calves', equipment: null, track: 'weight', rest: null, setting: '', hidden: false, createdAt: T0, deletedAt: null }));
    const hidden = record('sportExercise', exerciseRecordId('burpee'), exerciseRecordFields({ base: 'burpee', name: '', muscle: 'full', equipment: null, track: 'reps', rest: null, setting: '', hidden: true, createdAt: T0, deletedAt: null }));
    const book = exerciseBook([kept, own, hidden].map(exerciseRecordFromRecord));
    expect(exerciseOf(book, 'leg-press')).toMatchObject({ rest: 150, setting: 'Siège 4' });
    expect(exerciseOf(book, 'own1')).toMatchObject({ name: 'Presse à mollets de la salle', custom: true });
    expect(book.shown.some(exercise => exercise.id === 'burpee')).toBe(false);
    expect(exerciseOf(book, 'gone').name).toBe('Exercice supprimé');
  });
});

describe('a session', () => {
  it('is laid out from a routine, a weight it leaves open taken from last time’s set at the same place', () => {
    const before = session('s0', T0 - 7 * DAY, [{ key: 'x', exercise: 'bench-press', sets: [done(20, 10, T0, 'warmup'), done(60, 10), done(62.5, 8), done(62.5, 7)], rest: null, note: '' }]);
    const started = newSession({ routine, now: T0, key, history: [before] });
    expect(started).toMatchObject({ activity: 'weights', routineId: 'r1', startedAt: T0, endedAt: null });
    const bench = started.exercises[0]!;
    expect(bench.sets.map(set => [set.kind, set.weight, set.reps, set.done])).toEqual([
      ['warmup', 20, 10, false],
      ['work', 60, 10, false],
      ['work', 62.5, 10, false],
      ['work', 62.5, 10, false],
    ]);
    expect(bench.rest).toBe(120);
    expect(started.exercises[1]!.sets[0]).toMatchObject({ weight: 45, reps: 12 });
  });

  it('adds an exercise with last time’s sets, a set copying the one before, and ticks a set with last time’s numbers when left empty', () => {
    const before = session('s0', T0 - DAY, [{ key: 'x', exercise: 'leg-press', sets: [done(100, 12), done(110, 10)], rest: null, note: '' }]);
    let current = { ...newSession({ now: T0, key }), id: 's1', editedAt: T0 } as Session;
    current = addExercise(current, 'leg-press', [before], 'e1');
    expect(current.exercises[0]!.sets.map(set => [set.weight, set.reps, set.done])).toEqual([
      [100, 12, false],
      [110, 10, false],
    ]);
    current = addSet(current, 'e1');
    expect(current.exercises[0]!.sets[2]).toMatchObject({ weight: 110, reps: 10, done: false });
    current = updateSet(current, 'e1', 0, { weight: 102.5, reps: -3 });
    expect(current.exercises[0]!.sets[0]).toMatchObject({ weight: 102.5, reps: 0 });
    current = updateSet(current, 'e1', 1, { reps: null });
    const last = lastPerformance([before], 'leg-press', { before: T0 });
    current = tickSet(current, 'e1', 1, T0 + MIN, previousSet(last, current.exercises[0]!.sets, 1));
    expect(current.exercises[0]!.sets[1]).toMatchObject({ weight: 110, reps: 10, done: true, doneAt: T0 + MIN });
    expect(currentStep(current)).toEqual({ key: 'e1', index: 0 });
    expect(stepAfter(current, { key: 'e1', index: 0 })).toEqual({ key: 'e1', index: 2 });
    current = removeSet(current, 'e1', 2);
    expect(current.exercises[0]!.sets).toHaveLength(2);
    expect(undoneSets(current)).toBe(1);
  });

  it('finishes with the undone sets taken out, and writes only what changed', () => {
    const running = session('s1', T0, [
      { key: 'a', exercise: 'bench-press', sets: [done(60, 10), { ...done(60, 10), done: false, doneAt: null }], rest: null, note: '' },
      { key: 'b', exercise: 'plank', sets: [{ ...done(null, null), seconds: 60, done: false, doneAt: null }], rest: null, note: '' },
    ], { endedAt: null });
    const over = finishSession(running, T0 + 45 * MIN);
    expect(over.endedAt).toBe(T0 + 45 * MIN);
    expect(over.exercises).toHaveLength(1);
    expect(over.exercises[0]!.sets).toHaveLength(1);
    const patch = sessionPatch(running, over);
    expect(Object.keys(patch).sort()).toEqual(['endedAt', 'exercises']);
    expect(isValidField('sportSession', 'exercises', patch.exercises)).toBe(true);
    const book = exerciseBook([]);
    expect(sessionTotals(over, book, T0)).toMatchObject({ sets: 1, exercises: 1, volume: 600, seconds: 45 * 60 });
  });

  it('round-trips through its record, small: empty numbers left out', () => {
    const s = session('s1', T0, [{ key: 'a', exercise: 'treadmill-run', sets: [{ kind: 'work', weight: null, reps: null, seconds: 1200, distance: 3000, level: 8, done: true, doneAt: T0 }], rest: 60, note: 'Inclinaison 2' }], { metrics: { distance: 5000 } });
    const { id: _id, editedAt: _at, ...rest } = s;
    const fields = sessionFields(rest);
    expect(fields.exercises).toEqual([{ key: 'a', exercise: 'treadmill-run', sets: [{ kind: 'work', seconds: 1200, distance: 3000, level: 8, done: true, doneAt: T0 }], rest: 60, note: 'Inclinaison 2' }]);
    for (const [field, value] of Object.entries(fields)) expect(isValidField('sportSession', field, value), field).toBe(true);
    const back = sessionFromRecord(record('sportSession', 's1', fields));
    expect(back.exercises).toEqual(s.exercises);
    expect(back.metrics).toEqual({ distance: 5000 });
    // A set of a kind a newer client wrote, a junk field: read as a working set, the field left.
    const odd = sessionFromRecord(record('sportSession', 's2', { exercises: [{ key: 'z', exercise: 'dip', sets: [{ kind: 'cluster', reps: 8 }, 'junk'] }], activity: 'padel' }));
    expect(odd.exercises[0]!.sets).toEqual([{ kind: 'work', weight: null, reps: 8, seconds: null, distance: null, level: null, done: false, doneAt: null }]);
    expect(odd.activity).toBe('padel');
    expect(isValidField('sportSession', 'exercises', [{ key: 'z', exercise: 'dip', sets: [{ kind: 'cluster' }] }])).toBe(false);
    expect(isValidField('sportSession', 'exercises', [{ key: 'z', exercise: 'dip', sets: [{ kind: 'work', weight: -1 }] }])).toBe(false);
  });

  it('reads settings with their defaults, a step kept within its range', () => {
    expect(sportSettingsFromRecord(undefined)).toEqual(SPORT_SETTINGS_DEFAULTS);
    expect(sportSettingsFromRecord(record('sportSettings', 'sport', { unit: 'lb', flashFor: 99, output: 'speaker' }))).toMatchObject({ unit: 'lb', flashFor: 30, output: 'speaker', vibrateFor: 3 });
  });
});

describe('records and progress', () => {
  const history = [
    session('s1', T0 - 14 * DAY, [{ key: 'a', exercise: 'bench-press', sets: [done(40, 10, T0, 'warmup'), done(60, 10), done(65, 6)], rest: null, note: '' }]),
    session('s2', T0 - 7 * DAY, [{ key: 'a', exercise: 'bench-press', sets: [done(62.5, 10), done(67.5, 5)], rest: null, note: '' }]),
    session('s3', T0, [{ key: 'a', exercise: 'bench-press', sets: [done(70, 5), done(60, 12)], rest: null, note: '' }]),
  ];

  it('keeps each record and says which a session beat; a first time sets none', () => {
    expect(oneRepMax(60, 10)).toBeCloseTo(80);
    expect(oneRepMax(100, 1)).toBe(100);
    expect(oneRepMax(20, 20)).toBeNull();
    const records = exerciseRecords(history, 'bench-press', 'weight');
    expect(records.find(r => r.kind === 'weight')).toMatchObject({ value: 70, sessionId: 's3' });
    expect(records.find(r => r.kind === 'reps')).toMatchObject({ value: 12, sessionId: 's3' });
    const beaten = newRecords(history[2]!, history, () => 'weight');
    expect(beaten.map(r => r.kind).sort()).toEqual(['oneRm', 'reps', 'volume', 'weight']);
    expect(newRecords(history[0]!, history, () => 'weight')).toEqual([]);
    expect(plain(recordWords(records.find(r => r.kind === 'weight')!, 'kg'))).toBe('70 kg × 5');
  });

  it('draws an exercise’s best of each session, warm-ups left out, between round gridlines', () => {
    const points = exerciseSeries(history, 'bench-press', 'weight', 'weight');
    expect(points.map(point => point.value)).toEqual([65, 67.5, 70]);
    const layout = chartLayout(points);
    expect(layout.low).toBeLessThanOrEqual(65);
    expect(layout.high).toBeGreaterThanOrEqual(70);
    expect(layout.points[0]).toMatchObject({ x: 0 });
    expect(layout.points[2]!.x).toBe(1);
    expect(layout.ticks.length).toBeGreaterThanOrEqual(2);
    expect(chartLayout([points[0]!]).points[0]).toMatchObject({ x: 0.5, y: 0.5 });
    expect(exerciseSeries(history, 'bench-press', 'weight', 'volume').map(point => point.value)).toEqual([60 * 10 + 65 * 6, 62.5 * 10 + 67.5 * 5, 70 * 5 + 60 * 12]);
  });

  it('counts the weeks, empty ones kept', () => {
    const weeks = weeklyTotals(history, T0, 4);
    expect(weeks.map(week => week.sessions)).toEqual([0, 1, 1, 1]);
    expect(weeks[3]!.seconds).toBe(50 * 60);
  });
});

describe('the rest', () => {
  it('counts down, and says its end in rising steps that pile up and stop after the last', () => {
    const rest = startRest('s1', 'a', 0, 90, T0);
    expect(restLeft(rest, T0 + 500)).toBe(90);
    expect(restLeft(shiftRest(rest, 15, T0), T0)).toBe(105);
    expect(restLeft(shiftRest(rest, -200, T0 + 10_000), T0 + 10_000)).toBe(0);
    const plan = alertPlan({ flashFor: 3, vibrateFor: 3, soundFor: 3 });
    expect(plan.length).toBe(9);
    expect(alertAt(plan, 0)).toEqual({ flash: 0.25, vibrate: 0, sound: 0 });
    expect(alertAt(plan, 4.5)).toEqual({ flash: 1, vibrate: 0.625, sound: 0 });
    expect(alertAt(plan, 8.9).sound).toBeGreaterThan(0.9);
    expect(alertAt(plan, 9)).toEqual({ flash: 0, vibrate: 0, sound: 0 });
    // Straight to the sound.
    const loud = alertPlan({ flashFor: 0, vibrateFor: 0, soundFor: 5 });
    expect(loud.steps).toEqual({ sound: { from: 0, to: 5 } });
    expect(alertAt(loud, 0)).toEqual({ flash: 0, vibrate: 0, sound: 0.25 });
  });
});

describe('the history and Agenda', () => {
  it('groups the sessions over by week, says two facts on a row, and finds the one running', () => {
    const sessions = [session('s1', T0 - 8 * DAY, []), session('s2', T0 - DAY, [{ key: 'a', exercise: 'bench-press', sets: [done(60, 10), done(60, 10, T0, 'warmup')], rest: null, note: '' }]), session('s3', T0, [], { endedAt: null })];
    const weeks = sessionsByWeek(sessions, T0);
    // T0 is a Monday: yesterday was last week, eight days ago the week before.
    expect(weeks.map(week => plain(week.title))).toEqual(['La semaine dernière', 'Semaine du 30 nov. 2026']);
    expect(sessionFacts(sessions[1]!, exerciseBook([]), T0).map(plain)).toEqual(['50 min', '1 série']);
    expect(runningSession(sessions)!.id).toBe('s3');
    const items = sessionsIn(sessions, new Map(), T0 - 2 * DAY, T0 + DAY, T0 + 10 * MIN);
    expect(items.map(item => [item.sessionId, item.running, item.title])).toEqual([
      ['s2', false, 'Musculation'],
      ['s3', true, 'Musculation'],
    ]);
    expect(items[1]!.end).toBe(T0 + 10 * MIN);
  });
});

describe('routines', () => {
  it('takes three sets by default, their numbers set together, and is made from a session done', () => {
    const empty: Routine = { ...routine, exercises: [] };
    let r = addRoutineExercise(empty, 'squat', 'q');
    expect(r.exercises[0]!.sets).toHaveLength(3);
    r = setTargets(r, 'q', { weight: 80, reps: 5 });
    r = setCount(r, 'q', 5);
    expect(r.exercises[0]!.sets.map(set => [set.weight, set.reps])).toEqual(Array.from({ length: 5 }, () => [80, 5]));
    const { id: _id, editedAt: _at, ...fields } = r;
    const back = routineFromRecord(record('sportRoutine', 'r', routineFields(fields)));
    expect(back.exercises).toEqual(r.exercises);
    const made = exercisesFromSession(session('s', T0, [{ key: 'a', exercise: 'dip', sets: [done(null, 12), { ...done(null, 10), done: false, doneAt: null }], rest: 90, note: '' }]), key);
    expect(made).toEqual([{ key: 'k1', exercise: 'dip', sets: [{ kind: 'work', weight: null, reps: 12, seconds: null, distance: null, level: null }], rest: 90 }]);
    expect(freshLook([{ art: 'haltere', color: 'yellow' }])).toEqual({ art: 'kettlebell', color: 'orange' });
  });
});

describe('numbers', () => {
  it('reads and writes weights, times and distances as the language writes them', () => {
    expect(plain(formatWeight(22.5, 'kg'))).toBe('22,5 kg');
    expect(fromKg(toKg(45, 'lb'), 'lb')).toBe(45);
    expect(plain(formatWeight(toKg(45, 'lb'), 'lb'))).toBe('45 lb');
    expect(formatClockTime(65)).toBe('1:05');
    expect(formatClockTime(3725)).toBe('1:02:05');
    expect(plain(formatLength(52 * 60))).toBe('52 min');
    expect(plain(formatLength(65 * 60))).toBe('1 h 05');
    expect(plain(formatDistance(5230))).toBe('5,23 km');
    expect(plain(formatDistance(800))).toBe('800 m');
    expect(plain(formatPace(1560, 5000)!)).toBe('5:12 /km');
    expect(readTyped('22,5')).toBe(22.5);
    expect(readTyped('abc')).toBeNull();
    expect(readDuration('1:30')).toBe(90);
    expect(readDuration('1.30')).toBe(90);
    expect(readDuration(' 1,30 ')).toBe(90);
    expect(readDuration('1 30')).toBe(90);
    expect(readDuration('1:02:30')).toBe(3750);
    expect(readDuration('45')).toBe(45);
    expect(readDuration('30', 60)).toBe(1800);
    expect(readDuration('1.5')).toBeNull();
    expect(readDuration('1:75')).toBeNull();
    expect(readDuration('')).toBeNull();
    expect(readDuration('abc')).toBeNull();
    setLocale('en');
    expect(plain(formatWeight(22.5, 'kg'))).toBe('22.5 kg');
  });
});
