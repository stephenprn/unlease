import { beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '@unlease/core/i18n';
import { isValidField } from '@unlease/core/sync/schema';
import { NO_STRAVA, type ServerSettings } from '@unlease/core/sync/settings';
import { ACTIVITIES } from '../../data/catalogue';
import type { Session } from '../../models/session';
import { sessionFields, sessionFromRecord } from '../../sync/entities';
import { addSportFrench } from '../../i18n';
import { stravaAppLine, stravaLine } from '../admin';
import { activityOfStrava, alreadyLogged, parseStravaActivity, sessionFromStrava, STRAVA_SPORTS, stravaActivityUrl, stravaSessionId } from '../strava';

const T0 = Date.UTC(2026, 11, 14, 17, 0);
const MIN = 60_000;

const raw = { id: 12_345_678_901, id_str: '12345678901', name: '  Sortie du dimanche ', sport_type: 'GravelRide', type: 'Ride', start_date: '2026-12-13T08:30:00Z', elapsed_time: 7200, moving_time: 6600, distance: 61_234.7, total_elevation_gain: 812.4 };

describe('Strava activities as sessions', () => {
  it('reads a summary activity, and nothing that is not one', () => {
    expect(parseStravaActivity(raw)).toEqual({ id: '12345678901', name: 'Sortie du dimanche', sportType: 'GravelRide', start: Date.parse('2026-12-13T08:30:00Z'), elapsed: 7200, distance: 61_234.7, elevation: 812.4 });
    expect(parseStravaActivity({ ...raw, id_str: undefined, sport_type: undefined })).toMatchObject({ id: '12345678901', sportType: 'Ride' });
    expect(parseStravaActivity({ ...raw, start_date: 'yesterday' })).toBeNull();
    expect(parseStravaActivity({ name: 'no id' })).toBeNull();
    expect(parseStravaActivity(null)).toBeNull();
  });

  it('maps every sport type to an activity Sport knows', () => {
    const known = new Set(ACTIVITIES.map(activity => activity.id));
    for (const activity of Object.values(STRAVA_SPORTS)) expect(known.has(activity)).toBe(true);
    expect(activityOfStrava('TrailRun')).toBe('running');
    expect(activityOfStrava('WeightTraining')).toBe('weights');
    expect(activityOfStrava('Kitesurf')).toBe('other');
  });

  it('makes one session per activity, with its time, distance and climb, that the schema accepts', () => {
    const activity = parseStravaActivity(raw)!;
    const session = sessionFromStrava(activity, T0);
    expect(session).toMatchObject({ title: 'Sortie du dimanche', activity: 'cycling', startedAt: activity.start, endedAt: activity.start + 7200_000, metrics: { distance: 61_235, elevation: 812 }, strava: '12345678901', createdAt: T0 });
    const fields = sessionFields(session);
    for (const [field, value] of Object.entries(fields)) expect(isValidField('sportSession', field, value)).toBe(true);
    expect(isValidField('sportSession', 'strava', 'abc')).toBe(false);
    const id = stravaSessionId('12345678901');
    expect(id).toBe(stravaSessionId('12345678901'));
    expect(id).not.toBe(stravaSessionId('12345678902'));
    expect(sessionFromRecord({ type: 'sportSession', id, fields, clocks: {} } as never).strava).toBe('12345678901');
    expect(stravaActivityUrl('12345678901')).toBe('https://www.strava.com/activities/12345678901');
  });

  it('leaves out an activity the person already logged themselves', () => {
    const activity = parseStravaActivity({ ...raw, sport_type: 'Run', start_date: '2026-12-14T07:00:00Z', elapsed_time: 1800 })!;
    const start = Date.parse('2026-12-14T07:05:00Z');
    const own: Session = { id: 'own', title: '', activity: 'running', routineId: null, startedAt: start, endedAt: start + 30 * MIN, exercises: [], metrics: {}, effort: null, note: '', strava: null, createdAt: start, trashedAt: null, deletedAt: null, editedAt: start };
    expect(alreadyLogged(activity, [own])).toBe(true);
    expect(alreadyLogged(activity, [{ ...own, activity: 'cycling' }])).toBe(false);
    expect(alreadyLogged(activity, [{ ...own, startedAt: start + 60 * MIN, endedAt: start + 90 * MIN }])).toBe(false);
    expect(alreadyLogged(activity, [{ ...own, trashedAt: T0 }])).toBe(false);
    expect(alreadyLogged(activity, [{ ...own, strava: '1' }])).toBe(false);
  });
});

describe('Strava in the settings', () => {
  beforeEach(() => {
    addSportFrench();
    setLocale('fr');
  });
  const settings = (strava: Partial<ServerSettings['strava']>): ServerSettings => ({ strava: { ...NO_STRAVA, ...strava } }) as ServerSettings;

  it('says where the application and the person’s link stand', () => {
    expect(stravaAppLine(settings({}))).toMatchObject({ tone: 'off', title: 'Aucune application Strava' });
    expect(stravaAppLine(settings({ clientId: '104729' }))).toMatchObject({ tone: 'ok', meta: 'Client ID 104729' });
    expect(stravaLine(settings({}))).toMatchObject({ tone: 'off', title: 'Strava indisponible' });
    expect(stravaLine(settings({ clientId: '1' }))).toMatchObject({ tone: 'off', title: 'Strava non connecté' });
    expect(stravaLine(settings({ clientId: '1', athlete: 'Alex', importedAt: T0 - 5 * MIN }), T0)).toMatchObject({ tone: 'ok', title: 'Connecté en tant que Alex' });
    expect(stravaLine(settings({ clientId: '1', athlete: 'Alex', refusedAt: T0 }), T0)).toMatchObject({ tone: 'danger' });
  });
});
