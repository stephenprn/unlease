/**
 * Sport's library: every session, routine and word kept on an exercise, and the settings every
 * device shares, in memory, folded from the shell's records (`@shared/app/store/records`, which
 * writes them through to IndexedDB and syncs them). A leaf: it pulls in none of Sport's screens.
 *
 * Re-render discipline (load-bearing): each map is copied on write and an entry is replaced only when
 * its own record changed, so a selector on one session re-renders for that session alone.
 */
import { useMemo } from 'react';
import { create } from 'zustand';

import { getLocale } from '@unlease/core/i18n';

import { EXERCISE_TYPE, type ExerciseRecord } from '@unlease/sport/models/exercise';
import { ROUTINE_TYPE, type Routine } from '@unlease/sport/models/routine';
import { SESSION_TYPE, type Session } from '@unlease/sport/models/session';
import { SPORT_SETTINGS_DEFAULTS, SPORT_SETTINGS_ID, SPORT_SETTINGS_TYPE, type SportSettings } from '@unlease/sport/models/settings';
import { exerciseBook, type ExerciseBook } from '@unlease/sport/services/exercises';
import { exerciseRecordFromRecord, routineFromRecord, sessionFromRecord, sportSettingsFromRecord } from '@unlease/sport/sync/entities';
import { SPORT_TYPES } from '@unlease/sport/sync/types';

import type { Projection } from '@shared/app/store/records';

export interface SportState {
  readonly sessions: Readonly<Record<string, Session>>;
  readonly routines: Readonly<Record<string, Routine>>;
  readonly exercises: Readonly<Record<string, ExerciseRecord>>;
  readonly settings: SportSettings;
  readonly revision: number;
}

const EMPTY: SportState = { sessions: {}, routines: {}, exercises: {}, settings: SPORT_SETTINGS_DEFAULTS, revision: 0 };

export const useSportStore = create<SportState>(() => EMPTY);

export const sportProjection: Projection = {
  types: SPORT_TYPES,
  apply(changed, fresh) {
    useSportStore.setState(state => {
      const base = fresh ? EMPTY : state;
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
      return { sessions, routines, exercises, settings, revision: base.revision + 1 };
    }, true);
  },
  clear() {
    useSportStore.setState(EMPTY, true);
  },
};

export const sessionList = (state: SportState): Session[] => Object.values(state.sessions);
export const routineList = (state: SportState): Routine[] => Object.values(state.routines);
export const exerciseRecordList = (state: SportState): ExerciseRecord[] => Object.values(state.exercises);

let bookCache: { readonly from: SportState['exercises']; readonly book: ExerciseBook; readonly locale: string } | null = null;

/** The exercises as the screens pick them, read again only when one's own changed or the language did. */
export function bookOf(state: SportState, locale: string): ExerciseBook {
  if (bookCache && bookCache.from === state.exercises && bookCache.locale === locale) return bookCache.book;
  const book = exerciseBook(Object.values(state.exercises));
  bookCache = { from: state.exercises, book, locale };
  return book;
}

/** The exercises as the screens pick them, read again when one's own changed or the language did. */
export function useBook(): ExerciseBook {
  const exercises = useSportStore(state => state.exercises);
  const locale = getLocale();
  return useMemo(() => {
    void locale;
    return exerciseBook(Object.values(exercises));
  }, [exercises, locale]);
}
