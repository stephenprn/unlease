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

const NONE: ReadonlySet<string> = new Set();
const NO_ROOTS: ReadonlyMap<string, ShareInfo> = new Map();

/** Each list of shares read once: its shared records by type and id, and those shared to view only. */
interface Index {
  readonly roots: ReadonlyMap<string, ReadonlyMap<string, ShareInfo>>;
  readonly viewed: ReadonlyMap<string, ReadonlySet<string>>;
}
const indexes = new WeakMap<readonly ShareInfo[], Index>();

function indexOf(shares: readonly ShareInfo[]): Index {
  const known = indexes.get(shares);
  if (known) return known;
  const roots = new Map<string, Map<string, ShareInfo>>();
  const viewed = new Map<string, Set<string>>();
  for (const share of shares) {
    const of = roots.get(share.root.type) ?? new Map<string, ShareInfo>();
    of.set(share.root.id, share);
    roots.set(share.root.type, of);
    if (share.role !== 'viewer') continue;
    const ids = viewed.get(share.root.type) ?? new Set<string>();
    ids.add(share.root.id);
    viewed.set(share.root.type, ids);
  }
  const index = { roots, viewed };
  indexes.set(shares, index);
  return index;
}

/** The records of `type` shared with this person to view only (the shared records themselves, by id), read now. */
export function viewedRoots(type: string, shares: readonly ShareInfo[] = useSharesStore.getState().shares): ReadonlySet<string> {
  return indexOf(shares).viewed.get(type) ?? NONE;
}

/**
 * The same in a component (the web's `useViewedRoots`): a row of a long list asks whether its list
 * is one of them without following every record.
 */
export function useViewedRoots(type: string): ReadonlySet<string> {
  return viewedRoots(type, useSharesStore(selectShares));
}

/**
 * The shared records of `type` themselves (a shared page, list, note or event, not what lies under
 * it), by id, with their share: a row of a list or a tree shows who it is shared with (`RootFaces`).
 */
export function useRootShares(type: string): ReadonlyMap<string, ShareInfo> {
  return indexOf(useSharesStore(selectShares)).roots.get(type) ?? NO_ROOTS;
}
