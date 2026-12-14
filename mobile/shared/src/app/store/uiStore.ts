/** Ephemeral UI state every app shares (the snackbar, the drawer, the services' stylesheets, the look to send); never persisted. */
import { create } from 'zustand';

import type { ShareInfo } from '@unlease/core/sync/sharing';

/** What a slip says, told by its leading icon: news, a gesture done, something refused, something that failed. */
export type SnackTone = 'info' | 'success' | 'warning' | 'error';

export interface Snack {
  readonly id: number;
  readonly message: string;
  readonly tone: SnackTone;
  readonly action?: { readonly label: string; readonly run: () => void };
  /** Claude at work: the slip stays until its answer replaces it. */
  readonly sticky?: boolean;
}

export interface UiState {
  /** The shares this person is asked whether to leave (something of someone else's put away here): the shell's `LeaveDialog`. */
  readonly leaveAsk: readonly ShareInfo[] | null;
  readonly snack: Snack | null;
  readonly drawerOpen: boolean;
  /** The stylesheets that give Seafile, Seerr and Immich this phone's colours (« Habiller vos autres services »). */
  readonly servicesCssOpen: boolean;
  /** « Appliquer aux autres »: this app's look, to send to the suite's other apps on this phone. */
  readonly lookShareOpen: boolean;
  /**
   * How far over the gesture bar the slip floats, when a screen's foot holds more than the capture
   * pebble (Clock's bar of places under its pebble); null: the usual (`SNACK_CLEARANCE`).
   */
  readonly snackClearance: number | null;
}

export const useUiStore = create<UiState>(() => ({
  leaveAsk: null,
  snack: null,
  drawerOpen: false,
  servicesCssOpen: false,
  lookShareOpen: false,
  snackClearance: null,
}));

/** A screen whose foot is taller than the pebble's says how much room the slip must leave; null gives it back. */
export function setSnackClearance(clearance: number | null): void {
  if (useUiStore.getState().snackClearance !== clearance) useUiStore.setState({ snackClearance: clearance });
}

let snackId = 0;
/** A write was just refused, or a leave asked (`showRefusal`, `askLeave`): what the same action says of itself next is not true. */
let refused = false;

/** For the rest of this turn, the action's own « done » slip is not shown. */
function holdDoneSlips(): void {
  refused = true;
  setTimeout(() => {
    refused = false;
  }, 0);
}

export function showSnack(message: string, action?: Snack['action'], options: { readonly sticky?: boolean; readonly tone?: SnackTone } = {}): number {
  // « Tâche terminée · Annuler » right after its write was refused: the refusal stays, said once.
  if (refused && (options.tone === undefined || options.tone === 'info' || options.tone === 'success')) return snackId;
  snackId += 1;
  useUiStore.setState({ snack: { id: snackId, message, tone: options.tone ?? 'info', ...(action ? { action } : {}), ...(options.sticky ? { sticky: true } : {}) } });
  return snackId;
}

/**
 * A write the library refused (something shared to view, someone else's kept off a purge): said on
 * a slip that the action's own « done » slip, shown in the same turn, never replaces.
 */
export function showRefusal(message: string): void {
  showSnack(message, undefined, { tone: 'warning' });
  holdDoneSlips();
}

/**
 * Asks whether to leave these shares (null: the question goes). The slip an app shows next for what
 * it thinks it just deleted (« Mis à la corbeille · Annuler ») is not true, nothing was: never shown.
 */
export function askLeave(shares: readonly ShareInfo[] | null): void {
  useUiStore.setState({ leaveAsk: shares });
  if (shares) holdDoneSlips();
}

export function dismissSnack(id: number): void {
  if (useUiStore.getState().snack?.id === id) useUiStore.setState({ snack: null });
}

export function setDrawerOpen(open: boolean): void {
  useUiStore.setState({ drawerOpen: open });
}

export function setServicesCssOpen(open: boolean): void {
  useUiStore.setState({ servicesCssOpen: open });
}

export function setLookShareOpen(open: boolean): void {
  useUiStore.setState({ lookShareOpen: open });
}

export const selectSnack = (s: UiState) => s.snack;
export const selectLeaveAsk = (s: UiState) => s.leaveAsk;
export const selectDrawerOpen = (s: UiState) => s.drawerOpen;
export const selectServicesCssOpen = (s: UiState) => s.servicesCssOpen;
export const selectLookShareOpen = (s: UiState) => s.lookShareOpen;
