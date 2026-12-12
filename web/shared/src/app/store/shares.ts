/**
 * The shares this browser's person is in (`core/sync/sharing.ts`), as the server last said: what
 * they share and with whom, what others share with them and how. Kept beside the records (the
 * library's meta), set by the sync; read to show who a note, a list, an event or a page is shared
 * with, and whether this person may change it.
 */
import { create } from 'zustand';

import { shareOf, type ShareInfo } from '@unlease/core/sync/sharing';
import type { RecordRef } from '@unlease/core/sync/schema';

import { getRecord, useRecordsRevision } from './records';

export const useSharesStore = create<{ readonly shares: readonly ShareInfo[] }>(() => ({ shares: [] }));

export function setShares(shares: readonly ShareInfo[]): void {
  useSharesStore.setState({ shares });
}

export const selectShares = (s: { readonly shares: readonly ShareInfo[] }): readonly ShareInfo[] => s.shares;

/** The share a record lies in (itself, or what holds it); null when it is not shared. */
export function shareFor(ref: RecordRef, shares: readonly ShareInfo[] = useSharesStore.getState().shares): ShareInfo | null {
  return shareOf(ref, (type, id) => getRecord(type, id), shares);
}

/** `shareFor` in a component, followed as records and shares change. */
export function useShareFor(ref: RecordRef | null): ShareInfo | null {
  const shares = useSharesStore(selectShares);
  useRecordsRevision();
  return ref ? shareFor(ref, shares) : null;
}
