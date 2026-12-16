/**
 * The demo's sport, all made up: two routines (« Upper body », « Legs ») with a machine's
 * setting kept, eight weeks of sessions where the weights climb a little each week (so the charts
 * rise and the last sessions set records), a run and a swim between them, a rest kept by a word.
 */
import { ROUTINE_TYPE, type RoutineExercise, type RoutineSet } from '@unlease/sport/models/routine';
import { SESSION_TYPE, type SessionExercise, type SessionSet } from '@unlease/sport/models/session';
import { EXERCISE_TYPE, exerciseRecordId } from '@unlease/sport/models/exercise';
import { exerciseRecordFields, routineFields, sessionFields } from '@unlease/sport/sync/entities';

import type { LocalChange } from '@shared/app/store/records';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const UPPER = 'demo-sport-upper';
const LEGS = 'demo-sport-legs';

const target = (weight: number | null, reps: number): RoutineSet => ({ kind: 'work', weight, reps, seconds: null, distance: null, level: null });

const UPPER_PLAN: readonly RoutineExercise[] = [
  { key: 'u1', exercise: 'bench-press', sets: [{ ...target(40, 10), kind: 'warmup' as const }, target(null, 10), target(null, 10), target(null, 8)], rest: 120 },
  { key: 'u2', exercise: 'lat-pulldown', sets: [target(null, 12), target(null, 12), target(null, 10)], rest: null },
  { key: 'u3', exercise: 'machine-shoulder-press', sets: [target(null, 12), target(null, 12), target(null, 12)], rest: null },
  { key: 'u4', exercise: 'triceps-pushdown', sets: [target(null, 15), target(null, 12)], rest: 60 },
  { key: 'u5', exercise: 'cable-curl', sets: [target(null, 15), target(null, 12)], rest: 60 },
];

const LEGS_PLAN: readonly RoutineExercise[] = [
  { key: 'l1', exercise: 'leg-press', sets: [target(null, 12), target(null, 10), target(null, 10), target(null, 8)], rest: 150 },
  { key: 'l2', exercise: 'leg-extension', sets: [target(null, 12), target(null, 12), target(null, 12)], rest: null },
  { key: 'l3', exercise: 'lying-leg-curl', sets: [target(null, 12), target(null, 12), target(null, 12)], rest: null },
  { key: 'l4', exercise: 'standing-calf-raise', sets: [target(null, 15), target(null, 15), target(null, 15)], rest: 45 },
  { key: 'l5', exercise: 'plank', sets: [{ kind: 'work', weight: null, reps: null, seconds: 60, distance: null, level: null }, { kind: 'work', weight: null, reps: null, seconds: 60, distance: null, level: null }], rest: 60 },
];

/** Where each exercise's working weight starts eight weeks ago, and what it gains a week. */
const LOADS: Readonly<Record<string, readonly [number, number]>> = {
  'bench-press': [55, 1.25],
  'lat-pulldown': [45, 1.25],
  'machine-shoulder-press': [30, 1],
  'triceps-pushdown': [20, 0.6],
  'cable-curl': [15, 0.5],
  'leg-press': [110, 5],
  'leg-extension': [40, 1.25],
  'lying-leg-curl': [32.5, 1],
  'standing-calf-raise': [50, 2.5],
};

const round = (kg: number): number => Math.round(kg / 2.5) * 2.5;

/** A routine's exercises as done `week` weeks in (0 the first), each set ticked a couple of minutes apart. */
function done(plan: readonly RoutineExercise[], week: number, start: number): SessionExercise[] {
  let at = start + 4 * MIN;
  return plan.map(entry => {
    const [from, gain] = LOADS[entry.exercise] ?? [0, 0];
    const sets: SessionSet[] = entry.sets.map((set, index) => {
      at += 2.5 * MIN;
      const weight = set.kind === 'warmup' ? set.weight : from ? round(from + gain * week - (index === entry.sets.length - 1 ? 2.5 : 0)) : null;
      return { kind: set.kind, weight, reps: set.reps, seconds: set.seconds, distance: null, level: null, done: true, doneAt: at };
    });
    return { key: `${entry.key}-${week}`, exercise: entry.exercise, sets, rest: entry.rest, note: '' };
  });
}

export function sportChanges(now: number): { readonly time: number; readonly changes: LocalChange[] }[] {
  const events: { time: number; changes: LocalChange[] }[] = [];
  const created = now - 60 * DAY;
  events.push({
    time: created,
    changes: [
      { type: ROUTINE_TYPE, id: UPPER, patch: routineFields({ title: 'Upper body', art: 'haltere', color: 'orange', exercises: UPPER_PLAN, position: 'a0', createdAt: created, trashedAt: null, deletedAt: null }) },
      { type: ROUTINE_TYPE, id: LEGS, patch: routineFields({ title: 'Legs', art: 'montagne', color: 'green', exercises: LEGS_PLAN, position: 'a1', createdAt: created, trashedAt: null, deletedAt: null }) },
      {
        type: EXERCISE_TYPE,
        id: exerciseRecordId('leg-press'),
        patch: exerciseRecordFields({ base: 'leg-press', name: '', muscle: 'quads', equipment: 'leg-press', track: 'weight', rest: 150, setting: 'Back 3, feet high', hidden: false, createdAt: created, deletedAt: null }),
      },
    ],
  });
  // Eight weeks back: the upper body on Monday and Thursday, the legs on Tuesday, a run some Saturdays, a swim once.
  const today = new Date(now);
  today.setHours(18, 30, 0, 0);
  for (let week = 0; week < 8; week += 1) {
    const weekStart = today.getTime() - (7 * (7 - week) + ((today.getDay() + 6) % 7)) * DAY;
    const plan: { day: number; routine: typeof UPPER | typeof LEGS | 'run' | 'swim' }[] = [
      { day: 0, routine: UPPER },
      { day: 1, routine: LEGS },
      { day: 3, routine: UPPER },
      ...(week % 2 === 0 ? [{ day: 5, routine: 'run' as const }] : []),
      ...(week === 5 ? [{ day: 6, routine: 'swim' as const }] : []),
    ];
    for (const { day, routine } of plan) {
      const start = weekStart + day * DAY + (day === 5 ? -9 * HOUR : 0);
      if (start > now - 2 * HOUR) continue;
      const id = `demo-sport-${week}-${day}`;
      if (routine === 'run' || routine === 'swim') {
        const length = routine === 'run' ? (30 + week) * MIN : 40 * MIN;
        events.push({
          time: start + length,
          changes: [
            {
              type: SESSION_TYPE,
              id,
              patch: sessionFields({ title: '', activity: routine === 'run' ? 'running' : 'swimming', routineId: null, startedAt: start, endedAt: start + length, exercises: [], metrics: routine === 'run' ? { distance: 5200 + week * 150, elevation: 40 } : { distance: 1500, laps: 60 }, effort: 3, note: '', strava: null, createdAt: start, trashedAt: null, deletedAt: null }),
            },
          ],
        });
        continue;
      }
      const exercises = done(routine === UPPER ? UPPER_PLAN : LEGS_PLAN, week, start);
      const ended = Math.max(...exercises.flatMap(entry => entry.sets.map(set => set.doneAt ?? start))) + 3 * MIN;
      events.push({
        time: ended,
        changes: [
          {
            type: SESSION_TYPE,
            id,
            patch: sessionFields({ title: '', activity: 'weights', routineId: routine, startedAt: start, endedAt: ended, exercises, metrics: {}, effort: week === 7 ? 4 : 3, note: week === 6 && routine === LEGS ? 'Knee a little stiff: lighter on the leg press next time.' : '', strava: null, createdAt: start, trashedAt: null, deletedAt: null }),
          },
        ],
      });
    }
  }
  return events;
}
