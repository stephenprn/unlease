/** Tasks' settings on this phone, never synced: whether its notifications ring here. */
import { create } from 'zustand';

import { readPreferences, writePreference } from '@shared/data/repositories/stateRepository';

const KEY = 'tasks.prefs';

export interface TasksPrefs {
  /** A task's time, the morning's plan and the evening's review ring on this phone. */
  readonly ringsHere: boolean;
}

const DEFAULTS: TasksPrefs = { ringsHere: true };

const read = (stored: unknown): TasksPrefs => {
  const value = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {};
  return { ringsHere: typeof value.ringsHere === 'boolean' ? value.ringsHere : DEFAULTS.ringsHere };
};

export const usePrefsStore = create<TasksPrefs>(() => DEFAULTS);

export function loadPrefs(): void {
  usePrefsStore.setState(read(readPreferences()[KEY]), true);
}

export function setPrefs(patch: Partial<TasksPrefs>): void {
  const prefs = read({ ...usePrefsStore.getState(), ...patch });
  writePreference(KEY, prefs);
  usePrefsStore.setState(prefs, true);
}
