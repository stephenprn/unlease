/**
 * Sport's sessions in Agenda on the phone: a layer off until turned on, shown only while the server
 * runs Sport, each session from its start to its end, opening in Sport.
 */
import { CALENDAR_PREFS_DEFAULTS } from '@unlease/calendar/models/prefs';
import { addDays, dayToInstant, today } from '@unlease/calendar/services/time';
import { SESSION_TYPE } from '@unlease/sport/models/session';
import { sessionFields } from '@unlease/sport/sync/entities';
import { closeDatabase, openDatabase } from '@shared/data/db/database';
import { writePreference } from '@shared/data/repositories/stateRepository';
import { useSettingsStore } from '@shared/app/store/settingsStore';

import { agendaIn, itemsOn } from '../agenda';
import { loadLibrary, resetLibrary, useLibraryStore, writeLocal } from '../store/libraryStore';

const day = today(Date.now());
const next = addDays(day, 1);
const start = dayToInstant(day) + 7 * 3_600_000;

beforeEach(() => {
  closeDatabase();
  resetLibrary();
  openDatabase({ name: 'sport-layer.sqlite' });
  writePreference('onboarded', true);
  loadLibrary();
  writeLocal([
    {
      type: SESSION_TYPE,
      id: 's1',
      patch: sessionFields({ title: '', activity: 'running', routineId: null, startedAt: start, endedAt: start + 45 * 60_000, exercises: [], metrics: {}, effort: null, note: '', strava: null, createdAt: start, trashedAt: null, deletedAt: null }),
    },
  ]);
});

describe('Sport’s layer', () => {
  it('lays a session from its start to its end once turned on, never while the server does not run Sport', () => {
    const state = useLibraryStore.getState();
    expect(agendaIn(state, CALENDAR_PREFS_DEFAULTS, day, next).extras).toEqual([]);
    const on = { ...CALENDAR_PREFS_DEFAULTS, sport: true };
    useSettingsStore.setState({ server: { url: 'https://unlease.example.org', token: 'jeton' }, apps: ['calendar'] } as never);
    expect(agendaIn(useLibraryStore.getState(), on, day, next).extras).toEqual([]);
    useSettingsStore.setState({ apps: ['calendar', 'sport'] } as never);
    const agenda = agendaIn(useLibraryStore.getState(), on, day, next);
    expect(agenda.extras).toEqual([{ kind: 'sport', key: 'sportSession:s1', session: expect.objectContaining({ sessionId: 's1', title: 'Course à pied', start: `${day}T07:00`, end: `${day}T07:45` }) }]);
    expect(itemsOn(useLibraryStore.getState(), agenda, day).map(item => item.key)).toEqual(['sportSession:s1']);
  });
});
