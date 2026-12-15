/**
 * When Radar searches a subject, and when its news rings. Both clients and the server count the same
 * way, so the time a subject's page says it will look again is the time the server looks.
 *
 * A subject rings at its hour (`notifyAt`, else the settings' default) in the settings' zone. Its
 * searches run on slots laid `LEAD_MINUTES` before that hour: once a day at that slot for a daily
 * subject (every other day, every week counted from its last search), every 6 or 12 hours from it
 * for those, so one search always lands just before the hour and the news is fresh when it rings.
 * A first search runs at once; a refresh asked from a device runs as soon as the server sees it.
 */
import { addDays, instantToDay, instantToWall, wallToInstant } from '@unlease/calendar/services/time';
import type { Briefing } from '../models/briefing';
import type { RadarSettings } from '../models/settings';
import type { RefreshRate, Subject } from '../models/subject';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** How long before its hour a subject is searched: time enough for a search and a phone's sync. */
export const LEAD_MINUTES = 45;

/** How far apart its searches are, at least. */
export const RATE_MS: Readonly<Record<Exclude<RefreshRate, 'manual'>, number>> = {
  '6h': 6 * HOUR,
  '12h': 12 * HOUR,
  day: DAY,
  '2days': 2 * DAY,
  week: 7 * DAY,
};

/** Searches a month, about: what the cost per month is counted from. */
export const SEARCHES_PER_MONTH: Readonly<Record<RefreshRate, number>> = {
  '6h': 120,
  '12h': 60,
  day: 30,
  '2days': 15,
  week: 4.3,
  manual: 0,
};

/** The hour a subject rings at. */
export const ringHour = (subject: Pick<Subject, 'notifyAt'>, settings: RadarSettings): string => subject.notifyAt ?? settings.notifyAt;

const minutesOf = (hour: string): number => Number(hour.slice(0, 2)) * 60 + Number(hour.slice(3, 5));
const hourOf = (minutes: number): string => {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
};

/** The instants an hour of the day falls on, from the day `from` is in, for `days` days. */
function hourOnDays(hour: string, from: number, days: number, zone: string): number[] {
  const first = instantToDay(from, zone);
  return Array.from({ length: days }, (_, index) => wallToInstant(`${addDays(first, index)}T${hour}`, zone));
}

/** The hours of the day a subject's searches run at: the slot before its ring, and every 6 or 12 hours from it. */
export function searchHours(subject: Pick<Subject, 'every' | 'notifyAt'>, settings: RadarSettings): string[] {
  const slot = minutesOf(ringHour(subject, settings)) - LEAD_MINUTES;
  const step = subject.every === '6h' ? 360 : subject.every === '12h' ? 720 : 1440;
  return Array.from({ length: 1440 / step }, (_, index) => hourOf(slot + index * step)).sort();
}

/** Whether the server searches it on its own: not paused, not over, not binned, not manual. */
export function isFollowed(subject: Subject, now: number, zone: string): boolean {
  if (subject.paused || subject.every === 'manual' || subject.trashedAt !== null || subject.deletedAt !== null) return false;
  return !isOver(subject, now, zone);
}

/** Past its last day. */
export function isOver(subject: Pick<Subject, 'endsOn'>, now: number, zone: string): boolean {
  return subject.endsOn !== null && instantToDay(now, zone) > subject.endsOn;
}

/**
 * When it is searched next on its own: at once when it never was, else its first slot on the day its
 * rate comes round. Null when it is not followed. A slot already past means: now.
 */
export function nextSearchAt(subject: Subject, settings: RadarSettings, now: number): number | null {
  const zone = settings.timeZone;
  if (!isFollowed(subject, now, zone) || subject.every === 'manual') return null;
  const retry = subject.status === 'failed' && subject.triedAt !== null ? subject.triedAt + RETRY_MS : 0;
  if (subject.checkedAt === null) return Math.max(now, retry);
  const rate = RATE_MS[subject.every];
  // The slot of the day it is due, however late in its day the last search ran (one asked by hand at
  // 15:00 leaves the next morning's in place), but never within a quarter of its rate of the last.
  const earliest = subject.checkedAt + Math.max(rate - DAY, 0) + Math.min(rate / 4, 6 * HOUR);
  const hours = searchHours(subject, settings);
  const days = Math.ceil(rate / DAY) + 2;
  const slots = hours.flatMap(hour => hourOnDays(hour, earliest, days, zone)).sort((a, b) => a - b);
  const next = slots.find(slot => slot >= earliest) ?? earliest;
  const due = Math.max(next, retry);
  if (subject.endsOn !== null && instantToDay(due, zone) > subject.endsOn) return null;
  return due;
}

/** A failed search is tried again this long after, not at every tick. */
export const RETRY_MS = HOUR;

/**
 * The moment a device stamps on a refresh it asks: now, or just after the server's last try when this
 * device's clock runs behind the server's (an ask stamped before that try would read as answered).
 */
export const askStamp = (subject: Pick<Subject, 'triedAt'>, now: number): number => Math.max(now, (subject.triedAt ?? 0) + 1);

/** A refresh asked from a device that the server has not tried yet. */
export const refreshAsked = (subject: Pick<Subject, 'refreshAsked' | 'triedAt'>): boolean => subject.refreshAsked !== null && subject.refreshAsked > (subject.triedAt ?? 0);

/** Whether the server should search it now: asked by a device since its last try, or due on its own. */
export function searchDue(subject: Subject, settings: RadarSettings, now: number): boolean {
  if (subject.trashedAt !== null || subject.deletedAt !== null) return false;
  if (refreshAsked(subject)) return true;
  const next = nextSearchAt(subject, settings, now);
  return next !== null && next <= now;
}

/** Whether a search is under way or waits for the server, as a device sees it. */
export function refreshPending(subject: Subject): boolean {
  return subject.status === 'searching' || refreshAsked(subject);
}

/** The first instant its hour rings at or after `from`. */
export function ringAfter(subject: Pick<Subject, 'notifyAt'>, settings: RadarSettings, from: number): number {
  const [today, tomorrow] = hourOnDays(ringHour(subject, settings), from, 2, settings.timeZone);
  return today! >= from ? today! : tomorrow!;
}

/** How late a notice still rings, once its hour went by (the phone asleep, a sync that came late). */
export const LATE_MS = 3 * HOUR;

export interface RadarNotice {
  /** Stable for one briefing, so a plan made again replaces it. */
  readonly key: string;
  readonly subjectId: string;
  readonly briefingId: string;
  readonly at: number;
  readonly important: boolean;
}

/**
 * The notices a device rings: for each subject that rings, its newest briefing the person has not
 * read, at the first ring of its hour after the search, or as it lands when that hour went by less
 * than `LATE_MS` before it (at once while that went by less than `LATE_MS` ago; never once later). A search that found nothing new wrote no briefing: nothing rings.
 */
export function planNotices(subjects: readonly Subject[], briefings: readonly Briefing[], settings: RadarSettings, now: number): RadarNotice[] {
  const newest = new Map<string, Briefing>();
  for (const briefing of briefings) {
    if (briefing.deletedAt !== null) continue;
    const kept = newest.get(briefing.subjectId);
    if (!kept || briefing.at > kept.at) newest.set(briefing.subjectId, briefing);
  }
  const notices: RadarNotice[] = [];
  for (const subject of subjects) {
    if (!subject.notify || subject.trashedAt !== null || subject.deletedAt !== null) continue;
    const briefing = newest.get(subject.id);
    if (!briefing || (subject.readAt !== null && subject.readAt >= briefing.at)) continue;
    // News that lands after its hour went by this morning (a search retried, a long queue) rings as it
    // lands, not the next morning; later in the day it waits for the next ring.
    const missed = ringAfter(subject, settings, briefing.at - LATE_MS);
    const ring = missed < briefing.at ? briefing.at : ringAfter(subject, settings, briefing.at);
    if (ring < now - LATE_MS) continue;
    notices.push({ key: `radar-${briefing.id}`, subjectId: subject.id, briefingId: briefing.id, at: Math.max(ring, now), important: briefing.important });
  }
  return notices.sort((a, b) => a.at - b.at);
}

/** Whether a briefing is new to the person: written after they last read the subject. */
export function isUnread(subject: Pick<Subject, 'readAt'>, briefing: Pick<Briefing, 'at'>): boolean {
  return subject.readAt === null || briefing.at > subject.readAt;
}

/** The day and time an instant shows in the settings' zone: `2026-11-30T07:15`. */
export const wallIn = (instant: number, settings: RadarSettings): string => instantToWall(instant, settings.timeZone);
