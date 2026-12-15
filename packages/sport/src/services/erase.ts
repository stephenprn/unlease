/**
 * « Effacer des données » in Sport (`core/services/erase`): the sessions (the history), the routines,
 * and one's own exercises with what is kept of the catalogue's (their rest, their machine's setting).
 */
import { t } from '@unlease/core/i18n';
import { tombstones, type EraseChange, type ErasePart } from '@unlease/core/services/erase';
import { plural } from '@unlease/core/services/format';
import { EXERCISE_TYPE, type ExerciseRecord } from '../models/exercise';
import { ROUTINE_TYPE, type Routine } from '../models/routine';
import { SESSION_TYPE, type Session } from '../models/session';

export const SPORT_ERASE_PARTS = ['sessions', 'routines', 'exercises'] as const;

const live = <T extends { readonly deletedAt: number | null }>(records: readonly T[]): T[] => records.filter(record => record.deletedAt === null);

export function eraseParts(sessions: readonly Session[], routines: readonly Routine[], exercises: readonly ExerciseRecord[]): ErasePart[] {
  const sessionCount = live(sessions).length;
  const routineCount = live(routines).length;
  const exerciseCount = live(exercises).length;
  return [
    { id: 'sessions', title: t('Your sessions'), detail: sessionCount === 0 ? t('No sessions') : plural(sessionCount, 'session'), count: sessionCount, glyph: 'calendar' },
    { id: 'routines', title: t('Your routines'), detail: routineCount === 0 ? t('No routines') : plural(routineCount, 'routine'), count: routineCount, glyph: 'list' },
    { id: 'exercises', title: t('Your exercises and machine settings'), detail: exerciseCount === 0 ? t('Nothing kept') : plural(exerciseCount, 'exercise'), count: exerciseCount, glyph: 'settings' },
  ];
}

export function eraseChanges(sessions: readonly Session[], routines: readonly Routine[], exercises: readonly ExerciseRecord[], chosen: ReadonlySet<string>, now: number): EraseChange[] {
  const changes: EraseChange[] = [];
  if (chosen.has('sessions')) changes.push(...tombstones(SESSION_TYPE, live(sessions).map(session => session.id), now));
  if (chosen.has('routines')) changes.push(...tombstones(ROUTINE_TYPE, live(routines).map(routine => routine.id), now));
  if (chosen.has('exercises')) changes.push(...tombstones(EXERCISE_TYPE, live(exercises).map(exercise => exercise.id), now));
  return changes;
}
