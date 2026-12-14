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

/**
 * The records of `type` shared with this person to view only (the shared records themselves, by
 * id): a row of a long list asks whether its list is one of them without following every record.
 */
export function useViewedRoots(type: string): ReadonlySet<string> {
  return indexOf(useSharesStore(selectShares)).viewed.get(type) ?? NONE;
}

/**
 * The shared records of `type` themselves (a shared page, list, note or event, not what lies under
 * it), by id, with their share: a row of a list or a tree shows who it is shared with.
 */
export function useRootShares(type: string): ReadonlyMap<string, ShareInfo> {
  return indexOf(useSharesStore(selectShares)).roots.get(type) ?? NO_ROOTS;
}
