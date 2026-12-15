/**
 * The rest this browser counts: never a record, never synced (a rest is the device's, as Clock's
 * timers are). Kept in localStorage, so a reload or another tab of Sport finds it as it was: each tab
 * follows the others' changes (the `storage` event). Every access to the storage is guarded: blocked
 * storage only means it does not outlive the page.
 */
import { create } from 'zustand';

import { shiftRest, startRest, type RestRun } from '@unlease/sport/services/rest';

import { getStorageName } from '@shared/app/env';

interface RestState {
  readonly rest: RestRun | null;
}

export const useRestStore = create<RestState>(() => ({ rest: null }));

const key = (): string => `${getStorageName()}.sport.rest`;

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function readRest(): RestRun | null {
  try {
    const text = localStorage.getItem(key());
    const raw = text === null ? null : (JSON.parse(text) as Record<string, unknown> | null);
    if (!raw || typeof raw.sessionId !== 'string' || typeof raw.key !== 'string' || !finite(raw.index) || !finite(raw.startedAt) || !finite(raw.endsAt)) return null;
    return { sessionId: raw.sessionId, key: raw.key, index: raw.index, startedAt: raw.startedAt, endsAt: raw.endsAt };
  } catch {
    return null;
  }
}

function keep(rest: RestRun | null): void {
  useRestStore.setState({ rest });
  try {
    if (rest) localStorage.setItem(key(), JSON.stringify(rest));
    else localStorage.removeItem(key());
  } catch {
    // Blocked storage: it holds for this visit only.
  }
}

/** What this browser kept, before anything is shown. */
export function loadRest(): void {
  useRestStore.setState({ rest: readRest() }, true);
}

/** Another tab of Sport changed it: this one follows. Returns how to stop following. */
export function followRest(): () => void {
  const onStorage = (event: StorageEvent): void => {
    if (event.key === key()) useRestStore.setState({ rest: readRest() });
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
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

/** The rest over: skipped, or the set it followed undone (`setKey`, `index`), or the session ended (`sessionId` alone), or any. */
export function endRest(sessionId?: string, setKey?: string, index?: number): void {
  const rest = useRestStore.getState().rest;
  if (!rest) return;
  if (sessionId !== undefined && rest.sessionId !== sessionId) return;
  if (setKey !== undefined && (rest.key !== setKey || rest.index !== index)) return;
  keep(null);
}

/** Test seam. */
export function resetRest(): void {
  useRestStore.setState({ rest: null }, true);
}
