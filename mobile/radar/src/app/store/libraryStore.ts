/** Radar's library: the suite's library engine (`@shared/app/store/library`) over Radar's projection. */
import type { SyncRecord } from '@unlease/core/sync/record';
// Its record types, declared before the first sync names what it pulls (`syncedTypes`).
import '@unlease/radar/sync/types';
import { createLibrary, type LocalChange } from '@shared/app/store/library';

import { radarProjection, type RadarState } from './radarProjection';

export type { LocalChange } from '@shared/app/store/library';

export type LibraryState = RadarState;

const library = createLibrary<LibraryState>('radar', radarProjection());

export const useLibraryStore = library.useStore;

export const deviceNode = (): string => library.deviceNode();
export const onLocalWrite = (listener: () => void): (() => void) => library.onLocalWrite(listener);
export const getRecord = (type: string, id: string): SyncRecord | undefined => library.getRecord(type, id);
export const loadLibrary = (now?: number): void => library.load(now);
/** One user action: every field of the batch shares one fresh clock. */
export const writeLocal = (changes: readonly LocalChange[], now?: number): void => library.writeLocal(changes, now);
export const mergeRemote = (incoming: readonly SyncRecord[], now?: number): SyncRecord[] => library.mergeRemote(incoming, now);
export const acknowledge = (sent: readonly SyncRecord[]): void => library.acknowledge(sent);
export const deviceTime = (): number => library.deviceTime();
/** Test seam. */
export const resetLibrary = (): void => library.reset();
