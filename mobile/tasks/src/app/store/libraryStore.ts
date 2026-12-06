/** Tasks' library: the suite's library engine (`@shared/app/store/library`) over Tasks' projection. */
import type { SyncRecord } from '@unlease/core/sync/record';
// Its record types, declared before the first sync names what it pulls (`syncedTypes`).
import '@unlease/tasks/sync/types';
import { createLibrary, type LocalChange } from '@shared/app/store/library';

import { tasksProjection, type TasksState } from './tasksProjection';

export type { LocalChange } from '@shared/app/store/library';

export type LibraryState = TasksState;

const library = createLibrary<LibraryState>('tasks', tasksProjection());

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
/** Saves an editor's typed field, merged with an edit that landed meanwhile (`actions.saveNotes`). */
export const saveTypedField = (type: string, id: string, field: string, since: string | null, typed: string): string => library.saveTypedField(type, id, field, since, typed);
/** Test seam. */
export const resetLibrary = (): void => library.reset();
