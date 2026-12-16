/**
 * Activities brought from Strava, as sessions: the server reads the person's activities
 * (`GET /athlete/activities`, `server/src/apps/sport/strava`) and writes each new one as a session of
 * the matching activity, its time from its start to its end, its distance and climb. The session's id
 * is derived from the activity's, so an activity read twice (two passes, two servers restored into
 * one) makes one session; a session the person binned or deleted is never brought back.
 *
 * Strava's API agreement forbids handing what it gives to an AI: a session imported from Strava
 * (`strava` set) is never sent to Claude.
 */
import { derivedId } from '@unlease/core/services/ids';
import { SESSION_LIMITS, type Session, type SessionMetrics } from '../models/session';
import { WEIGHTS } from '../data/catalogue';

/** Where an imported session links back to: « View on Strava », as Strava's guidelines word it. */
export const stravaActivityUrl = (id: string): string => `https://www.strava.com/activities/${id}`;

/** Where a Strava API application is made: linked from the Administration's form. */
export const STRAVA_API_SETTINGS = { url: 'https://www.strava.com/settings/api', name: 'strava.com/settings/api' } as const;

/**
 * Strava's sport types (`sport_type`, else the older `type`) as Sport's activities. What is not
 * listed is « Autre activité ».
 */
export const STRAVA_SPORTS: Readonly<Record<string, string>> = {
  Run: 'running',
  TrailRun: 'running',
  VirtualRun: 'running',
  Ride: 'cycling',
  MountainBikeRide: 'cycling',
  GravelRide: 'cycling',
  EBikeRide: 'cycling',
  EMountainBikeRide: 'cycling',
  VirtualRide: 'cycling',
  Velomobile: 'cycling',
  Handcycle: 'cycling',
  Swim: 'swimming',
  Walk: 'walking',
  Wheelchair: 'walking',
  Hike: 'hiking',
  Snowshoe: 'hiking',
  HighIntensityIntervalTraining: 'hiit',
  Crossfit: 'cross-training',
  HybridRacing: 'cross-training',
  WeightTraining: WEIGHTS,
  Yoga: 'yoga',
  Pilates: 'pilates',
  Dance: 'dance',
  RockClimbing: 'climbing',
  Badminton: 'racket',
  Padel: 'racket',
  Pickleball: 'racket',
  Racquetball: 'racket',
  Squash: 'racket',
  TableTennis: 'racket',
  Tennis: 'racket',
  Basketball: 'team',
  Cricket: 'team',
  Soccer: 'team',
  Volleyball: 'team',
};

/** What Sport keeps of a Strava activity (a `SummaryActivity`). */
export interface StravaActivity {
  /** Digits: activity ids outgrow 32 bits. */
  readonly id: string;
  readonly name: string;
  readonly sportType: string;
  /** Its start, ms since 1970. */
  readonly start: number;
  /** Seconds from start to end, pauses included. */
  readonly elapsed: number;
  /** Metres. */
  readonly distance: number;
  /** Metres climbed. */
  readonly elevation: number;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const positive = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

/** One activity of Strava's answer, or null when it is not one. */
export function parseStravaActivity(value: unknown): StravaActivity | null {
  if (!isObject(value)) return null;
  const id = typeof value.id_str === 'string' && /^[0-9]{1,20}$/.test(value.id_str) ? value.id_str : typeof value.id === 'number' && Number.isSafeInteger(value.id) && value.id > 0 ? String(value.id) : null;
  const start = typeof value.start_date === 'string' ? Date.parse(value.start_date) : NaN;
  if (id === null || !Number.isFinite(start)) return null;
  const sportType = typeof value.sport_type === 'string' ? value.sport_type : typeof value.type === 'string' ? value.type : '';
  return {
    id,
    name: typeof value.name === 'string' ? value.name.trim() : '',
    sportType,
    start,
    elapsed: Math.min(positive(value.elapsed_time) || positive(value.moving_time), SESSION_LIMITS.seconds),
    distance: positive(value.distance),
    elevation: positive(value.total_elevation_gain),
  };
}

/** The session an activity becomes: always the same id for the same activity. */
export const stravaSessionId = (activityId: string): string => derivedId(`sportSession:strava:${activityId}`);

/** Sport's activity for a Strava sport type. */
export const activityOfStrava = (sportType: string): string => STRAVA_SPORTS[sportType] ?? 'other';

/** An activity as a session, made at `now`. */
export function sessionFromStrava(activity: StravaActivity, now: number): Omit<Session, 'id' | 'editedAt'> {
  const metrics: { -readonly [K in keyof SessionMetrics]: SessionMetrics[K] } = {};
  if (activity.distance > 0) metrics.distance = Math.min(Math.round(activity.distance), SESSION_LIMITS.distance);
  if (activity.elevation > 0) metrics.elevation = Math.min(Math.round(activity.elevation), SESSION_LIMITS.distance);
  return {
    title: activity.name.slice(0, SESSION_LIMITS.title),
    activity: activityOfStrava(activity.sportType),
    routineId: null,
    startedAt: activity.start,
    endedAt: activity.start + Math.max(activity.elapsed, 60) * 1000,
    exercises: [],
    metrics,
    effort: null,
    note: '',
    strava: activity.id,
    createdAt: now,
    trashedAt: null,
    deletedAt: null,
  };
}

/**
 * Whether the person already logged this activity in Sport: a session of their own (not imported)
 * of the same activity, live, sharing at least half of the shorter one's time.
 */
export function alreadyLogged(activity: StravaActivity, sessions: Iterable<Session>): boolean {
  const kind = activityOfStrava(activity.sportType);
  const start = activity.start;
  const end = activity.start + Math.max(activity.elapsed, 60) * 1000;
  for (const session of sessions) {
    if (session.strava !== null || session.activity !== kind || session.deletedAt !== null || session.trashedAt !== null || session.endedAt === null) continue;
    const shared = Math.min(end, session.endedAt) - Math.max(start, session.startedAt);
    const shorter = Math.min(end - start, session.endedAt - session.startedAt);
    if (shorter > 0 && shared >= shorter / 2) return true;
  }
  return false;
}
