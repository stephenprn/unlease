/**
 * The rest this phone counts: never a record, never synced (a rest is the device's, as Clock's timers
 * are). Kept in the app's database beside its preferences, so the app opened again finds it; handed to
 * the engine (`app/engine`), which rings its end with the app closed and may move it from its
 * notification (« +15 s », « Passer »): what it did comes back here (`adoptRest`).
 */
import { create } from 'zustand';

import { shiftRest, startRest, type RestRun } from '@unlease/sport/services/rest';
import { readPreferences, writePreference } from '@shared/data/repositories/stateRepository';

const KEY = 'sport.rest';

interface RestState {
  readonly rest: RestRun | null;
}

export const useRestStore = create<RestState>(() => ({ rest: null }));

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function readRest(stored: unknown): RestRun | null {
  const raw = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : null;
  if (!raw || typeof raw.sessionId !== 'string' || typeof raw.key !== 'string' || !finite(raw.index) || !finite(raw.startedAt) || !finite(raw.endsAt)) return null;
  return { sessionId: raw.sessionId, key: raw.key, index: raw.index, startedAt: raw.startedAt, endsAt: raw.endsAt };
}

function keep(rest: RestRun | null): void {
  useRestStore.setState({ rest });
  writePreference(KEY, rest);
}

/** What this phone kept, before anything is shown. */
export function loadRest(): void {
  useRestStore.setState({ rest: readRest(readPreferences()[KEY]) }, true);
}

/** A rest after a set, `seconds` long from now. */
export function beginRest(sessionId: string, setKey: string, index: number, seconds: number, now: number = Date.now()): void {
  keep(startRest(sessionId, setKey, index, seconds, now));
}

/** « −15 s », « +15 s ». */
export function nudgeRest(seconds: number, now: number = Date.now()): void {
  const rest = useRestStore.getState().rest;
  if (rest) keep(shiftRest(rest, seconds, now));
}

/** The rest over: skipped, the set it followed undone (`setKey`, `index`), the session ended (`sessionId` alone), or any. */
export function endRest(sessionId?: string, setKey?: string, index?: number): void {
  const rest = useRestStore.getState().rest;
  if (!rest) return;
  if (sessionId !== undefined && rest.sessionId !== sessionId) return;
  if (setKey !== undefined && (rest.key !== setKey || rest.index !== index)) return;
  keep(null);
}

/** What the engine's notification did to the rest: its new end, or none. */
export function adoptRest(endsAt: number): void {
  const rest = useRestStore.getState().rest;
  if (!rest) return;
  if (endsAt <= 0) keep(null);
  else if (endsAt !== rest.endsAt) keep({ ...rest, endsAt });
}

/** Test seam. */
export function resetRest(): void {
  useRestStore.setState({ rest: null }, true);
}
