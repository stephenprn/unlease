/**
 * The sessions as the history lists them, the same on both clients: by week, the newest first
 * (« Cette semaine », « La semaine dernière », « Semaine du 23 novembre »), each session a row with
 * at most two facts (its time, then its sets or its distance), the week's count in its head.
 */
import { t } from '@unlease/core/i18n';
import { formatIsoDay, plural } from '@unlease/core/services/format';
import { activityOf, WEIGHTS } from '../data/catalogue';
import type { Routine } from '../models/routine';
import { isLive, type Session } from '../models/session';
import type { SportSettings } from '../models/settings';
import { addDays, dayOf, weekStart, type Day } from './days';
import type { ExerciseBook } from './exercises';
import { sessionTitle, sessionTotals } from './session';
import { formatDistance, formatLength, formatVolume } from './units';

/** The sessions over, newest first, neither binned nor gone. */
export const pastSessions = (sessions: readonly Session[]): Session[] => sessions.filter(session => isLive(session) && session.endedAt !== null).sort((a, b) => b.startedAt - a.startedAt);

/** The session running: the latest started of those not ended (two devices may each have one). */
export function runningSession(sessions: readonly Session[]): Session | null {
  let found: Session | null = null;
  for (const session of sessions) if (isLive(session) && session.endedAt === null && (!found || session.startedAt > found.startedAt)) found = session;
  return found;
}

export interface WeekGroup {
  readonly week: Day;
  readonly title: string;
  readonly sessions: readonly Session[];
}

/** « Cette semaine », « La semaine dernière », « Semaine du 23 nov. 2026 ». */
export function weekTitle(week: Day, now: number): string {
  const current = weekStart(dayOf(now));
  if (week === current) return t('This week');
  if (week === addDays(current, -7)) return t('Last week');
  return t('Week of {day}', { day: formatIsoDay(week) });
}

/** The sessions over, by week, the newest week and session first. */
export function sessionsByWeek(sessions: readonly Session[], now: number): WeekGroup[] {
  const groups: WeekGroup[] = [];
  for (const session of pastSessions(sessions)) {
    const week = weekStart(dayOf(session.startedAt));
    const last = groups[groups.length - 1];
    if (last && last.week === week) (last.sessions as Session[]).push(session);
    else groups.push({ week, title: weekTitle(week, now), sessions: [session] });
  }
  return groups;
}

/** A week's head: « 3 séances · 2 h 40 ». */
export function weekFacts(group: WeekGroup): string {
  const seconds = group.sessions.reduce((sum, session) => sum + Math.max(0, ((session.endedAt ?? session.startedAt) - session.startedAt) / 1000), 0);
  return t('{sessions} · {time}', { sessions: plural(group.sessions.length, 'session'), time: formatLength(seconds) });
}

/**
 * What a session's row says under its title, two facts at most (DESIGN.md, « The Quiet Interface »):
 * its time, then in the weight room its working sets (or the weight lifted), elsewhere its distance.
 */
export function sessionFacts(session: Session, book: ExerciseBook, now: number): string[] {
  const totals = sessionTotals(session, book, now);
  const facts = [formatLength(totals.seconds)];
  if (session.activity === WEIGHTS) {
    if (totals.sets > 0) facts.push(plural(totals.sets, 'set'));
  } else if (totals.distance > 0) facts.push(formatDistance(totals.distance));
  return facts;
}

/** A session's weight lifted, for its page's head (« 4,2 t »), or null when it lifted none. */
export function sessionVolume(session: Session, book: ExerciseBook, settings: Pick<SportSettings, 'unit'>, now: number): string | null {
  const totals = sessionTotals(session, book, now);
  return totals.volume > 0 ? formatVolume(totals.volume, settings.unit) : null;
}

/** The routines by id, to name the sessions started from them. */
export const routinesById = (routines: readonly Routine[]): ReadonlyMap<string, Routine> => new Map(routines.map(routine => [routine.id, routine]));

/** A session's name and what it wears: its routine's emblem and pigment, else its activity's emblem. */
export function sessionLook(session: Session, routines: ReadonlyMap<string, Routine>): { readonly title: string; readonly art: Routine['art']; readonly color: Routine['color'] } {
  const routine = session.routineId ? routines.get(session.routineId) : undefined;
  return { title: sessionTitle(session, routines), art: routine?.art ?? activityOf(session.activity).art, color: routine?.color ?? activityOf(session.activity).color };
}
