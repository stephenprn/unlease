import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AccountView } from '@unlease/core/sync/accounts';
import type { SyncRequest } from '@unlease/core/sync/protocol';
import type { ShareInfo } from '@unlease/core/sync/sharing';

import { freshLibrary } from '@test/library';
import { ownerDecision } from '../accounts';
import { setOwnerSettled } from '../ownerGate';
import { getRecord, pendingRecords, markAllPending, mergeRemote, onLeaveAsked, onRefusedWrite, purging, readShared, writeLocal, writeShared, writeShares } from '../store/records';
import { resetSettings, setServer, type ServerConfig } from '../store/settings';
import { configureSync, startSync, stopSync } from '../sync/loop';

const account = (id: string, over: Partial<AccountView> = {}): AccountView => ({ id, username: id, name: id, color: 'green', role: 'member', mustChangePassword: false, serverKey: false, founding: false, ...over });
const server = (token: string, who?: AccountView): ServerConfig => ({ url: 'https://unlease.test', token, ...(who ? { account: who } : {}) });

describe('whose a browser’s data is', () => {
  it('goes to the person signed in, never to another', () => {
    expect(ownerDecision('lea', server('t', account('lea')))).toEqual({ empty: false, owner: 'lea' });
    expect(ownerDecision('lea', server('t', account('hugo')))).toEqual({ empty: true, owner: 'hugo' });
    // A session that ended keeps it for the same person; signing out on purpose empties it.
    expect(ownerDecision('lea', server('', account('lea')))).toEqual({ empty: false, owner: 'lea' });
    expect(ownerDecision('lea', server(''))).toEqual({ empty: true, owner: null });
  });

  it('gives what synced before accounts to the first account alone, and what never synced to whoever signs in', () => {
    expect(ownerDecision(null, server('t', account('camille', { founding: true })), true)).toEqual({ empty: false, owner: 'camille' });
    expect(ownerDecision(null, server('t', account('hugo')), true)).toEqual({ empty: true, owner: 'hugo' });
    expect(ownerDecision(null, server('t', account('hugo')), false)).toEqual({ empty: false, owner: 'hugo' });
    // The server key, before the server said whose it is: left as it is.
    expect(ownerDecision(null, server('key'), true)).toEqual({ empty: false, owner: null });
  });
});

describe('between two people', () => {
  beforeEach(async () => {
    await freshLibrary();
    resetSettings();
  });
  afterEach(() => {
    stopSync();
    setOwnerSettled(true);
  });

  it('sends nothing until the records are the new person’s', async () => {
    const requests: SyncRequest[] = [];
    configureSync({ transportFor: () => ({ sync: async request => (requests.push(request), { records: [], cursor: 0, more: false, serverTime: Date.now() }) }) });
    writeLocal([{ type: 'note', id: 'n1', patch: { title: 'À Léa' } }]);
    setServer(server('hugo-token', account('hugo')));
    setOwnerSettled(false);
    startSync();
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(requests).toEqual([]);
    setOwnerSettled(true);
    startSync();
    await vi.waitFor(() => expect(requests.length).toBeGreaterThan(0));
  });
});

describe('what someone shares with this person', () => {
  const lea = { id: 'lea', name: 'Léa', color: 'violet' };
  const shared = (role: ShareInfo['role']): ShareInfo => ({ id: 's1', root: { type: 'note', id: 'shared' }, owner: lea, members: [], role });
  const clock = '0mj1u2zk0-0000-server01';
  beforeEach(async () => {
    await freshLibrary();
    mergeRemote([
      { type: 'note', id: 'shared', fields: { kind: 'checklist', title: 'Courses', pinned: false }, clocks: { kind: clock, title: clock, pinned: clock } },
      { type: 'check', id: 'line', fields: { noteId: 'shared', text: 'Pain', checked: false }, clocks: { noteId: clock, text: clock, checked: clock } },
    ]);
  });

  it('is never written by a viewer, but their own pin is, and they are told', () => {
    writeShares([shared('viewer')], 't1');
    const told: string[] = [];
    const stop = onRefusedWrite(share => told.push(share.owner.name));
    writeLocal([{ type: 'check', id: 'line', patch: { checked: true } }]);
    writeLocal([{ type: 'check', id: 'new', patch: { noteId: 'shared', text: 'Lait' } }]);
    writeLocal([{ type: 'note', id: 'shared', patch: { pinned: true, title: 'À moi' } }]);
    stop();
    expect(getRecord('check', 'line')?.fields.checked).toBe(false);
    expect(getRecord('check', 'new')).toBeUndefined();
    expect(getRecord('note', 'shared')?.fields).toMatchObject({ pinned: true, title: 'Courses' });
    expect(told).toEqual(['Léa', 'Léa', 'Léa']);
  });

  it('never writes what a refused new record would have held', () => {
    writeShares([shared('viewer')], 't1');
    // A line made under the note shared to view, then changed, and something under it: none of it is written.
    writeLocal([
      { type: 'check', id: 'new', patch: { noteId: 'shared', text: 'Lait' } },
      { type: 'check', id: 'new', patch: { checked: true } },
    ]);
    expect(getRecord('check', 'new')).toBeUndefined();
  });

  it('is never put in this person’s bin: they are asked whether to leave, and nothing is written', () => {
    writeShares([shared('editor')], 't1');
    const asked: string[][] = [];
    const stop = onLeaveAsked(shares => asked.push(shares.map(share => share.id)));
    writeLocal([
      { type: 'note', id: 'shared', patch: { trashedAt: 9 } },
      { type: 'check', id: 'line', patch: { checked: true } },
      { type: 'note', id: 'mine', patch: { title: 'À moi' } },
    ]);
    stop();
    expect(asked).toEqual([['s1']]);
    expect(getRecord('note', 'shared')?.fields.trashedAt).toBeUndefined();
    expect(getRecord('check', 'line')?.fields.checked).toBe(false);
    // The rest of the batch, this person's own, is written.
    expect(getRecord('note', 'mine')?.fields.title).toBe('À moi');
  });

  it('is never erased by a purge, nor sent back whole when the server lost its data', () => {
    writeShares([shared('editor')], 't1');
    writeShared({ s1: 12 });
    writeLocal([{ type: 'note', id: 'mine', patch: { title: 'À moi' } }]);
    purging(() => writeLocal([{ type: 'check', id: 'line', patch: { deletedAt: 5 } }, { type: 'note', id: 'mine', patch: { deletedAt: 5 } }]));
    expect(getRecord('check', 'line')?.fields.deletedAt).toBeUndefined();
    expect(getRecord('note', 'mine')?.fields.deletedAt).toBe(5);
    // An editor still deletes a line themselves.
    writeLocal([{ type: 'check', id: 'line', patch: { checked: true } }]);
    markAllPending();
    // Léa's records are dropped to be pulled again; only this person's own wait to be sent.
    expect(getRecord('note', 'shared')).toBeUndefined();
    expect(getRecord('check', 'line')).toBeUndefined();
    expect(readShared()).toEqual({});
    expect(pendingRecords(50).map(record => record.id)).not.toEqual(expect.arrayContaining(['shared']));
    expect(pendingRecords(50).map(record => record.id)).toContain('mine');
  });
});
