/**
 * What this app's database holds is one person's: a phone from before accounts is the first
 * account's (one that never synced, whoever signs in), a sign-in as someone else empties the last
 * person's records (with their unsent changes, files and cursor) before anything reads them, a
 * session that ended keeps them for the same person, and signing out on purpose empties them.
 * Between two people the gate is shut: from the settings' change itself to the library read again.
 */
import type { AccountView } from '@unlease/core/sync/accounts';

import { closeDatabase, openDatabase, run, selectOne } from '../../data/db/database';
import { readOwner, readSynced } from '../../data/repositories/ownerRepository';
import { readSyncState, writeSyncState } from '../../data/repositories/stateRepository';
import { loadLocalFiles, saveLocalFile } from '../../data/repositories/fileRepository';
import { ownerDecision } from '../accounts';
import { claimLocalData, followPerson, leaveServer, stopFollowingPerson } from '../owner';
import { ownerSettled, resetOwnerGate } from '../ownerGate';
import { forgetSession, setServer, useSettingsStore, type ServerConfig } from '../store/settingsStore';

jest.mock('../store/library', () => ({ ownApp: () => 'notes', activeLibrary: () => ({ onLocalWrite: () => () => undefined }), syncedTypes: () => [] }));

const LEA: AccountView = { id: 'u-lea', name: 'Léa', username: 'lea', color: 'peach', role: 'admin', mustChangePassword: false, serverKey: false, founding: true };
const TOM: AccountView = { id: 'u-tom', name: 'Tom', username: 'tom', color: 'sky', role: 'member', mustChangePassword: false, serverKey: false, founding: false };
const URL = 'https://unlease.example.org';

const records = (): number => Number(selectOne<{ n: number }>('SELECT COUNT(*) AS n FROM records')?.n ?? 0);

/** Records, a file to send, and (unless `synced` is false) the marks of a sync: a cursor and the server's dataset. */
function holdSomething(synced = true): void {
  run("INSERT INTO records (type, id, fields, clocks, pending) VALUES ('note', 'n1', '{}', '{}', 1)");
  if (synced) {
    writeSyncState('cursor', '42');
    writeSyncState('epoch', 'e1');
  }
  saveLocalFile({ id: 'f1', path: '/data/photo.jpg', mime: 'image/jpeg' }, 1);
}

beforeEach(() => {
  closeDatabase();
  openDatabase({ name: 'owner.sqlite' });
  useSettingsStore.setState({ server: null, onboarded: true });
  resetOwnerGate();
});

afterEach(() => stopFollowingPerson());

describe('whose records these are', () => {
  const at = (server: Partial<ServerConfig> | null): ServerConfig | null => (server ? { url: URL, token: 't', ...server } : null);

  it('changes nothing without a server', () => {
    expect(ownerDecision('u-lea', null)).toEqual({ empty: false, owner: 'u-lea' });
  });

  it('adopts an unnamed database for the person signed in, and empties another person’s', () => {
    expect(ownerDecision(null, at({ account: LEA }))).toEqual({ empty: false, owner: 'u-lea' });
    expect(ownerDecision('u-lea', at({ account: LEA }))).toEqual({ empty: false, owner: 'u-lea' });
    expect(ownerDecision('u-tom', at({ account: LEA }))).toEqual({ empty: true, owner: 'u-lea' });
  });

  it('gives what synced before accounts to the first account alone, and what never synced to whoever signs in', () => {
    expect(ownerDecision(null, at({ account: LEA }), true)).toEqual({ empty: false, owner: 'u-lea' });
    expect(ownerDecision(null, at({ account: TOM }), true)).toEqual({ empty: true, owner: 'u-tom' });
    expect(ownerDecision(null, at({ account: TOM }), false)).toEqual({ empty: false, owner: 'u-tom' });
    // The server key, before the server said whose it is: left as it is.
    expect(ownerDecision(null, at({}), true)).toEqual({ empty: false, owner: null });
    // A named database is its person's, synced or not.
    expect(ownerDecision('u-tom', at({ account: TOM }), true)).toEqual({ empty: false, owner: 'u-tom' });
  });

  it('leaves a phone holding the server key as it is until the server says whose it is', () => {
    expect(ownerDecision(null, at({}))).toEqual({ empty: false, owner: null });
    expect(ownerDecision('u-lea', at({}))).toEqual({ empty: false, owner: 'u-lea' });
  });

  it('keeps them for the same person when the session ended, and empties them when signed out on purpose', () => {
    expect(ownerDecision('u-lea', at({ token: '', account: LEA }))).toEqual({ empty: false, owner: 'u-lea' });
    expect(ownerDecision('u-lea', at({ token: '' }))).toEqual({ empty: true, owner: null });
  });
});

describe('the hand-over', () => {
  it('names the person at start, then empties their records when someone else signs in', () => {
    holdSomething();
    setServer({ url: URL, token: 'lea-token', account: LEA });
    expect(claimLocalData()).toBe(false);
    expect(readOwner()).toBe('u-lea');
    expect(records()).toBe(1);

    const reload = jest.fn();
    followPerson(reload);
    // The session ends (a password changed elsewhere): Léa's unsent edits wait for her.
    forgetSession(true);
    expect(reload).not.toHaveBeenCalled();
    expect(records()).toBe(1);
    expect(readSyncState('cursor')).toBe('42');

    // Tom signs in on this phone: Léa's records, files, cursor and epoch go before anything reads them.
    setServer({ url: URL, token: 'tom-token', account: TOM });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(records()).toBe(0);
    expect(loadLocalFiles()).toEqual([]);
    expect(readSyncState('cursor')).toBeNull();
    expect(readSyncState('epoch')).toBeNull();
    expect(readOwner()).toBe('u-tom');
  });

  it('keeps everything for the same person signing in again, and empties it when they sign out on purpose', () => {
    holdSomething();
    setServer({ url: URL, token: 'lea-token', account: LEA });
    claimLocalData();
    const reload = jest.fn();
    followPerson(reload);
    forgetSession(true);
    setServer({ url: URL, token: 'lea-token-2', account: LEA });
    expect(reload).not.toHaveBeenCalled();
    expect(records()).toBe(1);

    forgetSession(false);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(records()).toBe(0);
    expect(readOwner()).toBeNull();
  });

  it('adopts a phone from before accounts once the server says whose its key is', () => {
    holdSomething();
    setServer({ url: URL, token: 'server-key' });
    expect(claimLocalData()).toBe(false);
    expect(readOwner()).toBeNull();
    const reload = jest.fn();
    followPerson(reload);
    // `/api/auth/me` answered: the server key is the first account's.
    useSettingsStore.setState({ server: { url: URL, token: 'server-key', account: { ...LEA, serverKey: true } } });
    expect(readOwner()).toBe('u-lea');
    expect(records()).toBe(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it('empties a phone that synced before accounts when anyone but the first account signs in', () => {
    holdSomething();
    expect(readSynced()).toBe(true);
    setServer({ url: URL, token: 'tom-token', account: TOM });
    expect(claimLocalData()).toBe(true);
    expect(records()).toBe(0);
    expect(loadLocalFiles()).toEqual([]);
    expect(readSynced()).toBe(false);
    expect(readOwner()).toBe('u-tom');
  });

  it('gives a phone that kept everything to itself to whoever signs in', () => {
    holdSomething(false);
    expect(readSynced()).toBe(false);
    setServer({ url: URL, token: 'tom-token', account: TOM });
    expect(claimLocalData()).toBe(false);
    expect(records()).toBe(1);
    expect(readOwner()).toBe('u-tom');
  });
});

describe('between two people', () => {
  it('shuts the gate in the change itself, before any other listener, until the library is read again', () => {
    holdSomething();
    setServer({ url: URL, token: 'lea-token', account: LEA });
    claimLocalData();
    expect(ownerSettled()).toBe(true);
    // A listener of the settings that came before the hand-over's (the suite link, the background sync): what it sees.
    const seen: boolean[] = [];
    const earlier = useSettingsStore.subscribe(() => seen.push(ownerSettled()));
    const duringReload: boolean[] = [];
    followPerson(() => duringReload.push(ownerSettled()));

    setServer({ url: URL, token: 'tom-token', account: TOM });
    earlier();
    // Shut for whoever ran first, shut while the library was read again, open once it is Tom's.
    expect(seen).toEqual([false]);
    expect(duringReload).toEqual([false]);
    expect(ownerSettled()).toBe(true);
    expect(readOwner()).toBe('u-tom');
  });

  it('stays shut when the settings name someone the records were never handed to', () => {
    setServer({ url: URL, token: 'lea-token', account: LEA });
    claimLocalData();
    // Nothing follows the person here: the records are still Léa's.
    useSettingsStore.setState({ server: { url: URL, token: 'tom-token', account: TOM } });
    expect(ownerSettled()).toBe(false);
    // The same person's name or colour changing is no change of person.
    useSettingsStore.setState({ server: { url: URL, token: 'lea-token', account: { ...LEA, name: 'Léa B.' } } });
    expect(ownerSettled()).toBe(true);
  });

  it('stays shut when the library cannot be read again', () => {
    holdSomething();
    setServer({ url: URL, token: 'lea-token', account: LEA });
    claimLocalData();
    followPerson(() => {
      throw new Error('unreadable');
    });
    setServer({ url: URL, token: 'tom-token', account: TOM });
    expect(records()).toBe(0);
    expect(ownerSettled()).toBe(false);
  });
});

describe('another server, from the sign-in screen', () => {
  it('empties what this phone holds of the person whose session ended, then goes back to the first run', () => {
    holdSomething();
    setServer({ url: URL, token: 'lea-token', account: LEA });
    claimLocalData();
    const reload = jest.fn(() => {
      // Read again from the emptied database, before the first run shows.
      expect(records()).toBe(0);
      expect(useSettingsStore.getState().server).not.toBeNull();
    });
    followPerson(reload);
    forgetSession(true);
    expect(records()).toBe(1);

    leaveServer();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(records()).toBe(0);
    expect(loadLocalFiles()).toEqual([]);
    expect(readSyncState('cursor')).toBeNull();
    expect(readOwner()).toBeNull();
    expect(useSettingsStore.getState().server).toBeNull();
    expect(useSettingsStore.getState().onboarded).toBe(false);
    expect(ownerSettled()).toBe(true);
  });
});
