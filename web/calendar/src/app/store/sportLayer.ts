/**
 * Sport's sessions as Agenda holds them: its « Sport » layer lays each on the calendar, from its
 * start to its end. Its own small projection of the `sportSession` and `sportRoutine` records (Agenda
 * syncs Sport's types: `APPS.calendar.reads`), so nothing of Sport's web app loads here; a session
 * opens in Sport's own web app.
 */
import { create } from 'zustand';

import { ROUTINE_TYPE, type Routine } from '@unlease/sport/models/routine';
import { SESSION_TYPE, type Session } from '@unlease/sport/models/session';
import { routineFromRecord, sessionFromRecord } from '@unlease/sport/sync/entities';
import { routinesById, sessionLook } from '@unlease/sport/services/history';
import { SPORT_TYPES } from '@unlease/sport/sync/types';

import type { AppData } from '@shared/modules';
import type { Projection } from '@shared/app/store/records';

export interface SportLayerState {
  readonly sessions: Readonly<Record<string, Session>>;
  readonly routines: Readonly<Record<string, Routine>>;
}

const EMPTY: SportLayerState = { sessions: {}, routines: {} };

export const useSportLayerStore = create<SportLayerState>(() => EMPTY);

const projection: Projection = {
  types: SPORT_TYPES,
  apply(changed, fresh) {
    useSportLayerStore.setState(state => {
      const base = fresh ? EMPTY : state;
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
      return { sessions, routines };
    }, true);
  },
  clear() {
    useSportLayerStore.setState(EMPTY, true);
  },
};

/** Sport's records in Agenda's web app, read only; a session's page is in Sport's own web app. */
export const sportLayerData: AppData = { id: 'sport', projection };

/** A session's page in Sport's web app. */
export const sessionPath = (id: string): string => `/sport/session/${encodeURIComponent(id)}`;

/** A session's name as Sport's history says it; null when it is gone or in the bin. */
export function sessionTitleOf(id: string): string | null {
  const state = useSportLayerStore.getState();
  const session = state.sessions[id];
  if (!session || session.deletedAt !== null || session.trashedAt !== null) return null;
  return sessionLook(session, routinesById(Object.values(state.routines))).title;
}
