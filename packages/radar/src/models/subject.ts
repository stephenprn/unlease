/**
 * Radar's subject (`subject`): something the person follows (« Pixel 11 GrapheneOS », « Euro 2026 »),
 * a sync record like every other app's. The person writes its words and how it is followed; the
 * server writes how its last search went (`status`, `error`, `checkedAt`, `newsAt`), always under its
 * own clock, so the two never fight over a field.
 *
 * **When** it is searched: every `every`, on slots laid before the hour its notification rings
 * (`services/schedule.ts`), so the news is fresh as it rings. A refresh asked from a device is a
 * field too (`refreshAsked`): written offline, it reaches the server with the next sync.
 */
import type { Locale } from '@unlease/core/i18n';

/** How often the server searches a subject; `manual`, only when asked. Append only: the values are stored. */
export const REFRESH_RATES = ['6h', '12h', 'day', '2days', 'week', 'manual'] as const;
export type RefreshRate = (typeof REFRESH_RATES)[number];

/** How a subject's last search went, as the server writes it. */
export const SUBJECT_STATUSES = ['idle', 'searching', 'failed'] as const;
export type SubjectStatus = (typeof SUBJECT_STATUSES)[number];

/** `08:00`: an hour and minutes on the person's clock, in their settings' zone. */
export const HOUR_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface Subject {
  readonly id: string;
  /** What is followed, as the person wrote it: « pixel 11 grapheneos ». */
  readonly title: string;
  /**
   * The emoji it is told apart by in a list (⚽, 📱), picked by Claude on a search while it has none,
   * written under the server's clock; null until then (a glyph stands in), and again once its words
   * change. The person may pick it instead (`emojiPicked`).
   */
  readonly emoji: string | null;
  /** The person picked its emoji: Claude never replaces it, and new words keep it. */
  readonly emojiPicked: boolean;
  readonly every: RefreshRate;
  /** The hour its news rings (`08:00`); null: the default hour (`RadarSettings.notifyAt`). */
  readonly notifyAt: string | null;
  /** Rings when a search finds something new; off, its news waits in the app. */
  readonly notify: boolean;
  /** Not searched until resumed; its briefings stay. */
  readonly paused: boolean;
  /** The last day it is followed (`2026-07-19`, the day of the final): searched no more after it. */
  readonly endsOn: string | null;
  /** The language Claude writes its briefings in: the one of the device that added it. */
  readonly lang: Locale;
  /** When the person last read its briefings, on any device: newer ones are new to them. */
  readonly readAt: number | null;
  /** When a device last asked for a search now: the server searches once it sees a newer ask than its last search. */
  readonly refreshAsked: number | null;
  /** Written by the server. */
  readonly status: SubjectStatus;
  /** Why the last search failed, in the server's English the apps translate; null after one that went. */
  readonly error: string | null;
  /** When the server last tried a search, whatever came of it: an ask newer than this one is searched. */
  readonly triedAt: number | null;
  /** When the server last searched it with success, news or not. */
  readonly checkedAt: number | null;
  /** When a search last found something new. */
  readonly newsAt: number | null;
  readonly createdAt: number;
  /** In the bin since then; null: not binned. */
  readonly trashedAt: number | null;
  readonly deletedAt: number | null;
  readonly editedAt: number;
}

export const SUBJECT_LIMITS = {
  title: 120,
  /** An emoji's code units: a family or a flag runs to a dozen. */
  emoji: 32,
  error: 300,
} as const;

/** What a field reads as before it is first written (`defineRecordTypes`' defaults). */
export const SUBJECT_FIELD_DEFAULTS = {
  emoji: null,
  emojiPicked: false,
  every: 'day',
  notifyAt: null,
  notify: true,
  paused: false,
  endsOn: null,
  readAt: null,
  refreshAsked: null,
  status: 'idle',
  error: null,
  triedAt: null,
  checkedAt: null,
  newsAt: null,
  trashedAt: null,
} as const;

/** How long a subject stays in the bin before the server tombstones it, its briefings with it. */
export const TRASH_RETENTION_DAYS = 7;

export function isRefreshRate(value: unknown): value is RefreshRate {
  return typeof value === 'string' && (REFRESH_RATES as readonly string[]).includes(value);
}

export function isHour(value: unknown): value is string {
  return typeof value === 'string' && HOUR_PATTERN.test(value);
}

/** Its words, tidied: spaces collapsed, cut to the limit. */
export function cleanSubjectTitle(title: string): string {
  return title.replace(/\s+/g, ' ').trim().slice(0, SUBJECT_LIMITS.title);
}

/** Live: neither binned nor tombstoned. */
export const isLiveSubject = (subject: Subject): boolean => subject.deletedAt === null && subject.trashedAt === null;
