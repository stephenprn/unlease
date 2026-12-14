/**
 * The people of the server, from this app: who the server says is signed in is kept only for the
 * token it was asked with, a sibling app's connection gives this app a session of its own or
 * nothing (its token only from a server without accounts), and the server key a phone held before
 * accounts is offered to its own server alone.
 */
import type { AccountView } from '@unlease/core/sync/accounts';

import { fetchMe, heldServerKey, rememberServerKey, siblingSession } from '../accounts';
import { useSettingsStore } from '../store/settingsStore';
import { SyncError } from '../sync/transport';

jest.mock('../store/library', () => ({ ownApp: () => 'notes', activeLibrary: () => ({ onLocalWrite: () => () => undefined }), syncedTypes: () => [] }));
jest.mock('../../data/repositories/stateRepository', () => ({ readPreferences: () => ({}), writePreference: () => undefined, readSyncState: () => null, writeSyncState: () => undefined }));

const LEA: AccountView = { id: 'u-lea', name: 'Léa', username: 'lea', color: 'peach', role: 'admin', mustChangePassword: false, serverKey: false, founding: true };
const TOM: AccountView = { id: 'u-tom', name: 'Tom', username: 'tom', color: 'sky', role: 'member', mustChangePassword: false, serverKey: false, founding: false };
const URL = 'https://unlease.example.org';

const json = (value: unknown, status = 200) => ({ ok: status < 300, status, json: async () => value, clone: () => json(value, status) }) as unknown as Response;
/** What the server answers, by path; a path left out fails as an unreachable server does. */
function server(routes: Record<string, () => Response | Promise<Response>>): jest.SpyInstance {
  return jest.spyOn(global, 'fetch').mockImplementation(async url => {
    const path = String(url).slice(URL.length);
    const route = routes[path];
    if (!route) throw new TypeError('Network request failed');
    return route();
  });
}

beforeEach(() => useSettingsStore.setState({ server: null }));
afterEach(() => jest.restoreAllMocks());

describe('who the server says is signed in', () => {
  it('is kept for the token it was asked with', async () => {
    useSettingsStore.setState({ server: { url: URL, token: 'lea-token' } });
    server({ '/api/auth/me': () => json(LEA) });
    await fetchMe({ url: URL, token: 'lea-token' });
    expect(useSettingsStore.getState().server?.account).toEqual(LEA);
  });

  it('is dropped when someone else signed in while it was asked', async () => {
    useSettingsStore.setState({ server: { url: URL, token: 'lea-token', account: LEA } });
    let answer: (response: Response) => void = () => undefined;
    server({ '/api/auth/me': () => new Promise<Response>(resolve => (answer = resolve)) });
    const asked = fetchMe({ url: URL, token: 'lea-token', account: LEA });
    // Tom signs in on this phone before the answer about Léa's session lands.
    useSettingsStore.setState({ server: { url: URL, token: 'tom-token', account: TOM } });
    await new Promise(resolve => setTimeout(resolve, 0));
    answer(json({ ...LEA, name: 'Léa B.' }));
    await asked;
    expect(useSettingsStore.getState().server).toEqual({ url: URL, token: 'tom-token', account: TOM });
  });
});

describe('a sibling app’s connection', () => {
  const sibling = { url: URL, token: 'sibling-token' };
  const health = (accounts: boolean) => () => json({ ok: true, analysis: false, version: '1', ...(accounts ? { accounts: { claim: false } } : {}) });

  it('gives this app a session of its own for the same person', async () => {
    const fetched = server({ '/api/health': health(true), '/api/auth/sibling': () => json({ token: 'own-session-token-0001', account: TOM }) });
    expect(await siblingSession(sibling)).toEqual({ url: URL, token: 'own-session-token-0001', account: TOM });
    // Asked with the sibling's token, which this app never keeps.
    const asked = fetched.mock.calls.find(call => String(call[0]).endsWith('/api/auth/sibling'))!;
    expect((asked[1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer sibling-token' });
  });

  it('is taken as it is only from a server that has no accounts', async () => {
    server({ '/api/health': health(false) });
    expect(await siblingSession(sibling)).toEqual({ url: URL, token: 'sibling-token' });
  });

  it('gives nothing when the server has accounts and no session could be opened: never the sibling’s token', async () => {
    // The network drops between the two requests.
    server({ '/api/health': health(true) });
    await expect(siblingSession(sibling)).rejects.toBeInstanceOf(SyncError);
    // The sibling's own session ended.
    jest.restoreAllMocks();
    server({ '/api/health': health(true), '/api/auth/sibling': () => json({ error: 'unauthorized' }, 401) });
    await expect(siblingSession(sibling)).rejects.toMatchObject({ kind: 'unauthorized' });
    // An answer that is no session.
    jest.restoreAllMocks();
    server({ '/api/health': health(true), '/api/auth/sibling': () => json({}) });
    await expect(siblingSession(sibling)).rejects.toMatchObject({ kind: 'protocol' });
  });

  it('gives nothing when the server cannot be reached at all', async () => {
    server({});
    await expect(siblingSession(sibling)).rejects.toMatchObject({ kind: 'network' });
  });
});

describe('the server key held before accounts', () => {
  it('is offered to its own server only', () => {
    rememberServerKey(URL, 'the-key');
    expect(heldServerKey(URL)).toBe('the-key');
    expect(heldServerKey('https://other.example.org')).toBe('');
  });
});
