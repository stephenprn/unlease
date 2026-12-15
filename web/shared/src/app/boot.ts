/**
 * Everything that must be true before the first screen renders: settings
 * read, the database open, every record in memory, and what each app seeds
 * ("Non classé" for Carnet: its module's `boot`).
 *
 * Without IndexedDB (a blocked profile, some private windows) the app still
 * opens and works from memory; the boot result says so, and the app tells the
 * person, because a reload would lose what was written.
 */
import { t } from '@unlease/core/i18n';

import { ownerDecision } from './accounts';
import { forgetSpotlightMemory } from './store/spotlight';
import { handOver, openDatabase, readOwner, readSynced } from './db/database';
import { setOwnerFailed, setOwnerSettled } from './ownerGate';
import { getStorageName } from './env';
import { appData } from '../modules';
import { setFilesDatabase } from './media/files';
import { flushLibrary, loadLibrary, onLeaveAsked, onPendingChange, onRefusedWrite, onStorageError } from './store/records';
import { loadNavUi } from './store/navUi';
import { loadSpotlightMemory } from './store/spotlight';
import { followSettingsElsewhere, loadSettings, restartSetup, useSettingsStore } from './store/settings';
import { setSyncState } from './store/syncStatus';
import { startSync, stopSync } from './sync/loop';
import { askLeave, showError, showRefusal } from './store/ui';

export interface BootResult {
  /** False when nothing will survive a reload. */
  readonly persistent: boolean;
}

let lastStorageWarning = 0;

/**
 * The database's records are the signed-in person's (`ownerDecision`): another person's are emptied,
 * an unnamed one adopted or emptied. False when whose they are could not be read or written while a
 * person is signed in: what is there may be someone else's, so the app stays shut (`setOwnerFailed`)
 * rather than show it or send it under this person's session.
 */
async function takeOwnership(db: IDBDatabase): Promise<boolean> {
  try {
    const stored = await readOwner(db);
    const { empty, owner } = ownerDecision(stored, useSettingsStore.getState().server, stored === null ? await readSynced(db) : false);
    if (empty || owner !== stored) {
      await handOver(db, owner, empty);
      // What the spotlight remembers (opened, typed) was the last person's, whoever comes now.
      forgetSpotlightMemory();
    }
    return true;
  } catch {
    // No one is named (no server, or its key from before accounts): nothing changes hands, left as it is.
    return !useSettingsStore.getState().server?.account;
  }
}

/** Who the settings say is here: a change (a sign-in, a sign-out, here or in another tab) hands the records over. */
const personKey = (): string => {
  const server = useSettingsStore.getState().server;
  return server ? `${server.url} ${server.token ? 'in' : 'out'} ${server.account?.id ?? ''}` : '';
};

let handing: Promise<void> = Promise.resolve();
let opened: IDBDatabase | null = null;

/**
 * Back to the first run from the sign-in screen (« Un autre serveur »): what this browser holds of
 * the person who was signed in goes first, whoever they were, so the app never opens on the records
 * of someone whose session was ended.
 */
export function leaveServer(): Promise<void> {
  setOwnerSettled(false);
  stopSync();
  handing = handing.then(async () => {
    try {
      if (opened) {
        await flushLibrary();
        await handOver(opened, null, true);
        forgetSpotlightMemory();
        await loadLibrary({ db: opened, name: getStorageName() });
        for (const data of appData()) data.boot?.();
      } else {
        await loadLibrary({ db: null, name: getStorageName() });
        for (const data of appData()) data.boot?.();
      }
    } finally {
      restartSetup();
    }
  });
  return handing;
}

/**
 * Another person signed in, or this one out: from that very moment nothing syncs and nothing shows
 * (`ownerGate`), until their records have left this browser's database and the library has been read
 * again from it, whichever tab did the emptying. Then the app starts again, from the new person's.
 */
function followPerson(db: IDBDatabase | null): void {
  let last = personKey();
  useSettingsStore.subscribe(() => {
    const now = personKey();
    if (now === last) return;
    last = now;
    // At once, before anything else runs: a sync started by whoever just signed in waits for the hand-over.
    setOwnerSettled(false);
    stopSync();
    handing = handing.then(async () => {
      let theirs = true;
      try {
        if (db) {
          await flushLibrary();
          theirs = await takeOwnership(db);
          // Read again whoever emptied it: another tab may have, and this one still held the last person's records.
          if (theirs) await loadLibrary({ db, name: getStorageName() });
          if (theirs) for (const data of appData()) data.boot?.();
        } else {
          // No storage (blocked by the browser): what is in memory was the last person's, and goes all the same.
          await loadLibrary({ db: null, name: getStorageName() });
          for (const data of appData()) data.boot?.();
        }
      } catch {
        theirs = false;
      } finally {
        if (!theirs) setOwnerFailed();
        // Still the person this hand-over was for: the app is theirs.
        else if (personKey() === now) {
          setOwnerSettled(true);
          startSync();
        }
      }
    });
  });
}

export async function boot(): Promise<BootResult> {
  loadSettings();
  followSettingsElsewhere();
  for (const data of appData()) data.load?.();
  loadNavUi();
  loadSpotlightMemory();
  const db = await openDatabase(getStorageName()).catch(() => null);
  // What this browser holds is one person's: another person's records go before anything is read.
  if (db && !(await takeOwnership(db))) setOwnerFailed();
  // Asks the browser never to clear this site's storage on its own: edits and files not yet sent live there.
  void navigator.storage?.persist?.().catch(() => false);
  setFilesDatabase(db);
  await loadLibrary({ db, name: getStorageName() });
  for (const data of appData()) data.boot?.();
  opened = db;
  followPerson(db);

  onPendingChange(pending => setSyncState({ pending }));
  // A write kept off what someone shares (to view only, or by a purge): said once, never silently dropped.
  onRefusedWrite((share, purged) => {
    if (purged) showRefusal(t('What {owner} shares with you was left as it is.', { owner: share.owner.name }));
    else showRefusal(t('{owner} shares this with you to view: it was not changed.', { owner: share.owner.name }));
  });
  // Something of someone else's put away here: asked first, never written (`LeaveDialog`).
  onLeaveAsked(askLeave);
  onStorageError(() => {
    // Once a minute at most: a full disk fails every write.
    if (Date.now() - lastStorageWarning < 60_000) return;
    lastStorageWarning = Date.now();
    showError(t('Can’t save on this device: the browser’s storage is full or blocked.'));
  });
  // Write-behind storage: commit what is queued when the page goes away.
  window.addEventListener('pagehide', () => void flushLibrary());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushLibrary();
  });
  return { persistent: db !== null };
}
