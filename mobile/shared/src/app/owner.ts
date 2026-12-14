/**
 * What this app's database holds belongs to one person (the web's `boot.ts`): it names them, and at
 * start, and whenever the person signed in changes (a sign-in, a sign-out, a sibling app's session
 * taken), another person's records (with the changes and files not sent, the cursor, the epoch) are
 * emptied before anything reads them, so one person's data never syncs into another's. Signing out
 * on purpose empties them; a session that ended keeps them for the same person (`ownerDecision`).
 *
 * Between two people nothing syncs and nothing shows (`ownerGate`): the gate shuts in the settings'
 * change itself, every exchange still out is given up (`stopSync`), and it opens once the records
 * are the new person's and the library has been read again from them. op-sqlite is synchronous, so
 * all of it happens inside the change that called for it; a hand-over that fails leaves the gate shut.
 */
import { handOver, readOwner, readSynced } from '@shared/data/repositories/ownerRepository';
import { removePath } from '@shared/platform/media';

import { ownerDecision } from './accounts';
import { closeLock, receiveLock } from './lock';
import { personKey, settleOwner } from './ownerGate';
import { restartSetup, useSettingsStore } from './store/settingsStore';
import { setShares } from './store/sharesStore';
import { setSyncState } from './store/syncStore';
import { isSyncRunning, startSync, stopSync } from './sync/syncManager';

/** Drops everything the last person left on this phone and names `owner`: their records, changes and files not sent, the sync's state, their lock and shares. */
function emptyFor(owner: string | null): void {
  // Nothing of the last person goes out, or comes in, under the next one's session.
  stopSync();
  const files = handOver(owner, true);
  for (const path of files) void removePath(path).catch(() => undefined);
  // The last person's lock, shares and sync state go with their records (the shares' cursors and tag left with the sync's table).
  receiveLock(undefined);
  closeLock();
  setShares([]);
  setSyncState({ pending: 0, lastSyncAt: null, message: null });
}

/** The database's records are the signed-in person's (`ownerDecision`): another person's are emptied, an unnamed one adopted or emptied. Whether it was emptied. */
function takeOwnership(): boolean {
  try {
    const stored = readOwner();
    const { empty, owner } = ownerDecision(stored, useSettingsStore.getState().server, stored === null ? readSynced() : false);
    if (!empty && owner === stored) return false;
    if (empty) emptyFor(owner);
    else handOver(owner, false);
    return empty;
  } catch {
    // Unreadable: left as it is, rather than lose it.
    return false;
  }
}

/**
 * At start (each app's bootstrap, before the library's first load): the records are made the
 * signed-in person's, and from here the gate holds. Whether they were emptied.
 */
export function claimLocalData(): boolean {
  const emptied = takeOwnership();
  settleOwner();
  return emptied;
}

let unsubscribe: (() => void) | null = null;
/** How the app reads its library again from the database (and seeds what it seeds), as its bootstrap gave it. */
let reloadLibrary: (() => void) | null = null;

/**
 * From start (each app's bootstrap, after `claimLocalData` and the library's first load): another
 * person signed in, or this one out, and their records leave this phone; `reload` reads the library
 * again from the emptied database (and seeds what the app seeds: Carnet's « Non classé »).
 */
export function followPerson(reload: () => void): void {
  let last = personKey();
  reloadLibrary = reload;
  unsubscribe?.();
  unsubscribe = useSettingsStore.subscribe(() => {
    const now = personKey();
    if (now === last) return;
    last = now;
    // The gate is shut already (it reads the settings). What is still out was asked for the last person.
    const wasRunning = isSyncRunning();
    stopSync();
    try {
      if (takeOwnership()) reload();
    } catch {
      // The library could not be read again: what is in memory is still the last person's, and the gate stays shut on it.
      return;
    }
    // Theirs now, and read again: the app is this person's.
    settleOwner();
    // A loop cut by the hand-over starts again for them (a sign-in's own screen starts it otherwise).
    if (wasRunning) startSync();
  });
}

/**
 * Back to the first run from the sign-in screen (« Un autre serveur »): what this phone holds of the
 * person who was signed in goes first, whoever they were, so the app never opens on the records of
 * someone whose session ended, nor sends them to the next server.
 */
export function leaveServer(): void {
  try {
    emptyFor(null);
    reloadLibrary?.();
  } finally {
    restartSetup();
  }
}

/** Test seam. */
export function stopFollowingPerson(): void {
  unsubscribe?.();
  unsubscribe = null;
  reloadLibrary = null;
}
