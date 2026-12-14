/**
 * Whose records this phone's database holds (`app/owner`): the person's id, kept in the sync's own
 * table, and the hand-over that empties another person's records before anything reads them.
 */
import { run, selectAll, selectOne, transaction } from '../db/database';

const OWNER = 'owner';

export function readOwner(): string | null {
  return selectOne<{ value: string }>('SELECT value FROM sync_state WHERE key = ?', [OWNER])?.value ?? null;
}

/**
 * Whether this database ever synced with a server (it holds a cursor or a dataset's name): with no
 * owner named, it is from before accounts, and the first account's.
 */
export function readSynced(): boolean {
  const value = (key: string): string | null => selectOne<{ value: string }>('SELECT value FROM sync_state WHERE key = ?', [key])?.value ?? null;
  return Number(value('cursor') ?? '0') > 0 || value('epoch') !== null;
}

/**
 * Names the database's owner; `empty` first drops everything the last one left (their records, the
 * changes and files not sent, the cursor, the epoch, this device's clock node), in one transaction: a
 * crash leaves either the old person's whole or nothing. Returns the paths of the files that were
 * kept for upload, for the caller to remove from the disk.
 */
export function handOver(owner: string | null, empty: boolean): string[] {
  return transaction(() => {
    const paths = empty ? selectAll<{ path: string }>('SELECT path FROM local_files').map(row => row.path) : [];
    if (empty) {
      run('DELETE FROM records');
      run('DELETE FROM sync_state');
      run('DELETE FROM local_files');
      run('DELETE FROM scheduled_reminders');
    }
    if (owner === null) run('DELETE FROM sync_state WHERE key = ?', [OWNER]);
    else run('INSERT INTO sync_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [OWNER, owner]);
    return paths;
  });
}
