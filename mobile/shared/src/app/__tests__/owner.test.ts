/**
 * What this app's database holds is one person's: a phone from before accounts adopts its person, a
 * sign-in as someone else empties the last person's records (with their unsent changes, files and
 * cursor) before anything reads them, a session that ended keeps them for the same person, and
 * signing out on purpose empties them.
 */
import type { AccountView } from '@unlease/core/sync/accounts';

import { closeDatabase, openDatabase, run, selectOne } from '../../data/db/database';
import { readOwner } from '../../data/repositories/ownerRepository';
import { readSyncState, writeSyncState } from '../../data/repositories/stateRepository';
import { loadLocalFiles, saveLocalFile } from '../../data/repositories/fileRepository';
import { ownerDecision } from '../accounts';
import { claimLocalData, followPerson, stopFollowingPerson } from '../owner';
import { forgetSession, setServer, useSettingsStore, type ServerConfig } from '../store/settingsStore';

jest.mock('../store/library', () => ({ ownApp: () => 'notes', activeLibrary: () => ({ onLocalWrite: () => () => undefined }), syncedTypes: () => [] }));

const LEA: AccountView = { id: 'u-lea', name: 'Léa', username: 'lea', color: 'peach', role: 'admin', mustChangePassword: false, serverKey: false };
const TOM: AccountView = { id: 'u-tom', name: 'Tom', username: 'tom', color: 'sky', role: 'member', mustChangePassword: false, serverKey: false };
const URL = 'https://unlease.example.org';

const records = (): number => Number(selectOne<{ n: number }>('SELECT COUNT(*) AS n FROM records')?.n ?? 0);

function holdSomething(): void {
  run("INSERT INTO records (type, id, fields, clocks, pending) VALUES ('note', 'n1', '{}', '{}', 1)");
  writeSyncState('cursor', '42');
  writeSyncState('epoch', 'e1');
  saveLocalFile({ id: 'f1', path: '/data/photo.jpg', mime: 'image/jpeg' }, 1);
}

beforeEach(() => {
  closeDatabase();
  openDatabase({ name: 'owner.sqlite' });
  useSettingsStore.setState({ server: null });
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
});
