/** Radar's settings on this phone, never synced: whether its news rings here. */
import { create } from 'zustand';

import { readPreferences, writePreference } from '@shared/data/repositories/stateRepository';

const KEY = 'radar.prefs';

export interface RadarPrefs {
  /** A subject's news rings on this phone (each subject can still turn its own off). */
  readonly ringsHere: boolean;
}

const DEFAULTS: RadarPrefs = { ringsHere: true };

const read = (stored: unknown): RadarPrefs => {
  const value = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {};
  return { ringsHere: typeof value.ringsHere === 'boolean' ? value.ringsHere : DEFAULTS.ringsHere };
};

export const usePrefsStore = create<RadarPrefs>(() => DEFAULTS);

export function loadPrefs(): void {
  usePrefsStore.setState(read(readPreferences()[KEY]), true);
}

export function setPrefs(patch: Partial<RadarPrefs>): void {
  const prefs = read({ ...usePrefsStore.getState(), ...patch });
  writePreference(KEY, prefs);
  usePrefsStore.setState(prefs, true);
}
