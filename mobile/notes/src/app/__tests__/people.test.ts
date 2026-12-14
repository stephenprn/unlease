/**
 * What other people share with this phone's person, at the library's one door (the web's
 * `people.test.ts`): a viewer writes nothing of it but what each person keeps their own, a purge
 * never reaches it, a server that lost its data gets this person's records again and never the
 * others', and the library's revision only grows, across a reload too.
 */
import type { ShareInfo } from '@unlease/core/sync/sharing';
import { closeDatabase, openDatabase } from '@shared/data/db/database';
import { loadAllRecords, pendingRecords } from '@shared/data/repositories/recordRepository';
import { onRefusedWrite, purging } from '@shared/app/store/library';
import { useSharesStore, writeShares } from '@shared/app/store/sharesStore';

import { deleteForever, emptyTrash, ensureInbox } from '../store/actions';
import { getRecord, loadLibrary, markAllPending, mergeRemote, resetLibrary, useLibraryStore, writeLocal } from '../store/libraryStore';

const lea = { id: 'u-lea', name: 'Léa', color: 'violet' };
const shared = (role: ShareInfo['role']): ShareInfo => ({ id: 's1', root: { type: 'note', id: 'shared' }, owner: lea, members: [], role });
const clock = '0mj1u2zk0-0000-server01';
const stored = (id: string) => loadAllRecords().find(row => row.record.id === id);

beforeEach(() => {
  closeDatabase();
  resetLibrary();
  openDatabase({ name: 'test.sqlite' });
  loadLibrary(1_000);
  ensureInbox();
  mergeRemote([
    { type: 'note', id: 'shared', fields: { kind: 'checklist', title: 'Courses', pinned: false, trashedAt: null, deletedAt: null }, clocks: { kind: clock, title: clock, pinned: clock, trashedAt: clock, deletedAt: clock } },
    { type: 'check', id: 'line', fields: { noteId: 'shared', text: 'Pain', checked: false, deletedAt: null }, clocks: { noteId: clock, text: clock, checked: clock, deletedAt: clock } },
  ]);
});

describe('what someone shares with this person', () => {
  it('is never written by a viewer, but their own pin is, and they are told', () => {
    writeShares([shared('viewer')], 't1');
    const told: [string, boolean][] = [];
    const stop = onRefusedWrite((share, purged) => told.push([share.owner.name, purged]));
    writeLocal([{ type: 'check', id: 'line', patch: { checked: true } }]);
    // A line made under it, and a second change of that line in the same batch: neither is written.
    writeLocal([
      { type: 'check', id: 'new', patch: { noteId: 'shared', text: 'Lait' } },
      { type: 'check', id: 'new', patch: { checked: true } },
    ]);
    writeLocal([{ type: 'note', id: 'shared', patch: { pinned: true, title: 'À moi' } }]);
    stop();
    expect(getRecord('check', 'line')?.fields.checked).toBe(false);
    expect(getRecord('check', 'new')).toBeUndefined();
    expect(stored('new')).toBeUndefined();
    expect(getRecord('note', 'shared')?.fields).toMatchObject({ pinned: true, title: 'Courses' });
    // Once per batch, and nothing of it waits to be sent but the pin.
    expect(told).toEqual([['Léa', false], ['Léa', false], ['Léa', false]]);
    expect(pendingRecords(50).filter(record => record.id !== 'inbox').map(record => record.id)).toEqual(['shared']);
  });

  it('is written by an editor, and a batch reads what it made earlier in it', () => {
    writeShares([shared('editor')], 't1');
    const told: string[] = [];
    const stop = onRefusedWrite(share => told.push(share.owner.name));
    writeLocal([
      { type: 'note', id: 'mine', patch: { kind: 'checklist', title: 'À moi' } },
      { type: 'check', id: 'mine-line', patch: { noteId: 'mine', text: 'Thé' } },
      { type: 'check', id: 'line', patch: { checked: true } },
    ]);
    stop();
    expect(told).toEqual([]);
    expect(getRecord('check', 'line')?.fields.checked).toBe(true);
    expect(getRecord('check', 'mine-line')?.fields.text).toBe('Thé');
  });

  it('is never erased by a purge: a bin emptied, something deleted for good', () => {
    writeShares([shared('editor')], 't1');
    writeLocal([{ type: 'note', id: 'mine', patch: { kind: 'text', title: 'À moi', trashedAt: 5, deletedAt: null } }]);
    // Léa put her note in the bin: it shows in this person's bin too.
    mergeRemote([{ type: 'note', id: 'shared', fields: { trashedAt: 6 }, clocks: { trashedAt: '0mj1u2zk1-0000-server01' } }]);
    const told: [string, boolean][] = [];
    const stop = onRefusedWrite((share, purged) => told.push([share.owner.name, purged]));
    expect(emptyTrash(7)).toBe(2);
    deleteForever(['shared'], 8);
    purging(() => writeLocal([{ type: 'check', id: 'line', patch: { deletedAt: 9 } }]));
    stop();
    expect(getRecord('note', 'mine')?.fields.deletedAt).toBe(7);
    expect(getRecord('note', 'shared')?.fields).toMatchObject({ deletedAt: null, title: 'Courses' });
    expect(getRecord('check', 'line')?.fields.deletedAt).toBeNull();
    expect(told).toEqual([['Léa', true], ['Léa', true], ['Léa', true]]);
    // Outside a purge, an editor still deletes a line themselves.
    writeLocal([{ type: 'check', id: 'line', patch: { deletedAt: 10 } }]);
    expect(getRecord('check', 'line')?.fields.deletedAt).toBe(10);
  });

  it('is dropped, not sent back whole, when the server lost its data', () => {
    writeShares([shared('editor')], 't1');
    writeLocal([{ type: 'note', id: 'mine', patch: { kind: 'text', title: 'À moi' } }]);
    // An edit of this person's on Léa's list, not sent yet.
    writeLocal([{ type: 'check', id: 'line', patch: { checked: true } }]);
    expect(markAllPending()).toBe(2);
    // Léa's records leave memory, the app's view and the phone, to be pulled again; only this person's own wait to be sent.
    expect(getRecord('note', 'shared')).toBeUndefined();
    expect(getRecord('check', 'line')).toBeUndefined();
    expect(useLibraryStore.getState().notes.shared).toBeUndefined();
    expect(stored('shared')).toBeUndefined();
    expect(stored('line')).toBeUndefined();
    const waiting = pendingRecords(50).map(record => record.id);
    expect(waiting).toEqual(expect.arrayContaining(['mine', 'inbox']));
    expect(waiting).not.toEqual(expect.arrayContaining(['shared']));
    expect(waiting).not.toEqual(expect.arrayContaining(['line']));
    // What this person shares themselves is theirs: it goes again like the rest.
    expect(useSharesStore.getState().shares).toHaveLength(1);
  });

  it('sends everything again when nothing here is someone else’s', () => {
    writeShares([shared('owner')], 't1');
    expect(markAllPending()).toBe(0);
    expect(pendingRecords(50).map(record => record.id)).toEqual(expect.arrayContaining(['shared', 'line', 'inbox']));
  });
});

describe('the library’s revision', () => {
  it('only grows, across a reload too', () => {
    writeLocal([{ type: 'note', id: 'mine', patch: { kind: 'text', title: 'À moi' } }]);
    const before = useLibraryStore.getState().revision;
    expect(before).toBeGreaterThan(1);
    // A hand-over to another person reads the library again: a widget that kept `before` must not take the new one for it.
    loadLibrary(2_000);
    const reloaded = useLibraryStore.getState().revision;
    expect(reloaded).toBeGreaterThan(before);
    writeLocal([{ type: 'note', id: 'mine', patch: { title: 'Encore' } }]);
    expect(useLibraryStore.getState().revision).toBeGreaterThan(reloaded);
  });
});
