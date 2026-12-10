/**
 * Radar's record types (subjects, their briefings, the settings every device shares), declared to
 * the suite's sync (`@unlease/core/sync/schema`) when this module loads: every program that reads
 * them imports it through `sync/entities`. Adding a field is safe; renaming or removing one is a
 * migration on every device.
 */
import { LOCALES } from '@unlease/core/i18n';
import { bool, defineRecordTypes, id, nullableStr, nullableTime, oneOf, smallJson, str, time, type Check } from '@unlease/core/sync/schema';
import { DAY_PATTERN } from '@unlease/calendar/models/events';
import { BRIEFING_JSON_LIMITS, BRIEFING_LIMITS } from '../models/briefing';
import { RADAR_SETTINGS_DEFAULTS, RADAR_SETTINGS_ID } from '../models/settings';
import { HOUR_PATTERN, REFRESH_RATES, SUBJECT_FIELD_DEFAULTS, SUBJECT_LIMITS, SUBJECT_STATUSES } from '../models/subject';

const hour: Check = value => typeof value === 'string' && HOUR_PATTERN.test(value);
const nullableHour: Check = value => value === null || hour(value);
const nullableDay: Check = value => value === null || (typeof value === 'string' && DAY_PATTERN.test(value));
/** An IANA zone's name (`Europe/Paris`) by its shape, so a zone this build does not know is kept; '' none. */
const zone: Check = value => typeof value === 'string' && (value === '' || /^[A-Za-z][A-Za-z0-9_+\-/]{1,63}$/.test(value));
const list = (max: number): Check => {
  const bounded = smallJson(max);
  return value => Array.isArray(value) && bounded(value);
};

export const RADAR_RECORD_TYPES = defineRecordTypes({
  subject: {
    app: 'radar',
    fields: {
      title: str(SUBJECT_LIMITS.title),
      // Written by the server while null (Claude's pick); a device sets it back to null when the words change.
      emoji: nullableStr(SUBJECT_LIMITS.emoji),
      emojiPicked: bool,
      every: oneOf(REFRESH_RATES),
      notifyAt: nullableHour,
      notify: bool,
      paused: bool,
      endsOn: nullableDay,
      lang: oneOf(LOCALES),
      readAt: nullableTime,
      refreshAsked: nullableTime,
      // Written by the server.
      status: oneOf(SUBJECT_STATUSES),
      error: nullableStr(SUBJECT_LIMITS.error),
      triedAt: nullableTime,
      checkedAt: nullableTime,
      newsAt: nullableTime,
      createdAt: time,
      trashedAt: nullableTime,
      deletedAt: nullableTime,
    },
    defaults: SUBJECT_FIELD_DEFAULTS,
  },
  // Written by the server alone: what one search found new.
  briefing: {
    app: 'radar',
    fields: {
      subjectId: id,
      at: time,
      since: nullableTime,
      lang: oneOf(LOCALES),
      headline: str(BRIEFING_LIMITS.headline),
      points: list(BRIEFING_JSON_LIMITS.points),
      sources: list(BRIEFING_JSON_LIMITS.sources),
      dates: list(BRIEFING_JSON_LIMITS.dates),
      important: bool,
      deletedAt: nullableTime,
    },
  },
  radarSettings: {
    app: 'radar',
    fields: {
      notifyAt: hour,
      timeZone: zone,
    },
    defaults: { ...RADAR_SETTINGS_DEFAULTS },
  },
});

export type RadarRecordType = keyof typeof RADAR_RECORD_TYPES;

export const RADAR_TYPES = Object.keys(RADAR_RECORD_TYPES) as readonly RadarRecordType[];

export const SUBJECT_TYPE = 'subject';
export const BRIEFING_TYPE = 'briefing';
export { RADAR_SETTINGS_ID };

/** One of Radar's own types: a store may also hold another app's records. */
export function isRadarType(value: string): value is RadarRecordType {
  return Object.hasOwn(RADAR_RECORD_TYPES, value);
}
