/**
 * The shares this app's person is in (`core/sync/sharing.ts`), as the server last said (the web's
 * `store/shares.ts`): what they share and with whom, what others share with them and how. Kept beside
 * the records, in the sync's own state (so the owner hand-over empties them with the records), read
 * again with the library (`createLibrary`'s `load`), and set by the sync; read to show who a note, a
 * list, an event or a page is shared with, and whether this person may change it (`app/sharing`).
 */
import { create } from 'zustand';

import { parseShares, type ShareInfo } from '@unlease/core/sync/sharing';
import { readSyncState, writeSyncState } from '@shared/data/repositories/stateRepository';

export interface SharesState {
  readonly shares: readonly ShareInfo[];
}

export const useSharesStore = create<SharesState>(() => ({ shares: [] }));

export const selectShares = (s: SharesState): readonly ShareInfo[] => s.shares;

/** In memory only (a hand-over, a test's reset). */
export function setShares(shares: readonly ShareInfo[]): void {
  useSharesStore.setState({ shares });
}

function parseJson(value: string | null): unknown {
  try {
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

/** The shares kept on this phone, read again (the app's start, a hand-over to another person). */
export function loadShares(): void {
  setShares(parseShares(parseJson(readSyncState('shares'))) ?? []);
}

/** The shares as the sync says them, kept with their tag (`''`: kept until the server says them again). */
export function writeShares(shares: readonly ShareInfo[], tag: string): void {
  writeSyncState('shares', JSON.stringify(shares));
  writeSyncState('sharesTag', tag);
  setShares(shares);
}

/** The tag of the shares kept here, for the server to say them again only when they changed. */
export function readSharesTag(): string | null {
  return readSyncState('sharesTag');
}

/** The share this very record is the root of (a note on the board, by this person or with them), not one it lies in. */
export function sharedRoot(type: string, id: string, shares: readonly ShareInfo[] = useSharesStore.getState().shares): ShareInfo | null {
  return shares.find(share => share.root.type === type && share.root.id === id) ?? null;
}
