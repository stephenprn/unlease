/**
 * The checklists whose ticked items this browser keeps folded (`notes/services/tickedFold`), kept in
 * localStorage beside Carnet's prefs and never synced: a list opens again as it was left. Every
 * access is guarded: blocked storage only means the fold holds for this visit.
 */
import { create } from 'zustand';

import { readFolded, withFolded } from '@unlease/notes/services/tickedFold';

import { getStorageName } from '@shared/app/env';

export const useTickedFoldsStore = create<{ readonly folded: readonly string[] }>(() => ({ folded: [] }));

const storageKey = (): string => `${getStorageName()}.notes.tickedFolded`;

export function loadTickedFolds(): void {
  let stored: unknown = [];
  try {
    stored = JSON.parse(localStorage.getItem(storageKey()) ?? '[]');
  } catch {
    // Unreadable or blocked: every list shows its ticked items.
  }
  useTickedFoldsStore.setState({ folded: readFolded(stored) }, true);
}

export function setTickedFolded(noteId: string, fold: boolean): void {
  const folded = withFolded(useTickedFoldsStore.getState().folded, noteId, fold);
  useTickedFoldsStore.setState({ folded }, true);
  try {
    localStorage.setItem(storageKey(), JSON.stringify(folded));
  } catch {
    // Blocked storage: the fold holds for this visit only.
  }
}

/** Whether the checklist's ticked items are folded in this browser. */
export const useTickedFolded = (noteId: string): boolean => useTickedFoldsStore(s => s.folded.includes(noteId));

/** Test seam, and the app's reset (as its prefs'). */
export function resetTickedFolds(): void {
  useTickedFoldsStore.setState({ folded: [] }, true);
}
