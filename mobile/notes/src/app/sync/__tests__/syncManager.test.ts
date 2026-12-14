import type { SyncRequest } from '@unlease/core/sync/protocol';
import { schemaFingerprint } from '@unlease/core/sync/schema';
import { closeDatabase, openDatabase } from '@shared/data/db/database';
import { countPending } from '@shared/data/repositories/recordRepository';
import { readSyncState, writeSyncState } from '@shared/data/repositories/stateRepository';

import { formatHlc } from '@unlease/core/sync/hlc';
import type { ShareInfo } from '@unlease/core/sync/sharing';
import { loadAllRecords } from '@shared/data/repositories/recordRepository';
import { useSharesStore } from '@shared/app/store/sharesStore';
import { claimLocalData, followPerson, stopFollowingPerson } from '@shared/app/owner';
import { ownerSettled, resetOwnerGate } from '@shared/app/ownerGate';

import { createNote, ensureInbox, updateNote } from '../../store/actions';
import { loadLibrary, resetLibrary, useLibraryStore } from '../../store/libraryStore';
import { useSettingsStore } from '@shared/app/store/settingsStore';
import { useSyncStore } from '@shared/app/store/syncStore';
import { addSyncTask, flushNow, isSyncRunning, onBeforePause, pauseSync, pendingCount, pullNow, startBackgroundSync, startSync, stopSync, syncInBackground } from '@shared/app/sync/syncManager';
import { syncSoonInBackground } from '@shared/platform/backgroundSync';

jest.mock('@shared/platform/backgroundSync', () => ({
  configureBackgroundSync: jest.fn(),
  noteBackgroundSync: jest.fn(),
  syncSoonInBackground: jest.fn(),
  reportBackgroundSync: jest.fn(),
}));

const json = (value: unknown, status = 200) => ({ ok: status < 300, status, json: async () => value }) as unknown as Response;
const requests: SyncRequest[] = [];

beforeEach(() => {
  closeDatabase();
  resetLibrary();
  openDatabase({ name: 'test.sqlite' });
  loadLibrary(1_000);
  ensureInbox();
  resetOwnerGate();
  requests.length = 0;
  useSettingsStore.setState({ server: { url: 'https://carnet.test', token: 'jeton' }, reading: null });
  (syncSoonInBackground as jest.Mock).mockClear();
  useSyncStore.setState({ phase: 'local', lastSyncAt: null, pending: 0, message: null });
  jest.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
    if (!String(url).endsWith('/api/sync')) return json({});
    const body = JSON.parse(String(init?.body)) as SyncRequest;
    requests.push(body);
    // A long-poll is held until the loop gives it up, as the server does.
    if (body.wait) await new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    return json({ records: [], cursor: 0, more: false, serverTime: Date.now() });
  });
});

afterEach(() => {
  stopSync();
  stopFollowingPerson();
  jest.restoreAllMocks();
});

const pushed = (id: string, title: string) => requests.some(request => request.records.some(record => record.id === id && record.fields.title === title));

async function until(condition: () => boolean, timeout = 4_000): Promise<void> {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeout) throw new Error('timed out');
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

describe('going to the background', () => {
  it('sends what was just typed, and what is written while in the background', async () => {
    startSync();
    await until(() => countPending() === 0);
    const id = createNote({ kind: 'text', title: 'avant' });
    let typed = 'tapé, pas encore enregistré';
    const unsubscribe = onBeforePause(() => {
      if (typed) updateNote(id, { title: typed });
      typed = '';
    });
    await pauseSync();
    unsubscribe();
    expect(pushed(id, 'tapé, pas encore enregistré')).toBe(true);
    // An editor's debounced save, or a reminder answered from its notification, after leaving.
    updateNote(id, { title: 'après' });
    await until(() => pushed(id, 'après'));
    await until(() => countPending() === 0);
  });

  it('pushes at once from a headless start (a reminder answered while the app is closed)', async () => {
    const id = createNote({ kind: 'text', title: 'rappel fait' });
    await flushNow();
    expect(pushed(id, 'rappel fait')).toBe(true);
    expect(countPending()).toBe(0);
  });
});

describe('a server stopping to restart', () => {
  it('comes back when the server said to, not after a longer backoff', async () => {
    const asked: number[] = [];
    (global.fetch as jest.Mock).mockImplementation(async (url: string) => {
      if (!String(url).endsWith('/api/sync')) return json({});
      asked.push(Date.now());
      if (asked.length === 1) return { ok: false, status: 503, headers: new Headers({ 'Retry-After': '1' }), json: async () => ({ error: 'server stopping' }) } as unknown as Response;
      return json({ records: [], cursor: 0, more: false, serverTime: Date.now() });
    });
    createNote({ kind: 'text', title: 'pendant le redémarrage' });
    startSync();
    await until(() => asked.length >= 2, 3_000);
    expect(asked[1]! - asked[0]!).toBeGreaterThanOrEqual(900);
    expect(asked[1]! - asked[0]!).toBeLessThan(1_800);
    await until(() => countPending() === 0);
  });
});

describe('the record types this app syncs', () => {
  it('names Carnet’s types in every exchange, and pulls again from the start when the list it pulled with changes', async () => {
    // A phone of before the split: a cursor kept with no list beside it (every type).
    writeSyncState('cursor', '42');
    (global.fetch as jest.Mock).mockImplementation(async (url: string, init?: RequestInit) => {
      if (!String(url).endsWith('/api/sync')) return json({});
      const body = JSON.parse(String(init?.body)) as SyncRequest;
      requests.push(body);
      return json({ records: [], cursor: 50, more: false, serverTime: Date.now() });
    });
    createNote({ kind: 'text', title: 'types' });
    await flushNow();
    // Carnet's own, Contacts' and Agenda's (the people and the events its notes mention, `APPS.notes.reads`).
    expect(requests[0]!.types).toEqual(['attachment', 'calendarEvent', 'calendarFeed', 'calendarLabel', 'calendarShare', 'check', 'contact', 'contactLabel', 'label', 'link', 'linkTemplate', 'lock', 'note']);
    // Not one of Pages'.
    expect(requests[0]!.types).not.toContain('block');
    expect(requests[0]!.since).toBe(0);
    // Kept with its list from now on: the next exchange goes on from there.
    expect(readSyncState('cursorTypes')).toBe('attachment,calendarEvent,calendarFeed,calendarLabel,calendarShare,check,contact,contactLabel,label,link,linkTemplate,lock,note');
    createNote({ kind: 'text', title: 'encore' });
    await flushNow();
    expect(requests[1]!.since).toBe(50);
    // Another list (an app turned on, a newer build): from the start again.
    writeSyncState('cursorTypes', 'note');
    createNote({ kind: 'text', title: 'autre liste' });
    await flushNow();
    expect(requests[2]!.since).toBe(0);
  });

  it('pulls again from the start after a build that knows more of those types (a field, a value)', async () => {
    (global.fetch as jest.Mock).mockImplementation(async (url: string, init?: RequestInit) => {
      if (!String(url).endsWith('/api/sync')) return json({});
      requests.push(JSON.parse(String(init?.body)) as SyncRequest);
      return json({ records: [], cursor: 50, more: false, serverTime: Date.now() });
    });
    createNote({ kind: 'text', title: 'un' });
    await flushNow();
    const types = requests[0]!.types!;
    expect(readSyncState('cursorSchema')).toBe(schemaFingerprint(types));
    createNote({ kind: 'text', title: 'deux' });
    await flushNow();
    expect(requests[1]!.since).toBe(50);
    // What an older build kept: it dropped from what it pulled what it did not know.
    writeSyncState('cursorSchema', 'an-older-build');
    createNote({ kind: 'text', title: 'trois' });
    await flushNow();
    expect(requests[2]!.since).toBe(0);
  });
});

/** The network as when the server is out of reach (not home, the VPN off): every request fails. */
const unreachable = () => (global.fetch as jest.Mock).mockImplementation(async () => {
  throw new TypeError('Network request failed');
});

describe('with the app closed (the background sync)', () => {
  it('sends what waits, says it is done, and keeps when it got through', async () => {
    const id = createNote({ kind: 'text', title: 'écrit hors ligne' });
    expect(await syncInBackground()).toBe('done');
    expect(pushed(id, 'écrit hors ligne')).toBe(true);
    expect(countPending()).toBe(0);
    const at = useSyncStore.getState().lastSyncAt;
    expect(at).not.toBeNull();
    // Kept across starts: « synchronisé il y a 3 h » holds while offline.
    expect(Number(readSyncState('lastSyncAt'))).toBe(at);
    expect(useSyncStore.getState().phase).toBe('synced');
  });

  it('keeps every change while the server is out of reach, and asks to be tried again', async () => {
    unreachable();
    const id = createNote({ kind: 'text', title: 'à garder' });
    expect(await syncInBackground()).toBe('retry');
    expect(countPending()).toBeGreaterThan(0);
    expect(useSyncStore.getState()).toMatchObject({ phase: 'offline', message: 'Serveur injoignable' });
    // The VPN comes up: the next run sends it.
    (global.fetch as jest.Mock).mockImplementation(async (_url: string, init?: RequestInit) => {
      requests.push(JSON.parse(String(init?.body)) as SyncRequest);
      return json({ records: [], cursor: 0, more: false, serverTime: Date.now() });
    });
    expect(await syncInBackground()).toBe('done');
    expect(pushed(id, 'à garder')).toBe(true);
    expect(countPending()).toBe(0);
  });

  it('does not retry a pull that failed with nothing to send, nor a refused token', async () => {
    await flushNow();
    unreachable();
    expect(countPending()).toBe(0);
    expect(await syncInBackground()).toBe('done');
    (global.fetch as jest.Mock).mockImplementation(async () => json({ error: 'unauthorized' }, 401));
    createNote({ kind: 'text', title: 'jeton refusé' });
    expect(await syncInBackground()).toBe('done');
    expect(useSyncStore.getState().phase).toBe('unauthorized');
    // Never dropped: it waits for the token to be put right.
    expect(countPending()).toBeGreaterThan(0);
  });

  it('leaves it to the loop when the app is in front', async () => {
    startSync();
    await until(() => countPending() === 0);
    const before = requests.length;
    expect(await syncInBackground()).toBe('done');
    expect(requests.slice(before).every(request => (request.wait ?? 0) > 0)).toBe(true);
  });

  it('asks for a background run when the app leaves with changes the last push could not send', async () => {
    startSync();
    await until(() => countPending() === 0);
    await pauseSync();
    expect(syncSoonInBackground).not.toHaveBeenCalled();
    startSync();
    await until(() => useSyncStore.getState().phase === 'synced');
    unreachable();
    createNote({ kind: 'text', title: 'en partant' });
    await pauseSync();
    expect(countPending()).toBeGreaterThan(0);
    expect(syncSoonInBackground).toHaveBeenCalled();
  });

  it('asks for a background run after a change written with the app closed (a widget, a notification)', () => {
    startBackgroundSync();
    createNote({ kind: 'text', title: 'depuis un widget' });
    expect(syncSoonInBackground).toHaveBeenCalledWith(5);
  });

  it('counts the files still to send with the changes waiting', () => {
    const before = pendingCount();
    const remove = addSyncTask({ run: async () => undefined, pending: () => 2 });
    expect(pendingCount()).toBe(before + 2);
    remove();
    expect(pendingCount()).toBe(before);
  });
});

describe('a session that ends', () => {
  const LEA = { id: 'u-lea', name: 'Léa', username: 'lea', color: 'peach', role: 'admin', mustChangePassword: false, serverKey: false, founding: true } as const;

  it('forgets the token, keeps the person and their unsent edits, and syncs nothing until they sign in again', async () => {
    useSettingsStore.setState({ server: { url: 'https://carnet.test', token: 'session', account: LEA } });
    const id = createNote({ kind: 'text', title: 'pas encore envoyée' });
    (global.fetch as jest.Mock).mockImplementation(async () => json({ error: 'unauthorized' }, 401));
    startSync();
    await until(() => useSyncStore.getState().phase === 'unauthorized');
    expect(useSettingsStore.getState().server).toEqual({ url: 'https://carnet.test', token: '', account: LEA });
    expect(countPending()).toBeGreaterThan(0);
    // Signed out: no exchange at all, in front or with the app closed.
    (global.fetch as jest.Mock).mockClear();
    startSync();
    expect(await syncInBackground()).toBe('done');
    await flushNow();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(useSyncStore.getState().phase).toBe('unauthorized');
    expect(pushed(id, 'pas encore envoyée')).toBe(false);
  });

  it('keeps the token of a server from before accounts, which has no sign-in', async () => {
    (global.fetch as jest.Mock).mockImplementation(async () => json({ error: 'unauthorized' }, 401));
    createNote({ kind: 'text', title: 'jeton refusé' });
    expect(await syncInBackground()).toBe('done');
    expect(useSettingsStore.getState().server).toEqual({ url: 'https://carnet.test', token: 'jeton' });
    // In front too: the loop stops on the refusal, the token stays to be put right.
    startSync();
    await until(() => useSyncStore.getState().phase === 'unauthorized' && !isSyncRunning());
    expect(useSettingsStore.getState().server).toEqual({ url: 'https://carnet.test', token: 'jeton' });
    expect(countPending()).toBeGreaterThan(0);
  });

  it('ends only the session that was refused, not one opened since', async () => {
    useSettingsStore.setState({ server: { url: 'https://carnet.test', token: 'session', account: LEA } });
    let refuse: () => void = () => undefined;
    (global.fetch as jest.Mock).mockImplementation(async (url: string) => {
      if (!String(url).endsWith('/api/sync')) return json({});
      await new Promise<void>(resolve => (refuse = resolve));
      return json({ error: 'unauthorized' }, 401);
    });
    createNote({ kind: 'text', title: 'en route' });
    const run = syncInBackground();
    await until(() => (global.fetch as jest.Mock).mock.calls.some(call => String(call[0]).endsWith('/api/sync')));
    // Léa signs in again (her password changed elsewhere) before the refusal of her old session lands.
    useSettingsStore.setState({ server: { url: 'https://carnet.test', token: 'session-2', account: LEA } });
    refuse();
    await run;
    expect(useSettingsStore.getState().server).toEqual({ url: 'https://carnet.test', token: 'session-2', account: LEA });
  });
});

describe('between two people', () => {
  const account = (id: string, name: string, founding = false) => ({ id, name, username: id, color: 'sky', role: 'member', mustChangePassword: false, serverKey: false, founding }) as const;
  const LEA = account('u-lea', 'Léa', true);
  const TOM = account('u-tom', 'Tom');
  const session = (token: string, who: ReturnType<typeof account>) => ({ url: 'https://carnet.test', token, account: who });
  /** Every exchange with the token it went under; `hold` keeps an answer back until `release` is called. */
  const sent: { token: string; request: SyncRequest }[] = [];
  let release: ((body: Record<string, unknown>) => void) | null = null;
  function listen(hold = false): void {
    sent.length = 0;
    release = null;
    (global.fetch as jest.Mock).mockImplementation(async (url: string, init?: RequestInit) => {
      if (!String(url).endsWith('/api/sync')) return json({});
      const request = JSON.parse(String(init?.body)) as SyncRequest;
      sent.push({ token: String((init?.headers as Record<string, string>).Authorization).replace('Bearer ', ''), request });
      const answer = { records: [], cursor: 0, more: false, serverTime: Date.now() };
      // Held whatever becomes of the request: an answer already on its way when the exchange is given up.
      if (hold && !release) return new Promise<Response>(resolve => (release = body => resolve(json({ ...answer, ...body }))));
      if (request.wait) await new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
      return json(answer);
    });
  }
  const carried = (id: string, token?: string): boolean => sent.some(exchange => (token === undefined || exchange.token === token) && exchange.request.records.some(record => record.id === id));
  const reload = (): void => {
    loadLibrary(2_000);
    ensureInbox();
  };

  it('starts no exchange, in front or with the app closed, until the records are the new person’s', async () => {
    listen();
    useSettingsStore.setState({ server: session('lea-session', LEA) });
    claimLocalData();
    const id = createNote({ kind: 'text', title: 'À Léa, pas encore envoyée' });
    // Tom's session is in the settings, and nothing has handed the records over yet.
    useSettingsStore.setState({ server: session('tom-session', TOM) });
    expect(ownerSettled()).toBe(false);
    startSync();
    expect(isSyncRunning()).toBe(false);
    await flushNow();
    await pullNow();
    expect(await syncInBackground()).toBe('done');
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(sent).toEqual([]);
    // The hand-over: Léa's records leave, the library is read again, and only then does anything go.
    expect(claimLocalData()).toBe(true);
    reload();
    await flushNow();
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every(exchange => exchange.token === 'tom-session')).toBe(true);
    expect(carried(id)).toBe(false);
  });

  it('hands a running loop over: what the last person had not sent never goes under the next one’s session', async () => {
    listen();
    useSettingsStore.setState({ server: session('lea-session', LEA) });
    claimLocalData();
    followPerson(reload);
    startSync();
    await until(() => useSyncStore.getState().phase === 'synced');
    // Written a moment before the phone changes hands: still in the push debounce.
    const id = createNote({ kind: 'text', title: 'À Léa, dans le délai d’envoi' });
    useSettingsStore.setState({ server: session('tom-session', TOM) });
    // In the change itself: emptied, read again, and the loop is Tom's.
    expect(ownerSettled()).toBe(true);
    expect(useLibraryStore.getState().notes[id]).toBeUndefined();
    expect(isSyncRunning()).toBe(true);
    await until(() => sent.some(exchange => exchange.token === 'tom-session'));
    await until(() => countPending() === 0);
    await new Promise(resolve => setTimeout(resolve, 800));
    expect(carried(id)).toBe(false);
    expect(carried('inbox', 'tom-session')).toBe(true);
  });

  it('gives up an exchange in flight: nothing of its answer lands in what the next person holds', async () => {
    listen(true);
    useSettingsStore.setState({ server: session('lea-session', LEA) });
    claimLocalData();
    followPerson(reload);
    const id = createNote({ kind: 'text', title: 'À Léa, en route' });
    const flush = flushNow();
    await until(() => release !== null);
    // Tom signs in while Léa's push is out; its answer arrives after, with one of her notes and her cursor.
    useSettingsStore.setState({ server: session('tom-session', TOM) });
    const hers = { type: 'note', id: 'lea-note', fields: { kind: 'text', title: 'De Léa' }, clocks: { kind: formatHlc(900, 0, 'lea1'), title: formatHlc(900, 0, 'lea1') } };
    release!({ records: [hers], cursor: 99, epoch: 'epochlea01' });
    await flush;
    expect(useLibraryStore.getState().notes['lea-note']).toBeUndefined();
    expect(loadAllRecords().some(stored => stored.record.id === 'lea-note' || stored.record.id === id)).toBe(false);
    expect(readSyncState('cursor')).toBeNull();
    expect(readSyncState('epoch')).toBeNull();
    expect(readSyncState('lastSyncAt')).toBeNull();
    // Tom's own first exchange starts from nothing, under his session.
    await flushNow();
    const his = sent.filter(exchange => exchange.token === 'tom-session');
    expect(his.length).toBeGreaterThan(0);
    expect(his[0]!.request.since).toBe(0);
    expect(carried(id, 'tom-session')).toBe(false);
  });

  it('gives up an exchange in flight when the sync is stopped, and keeps what it was sending', async () => {
    listen(true);
    const id = createNote({ kind: 'text', title: 'en route' });
    const flush = flushNow();
    await until(() => release !== null);
    stopSync();
    release!({ records: [], cursor: 99 });
    await flush;
    // Not acknowledged, the cursor not moved: it all goes again with the next exchange.
    expect(readSyncState('cursor')).toBeNull();
    expect(countPending()).toBeGreaterThan(0);
    await flushNow();
    expect(sent.filter(exchange => exchange.request.records.some(record => record.id === id))).toHaveLength(2);
    expect(countPending()).toBe(0);
  });
});

describe('what others share with this person', () => {
  const LEA = { id: 'u-lea', name: 'Léa', color: 'peach' };
  const SHARE: ShareInfo = { id: 'share-1', root: { type: 'note', id: 'shared-note' }, owner: LEA, members: [{ person: { id: 'u-sam', name: 'Sam', color: 'sky' }, role: 'editor' }], role: 'editor' };
  const sharedNote = { type: 'note', id: 'shared-note', fields: { kind: 'text', title: 'Courses de Léa', body: '' }, clocks: { kind: formatHlc(1_000, 0, 'lea1'), title: formatHlc(1_000, 0, 'lea1'), body: formatHlc(1_000, 0, 'lea1') } };
  /** What the server answers, exchange after exchange (the last one again once they run out). */
  function answers(...bodies: Record<string, unknown>[]): void {
    (global.fetch as jest.Mock).mockImplementation(async (url: string, init?: RequestInit) => {
      if (!String(url).endsWith('/api/sync')) return json({});
      requests.push(JSON.parse(String(init?.body)) as SyncRequest);
      return json({ records: [], cursor: 10, more: false, serverTime: Date.now(), ...(bodies.length > 1 ? bodies.shift() : bodies[0]) });
    });
  }

  it('asks for them, keeps their cursors and the shares, and names both in the next exchange', async () => {
    answers({ records: [sharedNote], sharedCursors: { 'share-1': 7 }, shares: [SHARE], sharesTag: 'tag-1' }, {});
    await pullNowForTest();
    // Even with nothing kept yet, the request says it keeps share cursors: the server sends shares only then.
    expect(requests[0]!.shared).toEqual({});
    expect(requests[0]!.sharesTag).toBeUndefined();
    expect(useSharesStore.getState().shares).toEqual([SHARE]);
    expect(useLibraryStore.getState().notes['shared-note']?.title).toBe('Courses de Léa');
    await pullNowForTest();
    expect(requests[1]!.shared).toEqual({ 'share-1': 7 });
    expect(requests[1]!.sharesTag).toBe('tag-1');
    // Read again from the phone, as at the next start.
    loadLibrary(2_000);
    expect(useSharesStore.getState().shares).toEqual([SHARE]);
  });

  it('pulls every share again with the cursor when the types it pulls change', async () => {
    answers({ sharedCursors: { 'share-1': 7 }, shares: [SHARE], sharesTag: 'tag-1' }, {});
    await pullNowForTest();
    writeSyncState('cursorTypes', 'note');
    writeSyncState('sharedTypes', 'note');
    await pullNowForTest();
    expect(requests[1]!.since).toBe(0);
    expect(requests[1]!.shared).toEqual({});
  });

  it('forgets what it is told to, without a trace or anything to send, and draws the app again', async () => {
    answers({ records: [sharedNote], sharedCursors: { 'share-1': 7 }, shares: [SHARE], sharesTag: 'tag-1' }, { forget: [{ type: 'note', id: 'shared-note' }], sharedCursors: {}, shares: [], sharesTag: 'tag-2' });
    await pullNowForTest();
    expect(useLibraryStore.getState().notes['shared-note']).toBeDefined();
    const revision = useLibraryStore.getState().revision;
    await pullNowForTest();
    expect(useLibraryStore.getState().notes['shared-note']).toBeUndefined();
    expect(useLibraryStore.getState().revision).toBeGreaterThan(revision);
    expect(loadAllRecords().some(stored => stored.record.id === 'shared-note')).toBe(false);
    expect(countPending()).toBe(0);
    expect(useSharesStore.getState().shares).toEqual([]);
    // The phone's own notes stay.
    expect(useLibraryStore.getState().notes.inbox).toBeDefined();
  });

  it('drops them and pulls them again from the start when the server lost its data, never sending them back', async () => {
    answers(
      { epoch: 'epoch0001', records: [sharedNote], sharedCursors: { 'share-1': 7 }, shares: [SHARE], sharesTag: 'tag-1' },
      // The server was restored from nothing, or replaced: another dataset.
      { epoch: 'epoch0002', sharedCursors: { 'share-1': 7 } },
      { epoch: 'epoch0002', records: [sharedNote], sharedCursors: { 'share-1': 3 } },
    );
    await pullNowForTest();
    expect(useLibraryStore.getState().notes['shared-note']).toBeDefined();
    await pullNowForTest();
    // The same exchange goes on: this person's records again, Léa's asked from the start, never pushed.
    expect(requests.length).toBeGreaterThanOrEqual(3);
    expect(requests[2]!.shared).toEqual({});
    expect(requests[2]!.records.some(record => record.id === 'inbox')).toBe(true);
    expect(requests.slice(1).some(request => request.records.some(record => record.id === 'shared-note'))).toBe(false);
    expect(useLibraryStore.getState().notes['shared-note']?.title).toBe('Courses de Léa');
    expect(readSyncState('shared')).toBe('{"share-1":3}');
    expect(countPending()).toBe(0);
  });

  it('lets them go with the records when another person signs in', async () => {
    useSettingsStore.setState({ server: { url: 'https://carnet.test', token: 'jeton', account: { id: 'u-sam', name: 'Sam', username: 'sam', color: 'sky', role: 'member', mustChangePassword: false, serverKey: false, founding: false } } });
    claimLocalData();
    answers({ sharedCursors: { 'share-1': 7 }, shares: [SHARE], sharesTag: 'tag-1' });
    await pullNowForTest();
    expect(useSharesStore.getState().shares).toHaveLength(1);
    useSettingsStore.setState({ server: { url: 'https://carnet.test', token: 'autre', account: { id: 'u-tom', name: 'Tom', username: 'tom', color: 'leaf', role: 'member', mustChangePassword: false, serverKey: false, founding: false } } });
    expect(claimLocalData()).toBe(true);
    expect(useSharesStore.getState().shares).toEqual([]);
    expect(readSyncState('shares')).toBeNull();
    expect(readSyncState('shared')).toBeNull();
    expect(readSyncState('sharesTag')).toBeNull();
  });
});

/** One exchange now, whether or not anything waits (`flushNow` sends only what is pending). */
async function pullNowForTest(): Promise<void> {
  createNote({ kind: 'text', title: `échange ${requests.length}` });
  await flushNow();
}
