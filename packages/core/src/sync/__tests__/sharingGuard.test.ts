import { describe, expect, it } from 'vitest';
import { defineRecordTypes, parentIn } from '../schema';
import { foreignKeys, guardChange, isShareableId, leftShares, type ShareInfo } from '../sharing';

defineRecordTypes({
  guardNote: { app: 'notes', fields: {}, share: { personal: ['pinned', 'color'], leaveOn: ['trashedAt'] } },
  guardLine: { app: 'notes', fields: {}, parent: parentIn('guardNote', 'noteId') },
});

const person = { id: 'u1', name: 'Léa', color: 'violet' };
const share = (role: ShareInfo['role']): ShareInfo => ({ id: 's1', root: { type: 'guardNote', id: 'n1' }, owner: person, members: [], role });
const held: Record<string, Record<string, unknown>> = { 'guardNote:n1': { title: 'Courses' }, 'guardLine:l1': { noteId: 'n1' }, 'guardNote:mine': { title: 'À moi' } };
const read = (type: string, id: string) => (held[`${type}:${id}`] ? { fields: held[`${type}:${id}`]! } : undefined);

describe('what a person may write of what is shared with them', () => {
  it('lets a viewer keep their own pin and put it away, nothing else, nothing under it', () => {
    const viewer = [share('viewer')];
    expect(guardChange({ type: 'guardNote', id: 'n1', patch: { pinned: true, title: 'x' } }, read, viewer)).toMatchObject({ patch: { pinned: true }, refused: viewer[0] });
    expect(guardChange({ type: 'guardNote', id: 'n1', patch: { trashedAt: 5 } }, read, viewer)).toMatchObject({ patch: { trashedAt: 5 }, refused: null });
    expect(guardChange({ type: 'guardLine', id: 'l1', patch: { text: 'x' } }, read, viewer).patch).toBeNull();
    // A new line under it is refused too: where it lies is read from its patch.
    expect(guardChange({ type: 'guardLine', id: 'new', patch: { noteId: 'n1', text: 'x' } }, read, viewer).patch).toBeNull();
    expect(guardChange({ type: 'guardNote', id: 'mine', patch: { title: 'y' } }, read, viewer)).toEqual({ patch: { title: 'y' }, refused: null });
  });

  it('lets an editor write, and keeps a purge off what someone else shared', () => {
    const editor = [share('editor')];
    expect(guardChange({ type: 'guardLine', id: 'l1', patch: { text: 'x' } }, read, editor).patch).toEqual({ text: 'x' });
    expect(guardChange({ type: 'guardLine', id: 'l1', patch: { deletedAt: 9 } }, read, editor, true).patch).toBeNull();
    expect(guardChange({ type: 'guardNote', id: 'n1', patch: { deletedAt: 9 } }, read, [share('owner')], true).patch).toEqual({ deletedAt: 9 });
  });

  it('names the records held through other people’s shares', () => {
    const records = Object.entries(held).map(([key, fields]) => ({ type: key.split(':')[0]!, id: key.split(':')[1]!, fields, clocks: {} }));
    expect([...foreignKeys(records, read, [share('editor')])].sort()).toEqual(['guardLine:l1', 'guardNote:n1']);
    expect(foreignKeys(records, read, [share('owner')]).size).toBe(0);
  });

  it('names the shares a batch would leave: someone else’s, put away by this person', () => {
    const editor = share('editor');
    expect(leftShares([{ type: 'guardNote', id: 'n1', patch: { trashedAt: 5 } }], [editor])).toEqual([editor]);
    // Taken back out of the bin, pinned, or a line under it: not leaving.
    expect(leftShares([{ type: 'guardNote', id: 'n1', patch: { trashedAt: null } }], [editor])).toEqual([]);
    expect(leftShares([{ type: 'guardNote', id: 'n1', patch: { pinned: true } }, { type: 'guardLine', id: 'l1', patch: { trashedAt: 5 } }], [editor])).toEqual([]);
    // One's own goes to one's own bin.
    expect(leftShares([{ type: 'guardNote', id: 'n1', patch: { trashedAt: 5 } }], [share('owner')])).toEqual([]);
  });
});

describe('what can be shared', () => {
  it('is only what a device minted, never a fixed id every person holds', () => {
    expect(isShareableId('01a2761d-146b-723f-bd69-cc7bed6806a6')).toBe(true);
    for (const fixed of ['inbox', 'line-films', 'line-restos', 'default', 'demo-note-1']) expect(isShareableId(fixed)).toBe(false);
  });
});
