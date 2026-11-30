/**
 * Radar's library: every subject and briefing, and the settings every device shares, in memory,
 * folded from the shell's records (`@shared/app/store/records`, which writes them through to
 * IndexedDB and syncs them). A leaf: it pulls in none of Radar's screens.
 *
 * Re-render discipline (load-bearing): each map is copied on write and an entry is replaced only when
 * its own record changed, so a selector on one subject re-renders for that subject alone.
 */
import { create } from 'zustand';

import type { Briefing } from '@unlease/radar/models/briefing';
import { RADAR_SETTINGS_DEFAULTS, RADAR_SETTINGS_ID, RADAR_SETTINGS_TYPE, type RadarSettings } from '@unlease/radar/models/settings';
import type { Subject } from '@unlease/radar/models/subject';
import { briefingFromRecord, radarSettingsFromRecord, subjectFromRecord } from '@unlease/radar/sync/entities';
import { RADAR_TYPES } from '@unlease/radar/sync/types';

import type { Projection } from '@shared/app/store/records';

export interface RadarState {
  /** Every subject, live, binned or a tombstone. */
  readonly subjects: Readonly<Record<string, Subject>>;
  /** Every briefing, live or a tombstone. */
  readonly briefings: Readonly<Record<string, Briefing>>;
  readonly settings: RadarSettings;
  /** Bumped by every change: cheap invalidation for derived caches. */
  readonly revision: number;
}

const EMPTY: RadarState = { subjects: {}, briefings: {}, settings: RADAR_SETTINGS_DEFAULTS, revision: 0 };

export const useRadarStore = create<RadarState>(() => EMPTY);

/** What the shell feeds: Radar's records, and only those. */
export const radarProjection: Projection = {
  types: RADAR_TYPES,
  apply(changed, fresh) {
    useRadarStore.setState(state => {
      const base = fresh ? EMPTY : state;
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
      return { subjects, briefings, settings, revision: base.revision + 1 };
    }, true);
  },
  clear() {
    useRadarStore.setState(EMPTY, true);
  },
};

export const subjectList = (state: RadarState): Subject[] => Object.values(state.subjects);
export const briefingList = (state: RadarState): Briefing[] => Object.values(state.briefings);
