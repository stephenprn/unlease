/**
 * The checklists whose ticked items this phone keeps folded (`notes/services/tickedFold`), a device
 * preference like the collections' views, never synced: a list opens again as it was left.
 */
import { create } from 'zustand';

import { readFolded, withFolded } from '@unlease/notes/services/tickedFold';
import { readPreferences, writePreference } from '@shared/data/repositories/stateRepository';

export const useTickedFoldStore = create<{ readonly folded: readonly string[] }>(() => ({ folded: [] }));

export function loadTickedFolds(): void {
  useTickedFoldStore.setState({ folded: readFolded(readPreferences().tickedFolded) }, true);
}

export function setTickedFolded(noteId: string, fold: boolean): void {
  const folded = withFolded(useTickedFoldStore.getState().folded, noteId, fold);
  writePreference('tickedFolded', folded);
  useTickedFoldStore.setState({ folded }, true);
}

/** Whether the checklist's ticked items are folded on this phone. */
export const useTickedFolded = (noteId: string): boolean => useTickedFoldStore(s => s.folded.includes(noteId));
