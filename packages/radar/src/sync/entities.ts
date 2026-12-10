/**
 * Radar's records (subjects, briefings, its settings) to and from their entities. A record may be
 * partial (a field added later, a list a newer server wrote more into): reading fills in defaults,
 * keeps what it can of a list and never throws.
 */
import { isLocale, type Locale } from '@unlease/core/i18n';
import { editedAt, type Fields, type SyncRecord } from '@unlease/core/sync/record';
import { DAY_PATTERN } from '@unlease/calendar/models/events';
import { BRIEFING_LIMITS, type Briefing, type BriefingDate, type BriefingPoint, type BriefingSource } from '../models/briefing';
import { DEFAULT_NOTIFY_AT, type RadarSettings } from '../models/settings';
import { HOUR_PATTERN, isRefreshRate, SUBJECT_FIELD_DEFAULTS, SUBJECT_LIMITS, SUBJECT_STATUSES, type Subject, type SubjectStatus } from '../models/subject';
// Declares Radar's record types to the sync before any record is read.
import './types';

const asString = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);
const asTime = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const asNullableTime = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const asDay = (value: unknown): string | null => (typeof value === 'string' && DAY_PATTERN.test(value) ? value : null);
const asHour = (value: unknown): string | null => (typeof value === 'string' && HOUR_PATTERN.test(value) ? value : null);
const asLocale = (value: unknown): Locale => (isLocale(value) ? value : 'en');
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const cut = (value: unknown, max: number): string => asString(value).trim().slice(0, max);

export function subjectFromRecord(record: SyncRecord): Subject {
  const f = record.fields;
  const status = (SUBJECT_STATUSES as readonly string[]).includes(f.status as string) ? (f.status as SubjectStatus) : SUBJECT_FIELD_DEFAULTS.status;
  return {
    id: record.id,
    title: asString(f.title),
    emoji: typeof f.emoji === 'string' && f.emoji.trim() ? f.emoji.trim().slice(0, SUBJECT_LIMITS.emoji) : null,
    emojiPicked: f.emojiPicked === true,
    every: isRefreshRate(f.every) ? f.every : SUBJECT_FIELD_DEFAULTS.every,
    notifyAt: asHour(f.notifyAt),
    notify: typeof f.notify === 'boolean' ? f.notify : SUBJECT_FIELD_DEFAULTS.notify,
    paused: f.paused === true,
    endsOn: asDay(f.endsOn),
    lang: asLocale(f.lang),
    readAt: asNullableTime(f.readAt),
    refreshAsked: asNullableTime(f.refreshAsked),
    status,
    error: typeof f.error === 'string' && f.error ? f.error : null,
    triedAt: asNullableTime(f.triedAt),
    checkedAt: asNullableTime(f.checkedAt),
    newsAt: asNullableTime(f.newsAt),
    createdAt: asTime(f.createdAt),
    trashedAt: asNullableTime(f.trashedAt),
    deletedAt: asNullableTime(f.deletedAt),
    editedAt: editedAt(record),
  };
}

/** A new subject's synced fields, whole: what the person chose, the server's own at their start. */
export function subjectFields(subject: Pick<Subject, 'title' | 'every' | 'notifyAt' | 'notify' | 'paused' | 'endsOn' | 'lang' | 'createdAt'>): Fields {
  return {
    title: subject.title,
    emoji: null,
    emojiPicked: false,
    every: subject.every,
    notifyAt: subject.notifyAt,
    notify: subject.notify,
    paused: subject.paused,
    endsOn: subject.endsOn,
    lang: subject.lang,
    readAt: null,
    refreshAsked: null,
    status: 'idle',
    error: null,
    triedAt: null,
    checkedAt: null,
    newsAt: null,
    createdAt: subject.createdAt,
    trashedAt: null,
    deletedAt: null,
  };
}

function readPoints(value: unknown, sources: number): BriefingPoint[] {
  if (!Array.isArray(value)) return [];
  const points: BriefingPoint[] = [];
  for (const entry of value) {
    if (points.length >= BRIEFING_LIMITS.points) break;
    const text = isRecord(entry) ? cut(entry.text, BRIEFING_LIMITS.point) : cut(entry, BRIEFING_LIMITS.point);
    if (!text) continue;
    const cited = isRecord(entry) && Array.isArray(entry.sources) ? entry.sources : [];
    const kept = [...new Set(cited.filter((at): at is number => Number.isInteger(at) && (at as number) >= 0 && (at as number) < sources))];
    points.push({ text, sources: kept });
  }
  return points;
}

/** An address a page can open: http or https only. */
export function isWebAddress(value: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(value);
}

function readSources(value: unknown): BriefingSource[] {
  if (!Array.isArray(value)) return [];
  const sources: BriefingSource[] = [];
  for (const entry of value) {
    if (sources.length >= BRIEFING_LIMITS.sources) break;
    if (!isRecord(entry)) continue;
    const url = cut(entry.url, BRIEFING_LIMITS.url);
    if (!isWebAddress(url)) continue;
    const lang = typeof entry.lang === 'string' && /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(entry.lang) ? entry.lang : null;
    sources.push({ url, title: cut(entry.title, BRIEFING_LIMITS.sourceTitle) || url, site: cut(entry.site, BRIEFING_LIMITS.site), lang, day: asDay(entry.day) });
  }
  return sources;
}

function readDates(value: unknown): BriefingDate[] {
  if (!Array.isArray(value)) return [];
  const dates: BriefingDate[] = [];
  for (const entry of value) {
    if (dates.length >= BRIEFING_LIMITS.dates) break;
    if (!isRecord(entry)) continue;
    const day = asDay(entry.day);
    const title = cut(entry.title, BRIEFING_LIMITS.dateTitle);
    if (day && title) dates.push({ day, time: asHour(entry.time), title });
  }
  return dates;
}

export function briefingFromRecord(record: SyncRecord): Briefing {
  const f = record.fields;
  const sources = readSources(f.sources);
  return {
    id: record.id,
    subjectId: asString(f.subjectId),
    at: asTime(f.at),
    since: asNullableTime(f.since),
    lang: asLocale(f.lang),
    headline: asString(f.headline),
    points: readPoints(f.points, sources.length),
    sources,
    dates: readDates(f.dates),
    important: f.important === true,
    deletedAt: asNullableTime(f.deletedAt),
  };
}

/** A briefing's synced fields, whole: the server writes it once. */
export function briefingFields(briefing: Omit<Briefing, 'id'>): Fields {
  return {
    subjectId: briefing.subjectId,
    at: briefing.at,
    since: briefing.since,
    lang: briefing.lang,
    headline: briefing.headline,
    points: briefing.points.map(point => ({ text: point.text, sources: [...point.sources] })),
    sources: briefing.sources.map(source => ({ url: source.url, title: source.title, site: source.site, lang: source.lang, day: source.day })),
    dates: briefing.dates.map(date => ({ day: date.day, time: date.time, title: date.title })),
    important: briefing.important,
    deletedAt: briefing.deletedAt,
  };
}

/** The settings, their defaults where nothing is written yet (or no record at all). */
export function radarSettingsFromRecord(record: SyncRecord | undefined): RadarSettings {
  const f = record?.fields ?? {};
  return {
    notifyAt: asHour(f.notifyAt) ?? DEFAULT_NOTIFY_AT,
    timeZone: typeof f.timeZone === 'string' ? f.timeZone : '',
  };
}
