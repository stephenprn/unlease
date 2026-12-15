/**
 * Sport's sessions as Agenda holds them on this phone: its « Sport » layer lays each on the calendar,
 * from its start to its end. Agenda's own small projection of the `sportSession` and `sportRoutine`
 * records (Agenda syncs Sport's types: `APPS.calendar.reads`), kept under its own key of Agenda's
 * state (`nested('sport', …)`), so nothing of Sport's app loads here.
 */
import type { SyncRecord } from '@unlease/core/sync/record';
import { ROUTINE_TYPE, type Routine } from '@unlease/sport/models/routine';
import { SESSION_TYPE, type Session } from '@unlease/sport/models/session';
import { routineFromRecord, sessionFromRecord } from '@unlease/sport/sync/entities';
import type { LibraryBase, LibraryProjection } from '@shared/app/store/library';

export interface SportLayerState extends LibraryBase {
  readonly sessions: Readonly<Record<string, Session>>;
  readonly routines: Readonly<Record<string, Routine>>;
}

const EMPTY: SportLayerState = { sessions: {}, routines: {}, revision: 0 };

export function sportProjection(): LibraryProjection<SportLayerState> {
  return {
    empty: EMPTY,
    decode(base: SportLayerState, changed: readonly SyncRecord[]): SportLayerState {
      let sessions = base.sessions as Record<string, Session>;
      let routines = base.routines as Record<string, Routine>;
      for (const record of changed) {
        if (record.type === SESSION_TYPE) {
          if (sessions === base.sessions) sessions = { ...base.sessions };
          sessions[record.id] = sessionFromRecord(record);
        } else if (record.type === ROUTINE_TYPE) {
          if (routines === base.routines) routines = { ...base.routines };
          routines[record.id] = routineFromRecord(record);
        }
      }
      return sessions === base.sessions && routines === base.routines ? base : { ...base, sessions, routines };
    },
    clear: () => undefined,
  };
}
