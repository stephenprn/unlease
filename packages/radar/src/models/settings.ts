/**
 * Radar's settings for every device (`radarSettings`, one record, id `radar`): the hour the news
 * rings by default and the zone that hour is in. Written by the first device that changes them,
 * read with their defaults before; two devices writing them at once merge field by field.
 */
export const RADAR_SETTINGS_TYPE = 'radarSettings';
export const RADAR_SETTINGS_ID = 'radar';

export interface RadarSettings {
  /** `08:00`: when a subject's news rings, unless it has its own hour. */
  readonly notifyAt: string;
  /** The IANA zone the hours are in (`Europe/Paris`); '' until a device writes it: the server's. */
  readonly timeZone: string;
}

export const DEFAULT_NOTIFY_AT = '08:00';

export const RADAR_SETTINGS_DEFAULTS: RadarSettings = { notifyAt: DEFAULT_NOTIFY_AT, timeZone: '' };
