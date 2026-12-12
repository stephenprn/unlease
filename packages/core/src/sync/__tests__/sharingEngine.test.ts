import { describe, expect, it } from 'vitest';
import { syncOnce, type SyncStore } from '../engine';
import type { SyncRequest, SyncResponse } from '../protocol';
import type { SyncRecord } from '../record';
import type { RecordRef } from '../schema';
import type { ShareInfo } from '../sharing';

const share: ShareInfo = { id: 's1', root: { type: 'note', id: 'n1' }, owner: { id: 'u1', name: 'Léa', color: 'violet' }, members: [], role: 'editor' };

function memoryStore() {
  const held = new Map<string, SyncRecord>();
  let shared: Record<string, number> = {};
  let tag: string | null = null;
  let shares: readonly ShareInfo[] = [];
  const forgotten: RecordRef[] = [];
  const store: SyncStore = {
    pendingRecords: () => [],
    applyRemote: records => records.forEach(record => held.set(`${record.type}:${record.id}`, record)),
    acknowledge: () => {},
    readCursor: () => 0,
    writeCursor: () => {},
    readShared: () => shared,
    writeShared: next => (shared = { ...next }),
    readSharesTag: () => tag,
    writeShares: (next, nextTag) => {
      shares = next;
      tag = nextTag;
    },
    forget: refs => {
      forgotten.push(...refs);
      refs.forEach(ref => held.delete(`${ref.type}:${ref.id}`));
    },
  };
  return { store, held, forgotten, state: () => ({ shared, tag, shares }) };
}

const answer = (over: Partial<SyncResponse>): SyncResponse => ({ records: [], cursor: 0, more: false, serverTime: 0, ...over });
const record = (id: string): SyncRecord => ({ type: 'check', id, fields: { text: id }, clocks: { text: '0000000001000:0000:phone1' } });

describe('the engine with shares', () => {
  it('names its share cursors and tag, keeps what the answer gives, and forgets before it applies', async () => {
    const mem = memoryStore();
    const sent: SyncRequest[] = [];
    const answers = [answer({ records: [record('a'), record('b')], sharedCursors: { s1: 7 }, shares: [share], sharesTag: 't1' }), answer({ records: [record('b')], forget: [{ type: 'check', id: 'b' }, { type: 'check', id: 'a' }], sharedCursors: { s1: 9 } })];
    const transport = { sync: async (request: SyncRequest) => (sent.push(request), answers.shift()!) };
    await syncOnce(mem.store, transport, { node: 'phone1' });
    expect(sent[0]).toMatchObject({ shared: {} });
    expect(sent[0]?.sharesTag).toBeUndefined();
    expect(mem.state()).toEqual({ shared: { s1: 7 }, tag: 't1', shares: [share] });
    await syncOnce(mem.store, transport, { node: 'phone1' });
    expect(sent[1]).toMatchObject({ shared: { s1: 7 }, sharesTag: 't1' });
    // `b` forgotten, then the answer's copy of it applied again: it came back into the share.
    expect([...mem.held.keys()]).toEqual(['check:b']);
    expect(mem.state().shared).toEqual({ s1: 9 });
  });

  it('drops the share cursors when the answer names none (the share left)', async () => {
    const mem = memoryStore();
    mem.store.writeShared!({ s1: 4 });
    await syncOnce(mem.store, { sync: async () => answer({ forget: [{ type: 'note', id: 'n1' }], shares: [], sharesTag: 't0' }) }, { node: 'phone1' });
    expect(mem.state()).toEqual({ shared: {}, tag: 't0', shares: [] });
    expect(mem.forgotten).toEqual([{ type: 'note', id: 'n1' }]);
  });
});
