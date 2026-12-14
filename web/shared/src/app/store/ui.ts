/**
 * Ephemeral interface state shared across screens: the snackbar, the
 * navigation drawer, the shortcuts help, the spotlight. Nothing here is
 * persisted. Each app keeps its own beside it (Carnet's capture dialog:
 * `@notes/app/store/notesUi`).
 */
import { create } from 'zustand';

import { t } from '@unlease/core/i18n';
import type { ShareInfo } from '@unlease/core/sync/sharing';

/** What a slip says, by its leading glyph: news, a change made, something to look at, a refusal. */
export type SnackTone = 'info' | 'success' | 'warning' | 'error';

export interface Snack {
  readonly id: number;
  readonly message: string;
  readonly tone: SnackTone;
  readonly action?: { readonly label: string; readonly run: () => void };
  /** A second way on, before the action: where the thing put back now is (« Voir la page » beside « Annuler »). */
  readonly also?: { readonly label: string; readonly run: () => void };
  /** Claude at work: the slip stays until its answer replaces it. */
  readonly sticky?: boolean;
}

export interface UiState {
  /** The shares this person is asked whether to leave (something of someone else's put away here). */
  readonly leaveAsk: readonly ShareInfo[] | null;
  readonly snack: Snack | null;
  /** The modal drawer on narrow screens; the wide layout keeps it docked. */
  readonly drawerOpen: boolean;
  readonly shortcutsOpen: boolean;
  /** The stylesheets that give Seafile, Seerr and Immich this browser's colours (« Habiller vos autres services »). */
  readonly servicesCssOpen: boolean;
  /** « Appliquer aux autres »: this app's look, to write into the suite's other web apps on this browser. */
  readonly lookShareOpen: boolean;
  /** The spotlight (⌘P, Ctrl+P or Ctrl+K): search everything, go anywhere. */
  readonly spotlightOpen: boolean;
}

const INITIAL: UiState = {
  snack: null,
  drawerOpen: false,
  leaveAsk: null,
  shortcutsOpen: false,
  servicesCssOpen: false,
  lookShareOpen: false,
  spotlightOpen: false,
};

export const useUiStore = create<UiState>(() => INITIAL);

let snackId = 0;
/** A write was just refused (`showRefusal`): what the same action says of itself next is not true. */
let refused = false;

export function showSnack(
  message: string,
  action?: Snack['action'],
  options: { readonly sticky?: boolean; readonly tone?: SnackTone; readonly also?: Snack['also'] } = {},
): number {
  // « Tâche terminée · Annuler » right after its write was refused: the refusal stays, said once.
  if (refused && (options.tone === undefined || options.tone === 'info' || options.tone === 'success')) return snackId;
  snackId += 1;
  useUiStore.setState({
    snack: { id: snackId, message, tone: options.tone ?? 'info', ...(action ? { action } : {}), ...(options.also ? { also: options.also } : {}), ...(options.sticky ? { sticky: true } : {}) },
  });
  return snackId;
}

/** Something refused or failed: what went wrong, and how to put it right when there is a way. */
export function showError(message: string, action?: Snack['action']): number {
  return showSnack(message, action, { tone: 'error' });
}

/**
 * A write the library refused (something shared to view, someone else's kept off a purge): said on
 * a slip that the action's own « done » slip, shown in the same turn, never replaces.
 */
export function showRefusal(message: string): void {
  showSnack(message, undefined, { tone: 'warning' });
  refused = true;
  setTimeout(() => {
    refused = false;
  }, 0);
}

/** Done, but not quite as asked (part of it, or with a caveat). */
export function showWarning(message: string, action?: Snack['action']): number {
  return showSnack(message, action, { tone: 'warning' });
}

/** A change made, and the way back; `also`, where to go and see it (a page restored: « Voir la page »). */
export function showUndo(message: string, undo: () => void, also?: Snack['also']): void {
  showSnack(message, { label: t('Undo'), run: undo }, { tone: 'success', ...(also ? { also } : {}) });
}

export function dismissSnack(id: number): void {
  if (useUiStore.getState().snack?.id === id) useUiStore.setState({ snack: null });
}

export function setDrawerOpen(open: boolean): void {
  useUiStore.setState({ drawerOpen: open });
}

export function setShortcutsOpen(open: boolean): void {
  useUiStore.setState({ shortcutsOpen: open });
}

export function setServicesCssOpen(open: boolean): void {
  useUiStore.setState({ servicesCssOpen: open });
}

export function setLookShareOpen(open: boolean): void {
  useUiStore.setState({ lookShareOpen: open });
}

export function setSpotlightOpen(open: boolean): void {
  useUiStore.setState({ spotlightOpen: open });
}

export const selectSnack = (s: UiState): Snack | null => s.snack;
export const selectDrawerOpen = (s: UiState): boolean => s.drawerOpen;
export const selectShortcutsOpen = (s: UiState): boolean => s.shortcutsOpen;
export const selectServicesCssOpen = (s: UiState): boolean => s.servicesCssOpen;
export const selectLookShareOpen = (s: UiState): boolean => s.lookShareOpen;
export const selectSpotlightOpen = (s: UiState): boolean => s.spotlightOpen;

/** Test seam. */
export function resetUi(): void {
  useUiStore.setState(INITIAL, true);
}

/** Asks whether to leave these shares; the slip an app showed for what it thinks it just deleted goes (nothing was). */
export function askLeave(shares: readonly ShareInfo[] | null): void {
  useUiStore.setState({ leaveAsk: shares });
  if (!shares) return;
  // What the action says of itself next (« Mis à la corbeille · Annuler ») is not true: never shown.
  refused = true;
  setTimeout(() => {
    refused = false;
  }, 0);
}
