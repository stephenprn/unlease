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
import { handOver, openDatabase, readOwner } from './db/database';
import { getStorageName } from './env';
import { appData } from '../modules';
import { setFilesDatabase } from './media/files';
import { flushLibrary, loadLibrary, onPendingChange, onStorageError } from './store/records';
import { loadNavUi } from './store/navUi';
import { loadSpotlightMemory } from './store/spotlight';
import { followSettingsElsewhere, loadSettings, useSettingsStore } from './store/settings';
import { setSyncState } from './store/syncStatus';
import { startSync, stopSync } from './sync/loop';
import { showError } from './store/ui';

export interface BootResult {
  /** False when nothing will survive a reload. */
  readonly persistent: boolean;
}

let lastStorageWarning = 0;

/** The database's records are the signed-in person's (`ownerDecision`): another person's are emptied, an unnamed one adopted. Whether it was emptied. */
async function takeOwnership(db: IDBDatabase): Promise<boolean> {
  try {
    const stored = await readOwner(db);
    const { empty, owner } = ownerDecision(stored, useSettingsStore.getState().server);
    if (empty || owner !== stored) await handOver(db, owner, empty);
    return empty;
  } catch {
    // Unreadable: left as it is, rather than lose it.
    return false;
  }
}

/** Who the settings say is here: a change (a sign-in, a sign-out, here or in another tab) hands the records over. */
const personKey = (): string => {
  const server = useSettingsStore.getState().server;
  return server ? `${server.url} ${server.token ? 'in' : 'out'} ${server.account?.id ?? ''}` : '';
};

let handing: Promise<void> = Promise.resolve();

/** Another person signed in, or this one out: their records leave this browser, and the app starts again from the new person's. */
function followPerson(db: IDBDatabase | null): void {
  let last = personKey();
  useSettingsStore.subscribe(() => {
    const now = personKey();
    if (now === last) return;
    last = now;
    handing = handing.then(async () => {
      if (!db) return;
      stopSync();
      await flushLibrary();
      if (!(await takeOwnership(db))) {
        startSync();
        return;
      }
      await loadLibrary({ db, name: getStorageName() });
      for (const data of appData()) data.boot?.();
      startSync();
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
  if (db) await takeOwnership(db);
  // Asks the browser never to clear this site's storage on its own: edits and files not yet sent live there.
  void navigator.storage?.persist?.().catch(() => false);
  setFilesDatabase(db);
  await loadLibrary({ db, name: getStorageName() });
  for (const data of appData()) data.boot?.();
  followPerson(db);

  onPendingChange(pending => setSyncState({ pending }));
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
