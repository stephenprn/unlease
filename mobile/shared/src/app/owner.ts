/**
 * What this app's database holds belongs to one person (the web's `boot.ts`): it names them, and at
 * start, and whenever the person signed in changes (a sign-in, a sign-out), another person's records
 * (with the changes and files not sent, the cursor, the epoch) are emptied before anything reads
 * them, so one person's data never syncs into another's. Signing out on purpose empties them; a
 * session that ended keeps them for the same person (`ownerDecision`).
 *
 * op-sqlite is synchronous, so a hand-over happens inside the settings' change that called for it:
 * nothing reads the records in between.
 */
import { handOver, readOwner } from '@shared/data/repositories/ownerRepository';
import { removePath } from '@shared/platform/media';

import { ownerDecision } from './accounts';
import { closeLock, receiveLock } from './lock';
import { useSettingsStore } from './store/settingsStore';
import { setShares } from './store/sharesStore';
import { setSyncState } from './store/syncStore';
import { stopSync } from './sync/syncManager';

/** The database's records are the signed-in person's: another person's are emptied, an unnamed one adopted. Whether it was emptied. */
export function claimLocalData(): boolean {
  try {
    const stored = readOwner();
    const { empty, owner } = ownerDecision(stored, useSettingsStore.getState().server);
    if (!empty && owner === stored) return false;
    // Nothing of the last person goes out under the next one's session.
    if (empty) stopSync();
    const files = handOver(owner, empty);
    for (const path of files) void removePath(path).catch(() => undefined);
    if (empty) {
      // The last person's lock, shares and sync state go with their records (the shares' cursors and tag left with the sync's table).
      receiveLock(undefined);
      closeLock();
      setShares([]);
      setSyncState({ pending: 0, lastSyncAt: null, message: null });
    }
    return empty;
  } catch {
    // Unreadable: left as it is, rather than lose it.
    return false;
  }
}

/** Who the settings say is here: a change (a sign-in, a sign-out) hands the records over. */
const personKey = (): string => {
  const server = useSettingsStore.getState().server;
  return server ? `${server.url} ${server.token ? 'in' : 'out'} ${server.account?.id ?? ''}` : '';
};

let unsubscribe: (() => void) | null = null;

/**
 * From start (each app's bootstrap, after `claimLocalData` and the library's first load): another
 * person signed in, or this one out, and their records leave this phone; `reload` reads the library
 * again from the emptied database (and seeds what the app seeds: Carnet's « Non classé »).
 */
export function followPerson(reload: () => void): void {
  let last = personKey();
  unsubscribe?.();
  unsubscribe = useSettingsStore.subscribe(() => {
    const now = personKey();
    if (now === last) return;
    last = now;
    if (claimLocalData()) reload();
  });
}

/** Test seam. */
export function stopFollowingPerson(): void {
  unsubscribe?.();
  unsubscribe = null;
}
