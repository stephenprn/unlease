/**
 * Sport's records as screens read them: every session, routine and word kept on an exercise, and the
 * settings every device shares. A projection of the shared library (`@shared/app/store/library`):
 * only the touched maps are replaced, and an entry keeps its identity unless its own record changed.
 */
import type { SyncRecord } from '@unlease/core/sync/record';
import { EXERCISE_TYPE, type ExerciseRecord } from '@unlease/sport/models/exercise';
import { ROUTINE_TYPE, type Routine } from '@unlease/sport/models/routine';
import { SESSION_TYPE, type Session } from '@unlease/sport/models/session';
import { SPORT_SETTINGS_DEFAULTS, SPORT_SETTINGS_ID, SPORT_SETTINGS_TYPE, type SportSettings } from '@unlease/sport/models/settings';
import { exerciseRecordFromRecord, routineFromRecord, sessionFromRecord, sportSettingsFromRecord } from '@unlease/sport/sync/entities';
import type { LibraryBase, LibraryProjection } from '@shared/app/store/library';

export interface SportState extends LibraryBase {
  readonly sessions: Readonly<Record<string, Session>>;
  readonly routines: Readonly<Record<string, Routine>>;
  readonly exercises: Readonly<Record<string, ExerciseRecord>>;
  readonly settings: SportSettings;
}

const EMPTY: SportState = { sessions: {}, routines: {}, exercises: {}, settings: SPORT_SETTINGS_DEFAULTS, revision: 0 };

export function sportProjection(): LibraryProjection<SportState> {
  return {
    empty: EMPTY,
    decode(base, changed: readonly SyncRecord[]) {
      let sessions = base.sessions as Record<string, Session>;
      let routines = base.routines as Record<string, Routine>;
      let exercises = base.exercises as Record<string, ExerciseRecord>;
      let settings = base.settings;
      for (const record of changed) {
        if (record.type === SESSION_TYPE) {
          if (sessions === base.sessions) sessions = { ...base.sessions };
          sessions[record.id] = sessionFromRecord(record);
        } else if (record.type === ROUTINE_TYPE) {
          if (routines === base.routines) routines = { ...base.routines };
          routines[record.id] = routineFromRecord(record);
        } else if (record.type === EXERCISE_TYPE) {
          if (exercises === base.exercises) exercises = { ...base.exercises };
          exercises[record.id] = exerciseRecordFromRecord(record);
        } else if (record.type === SPORT_SETTINGS_TYPE && record.id === SPORT_SETTINGS_ID) {
          settings = sportSettingsFromRecord(record);
        }
      }
      return { ...base, sessions, routines, exercises, settings };
    },
    clear() {
      // Nothing kept outside the state.
    },
  };
}
