/**
 * Radar's records as screens read them: every subject and briefing, and the settings every device
 * shares. A projection of the shared library (`@shared/app/store/library`): only the touched maps are
 * replaced, and an entry keeps its identity unless its own record changed.
 */
import type { SyncRecord } from '@unlease/core/sync/record';
import type { Briefing } from '@unlease/radar/models/briefing';
import { RADAR_SETTINGS_DEFAULTS, RADAR_SETTINGS_ID, RADAR_SETTINGS_TYPE, type RadarSettings } from '@unlease/radar/models/settings';
import type { Subject } from '@unlease/radar/models/subject';
import { briefingFromRecord, radarSettingsFromRecord, subjectFromRecord } from '@unlease/radar/sync/entities';
import type { LibraryBase, LibraryProjection } from '@shared/app/store/library';

export interface RadarState extends LibraryBase {
  readonly subjects: Readonly<Record<string, Subject>>;
  readonly briefings: Readonly<Record<string, Briefing>>;
  readonly settings: RadarSettings;
}

const EMPTY: RadarState = { subjects: {}, briefings: {}, settings: RADAR_SETTINGS_DEFAULTS, revision: 0 };

export function radarProjection(): LibraryProjection<RadarState> {
  return {
    empty: EMPTY,
    decode(base, changed: readonly SyncRecord[]) {
      let subjects = base.subjects as Record<string, Subject>;
      let briefings = base.briefings as Record<string, Briefing>;
      let settings = base.settings;
      for (const record of changed) {
        if (record.type === 'subject') {
          if (subjects === base.subjects) subjects = { ...base.subjects };
          subjects[record.id] = subjectFromRecord(record);
        } else if (record.type === 'briefing') {
          if (briefings === base.briefings) briefings = { ...base.briefings };
          briefings[record.id] = briefingFromRecord(record);
        } else if (record.type === RADAR_SETTINGS_TYPE && record.id === RADAR_SETTINGS_ID) {
          settings = radarSettingsFromRecord(record);
        }
      }
      return { ...base, subjects, briefings, settings };
    },
    clear() {
      // Nothing kept outside the state.
    },
  };
}
