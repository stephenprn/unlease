/** Sport's library: the suite's library engine (`@shared/app/store/library`) over Sport's projection. */
import { useMemo } from 'react';

import { getLocale } from '@unlease/core/i18n';
import type { SyncRecord } from '@unlease/core/sync/record';
// Its record types, declared before the first sync names what it pulls (`syncedTypes`).
import '@unlease/sport/sync/types';
import { exerciseBook, type ExerciseBook } from '@unlease/sport/services/exercises';
import { createLibrary, type LocalChange } from '@shared/app/store/library';

import { sportProjection, type SportState } from './sportProjection';

export type { LocalChange } from '@shared/app/store/library';

export type LibraryState = SportState;

const library = createLibrary<LibraryState>('sport', sportProjection());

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

/** The exercises as the screens pick them, read again when one's own changed or the language did. */
export function useBook(): ExerciseBook {
  const exercises = useLibraryStore(s => s.exercises);
  const locale = getLocale();
  return useMemo(() => {
    void locale;
    return exerciseBook(Object.values(exercises));
  }, [exercises, locale]);
}

/** The same, outside React. */
export const bookNow = (): ExerciseBook => exerciseBook(Object.values(useLibraryStore.getState().exercises));
