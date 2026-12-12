import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseSignedIn, type SignedIn } from '@unlease/core/sync/accounts';
import { parseSyncResponse, type SyncResponse } from '@unlease/core/sync/protocol';
import type { SyncRecord } from '@unlease/core/sync/record';
import { createTestServer, postSync, rec, T0, TOKEN, type TestServer } from './helpers';

let server: TestServer;
beforeEach(() => {
  server = createTestServer();
});
afterEach(() => server.close());

const device = { name: 'Pixel', app: 'notes' };

async function call(method: string, path: string, body: unknown, token: string) {
  const response = await server.app.request(path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const text = await response.text();
  return { status: response.status, body: text ? (JSON.parse(text) as any) : null };
}

interface Person extends SignedIn {
  readonly id: string;
  readonly node: string;
  /** What their device holds: its cursors, as a device keeps them. */
  since: number;
  shared: Record<string, number>;
  tag?: string;
}

async function household(): Promise<{ camille: Person; lea: Person; hugo: Person }> {
  const claimed = await server.app.request('/api/auth/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ serverKey: TOKEN, name: 'Camille', username: 'camille', password: 'correct horse', device }) });
  const camille = parseSignedIn(await claimed.json())!;
  const make = async (name: string, username: string, node: string): Promise<Person> => {
    const made = await call('POST', '/api/users', { name, username, role: 'member' }, camille.token);
    const signed = await server.app.request('/api/auth/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: username, password: made.body.temporaryPassword, device }) });
    const person = parseSignedIn(await signed.json())!;
    await call('PUT', '/api/auth/password', { next: `${username} own password` }, person.token);
    return { ...person, id: made.body.user.id, node, since: 0, shared: {} };
  };
  return { camille: { ...camille, id: camille.account.id, node: 'cam001', since: 0, shared: {} }, lea: await make('Léa', 'lea', 'lea001'), hugo: await make('Hugo', 'hugo', 'hug001') };
}

/** One sync of a person's device, which keeps the cursors the answer gives, as the engine does. */
async function sync(person: Person, records: SyncRecord[] = [], wait = 0): Promise<SyncResponse> {
  const answer = await postSync(server, { node: person.node, since: person.since, records, wait, shared: person.shared, ...(person.tag ? { sharesTag: person.tag } : {}) }, { Authorization: `Bearer ${person.token}` });
  expect(answer.status).toBe(200);
  const response = parseSyncResponse(answer.body)!;
  person.since = response.cursor;
  if (response.sharedCursors) person.shared = { ...response.sharedCursors };
  else if (response.forget) person.shared = {};
  if (response.sharesTag) person.tag = response.sharesTag;
  return response;
}

const ids = (response: SyncResponse): string[] => response.records.map(record => record.id).sort();

/** Camille's shopping list, pinned, with two lines. */
async function groceries(camille: Person): Promise<void> {
  await sync(camille, [
    rec('note', 'list', { kind: 'checklist', title: 'Courses', pinned: true, archived: false, labelIds: ['label-maison'], position: 'a0', trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 9000, camille.node),
    rec('check', 'bread', { noteId: 'list', text: 'Pain', checked: false, position: 'a0', createdAt: T0 }, T0 - 9000, camille.node),
    rec('check', 'milk', { noteId: 'list', text: 'Lait', checked: false, position: 'a1', createdAt: T0 }, T0 - 9000, camille.node),
  ]);
}

describe('sharing a note', () => {
  it('sends it and its lines to the member, with their own pin, labels and place', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    const shared = await call('POST', '/api/shares', { rootType: 'note', rootId: 'list', members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    expect(shared.status).toBe(200);
    expect(shared.body).toMatchObject({ root: { type: 'note', id: 'list' }, role: 'owner', members: [{ person: { name: 'Léa' }, role: 'editor' }] });

    const first = await sync(lea);
    expect(ids(first)).toEqual(['bread', 'list', 'milk']);
    expect(first.shares).toEqual([expect.objectContaining({ id: shared.body.id, role: 'editor', owner: expect.objectContaining({ name: 'Camille' }) })]);
    const note = first.records.find(record => record.id === 'list')!;
    // Camille's pin and label stay hers.
    expect(note.fields).toMatchObject({ title: 'Courses', pinned: false, labelIds: [] });
    // Nothing new: the cursors hold, the shares are not said again.
    const again = await sync(lea);
    expect(again.records).toEqual([]);
    expect(again.shares).toBeUndefined();
    // Camille's devices learn it is shared.
    expect((await sync(camille)).shares?.[0]).toMatchObject({ role: 'owner' });
  });

  it('lets an editor write into the owner’s note, and keeps their pin to themselves', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    await call('POST', '/api/shares', { rootType: 'note', rootId: 'list', members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea);
    await sync(camille);
    await sync(lea, [rec('check', 'eggs', { noteId: 'list', text: 'Œufs', checked: false, position: 'a2', createdAt: T0 }, T0 - 1000, lea.node), rec('note', 'list', { pinned: true }, T0 + 1000, lea.node)]);
    // In Camille's world, not Léa's.
    expect(server.records.get('check', 'eggs')?.fields.text).toBe('Œufs');
    expect(server.worlds.of(server.accounts.get(lea.id)!).records.get('check', 'eggs')).toBeUndefined();
    const camilleSees = await sync(camille);
    expect(ids(camilleSees)).toEqual(['eggs']);
    // Léa's pin is hers: Camille's note keeps her own.
    expect(server.records.get('note', 'list')?.fields.pinned).toBe(true);
    const leaSees = await sync({ ...lea, since: 0, shared: {} });
    expect(leaSees.records.find(record => record.id === 'list')?.fields.pinned).toBe(true);
  });

  it('undoes a viewer’s edit on their device, and forgets what they add', async () => {
    const { camille, hugo } = await household();
    await groceries(camille);
    await call('POST', '/api/shares', { rootType: 'note', rootId: 'list', members: [{ userId: hugo.id, role: 'viewer' }] }, camille.token);
    await sync(hugo);
    const answer = await sync(hugo, [rec('check', 'bread', { text: 'Brioche' }, T0 - 500, hugo.node), rec('check', 'beer', { noteId: 'list', text: 'Bière', checked: false, position: 'a3', createdAt: T0 }, T0 - 500, hugo.node)]);
    expect(answer.forget).toEqual([{ type: 'check', id: 'beer' }]);
    expect(server.records.get('check', 'bread')?.fields.text).toBe('Pain');
    // Pain again, under a clock after Hugo's: his device takes it back.
    const back = answer.records.find(record => record.id === 'bread') ?? (await sync(hugo)).records.find(record => record.id === 'bread');
    expect(back?.fields.text).toBe('Pain');
    expect(back!.clocks.text! > rec('check', 'bread', { text: 'Brioche' }, T0 - 500, hugo.node).clocks.text!).toBe(true);
  });

  it('takes what leaves the note off the member’s devices', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    await sync(camille, [rec('note', 'other', { kind: 'checklist', title: 'Autre', pinned: false, archived: false, labelIds: [], position: 'a1', trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 8000, camille.node)]);
    await call('POST', '/api/shares', { rootType: 'note', rootId: 'list', members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea);
    // Camille moves the milk to her own note.
    await sync(camille, [rec('check', 'milk', { noteId: 'other' }, T0 - 100, camille.node)]);
    const answer = await sync(lea);
    expect(answer.forget).toEqual([{ type: 'check', id: 'milk' }]);
    // Said once: the next sync has nothing to forget.
    expect((await sync(lea)).forget).toBeUndefined();
  });

  it('refuses a move across people’s data, undoing the container', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    await call('POST', '/api/shares', { rootType: 'note', rootId: 'list', members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea, [rec('note', 'lea-note', { kind: 'checklist', title: 'Mine', pinned: false, archived: false, labelIds: [], position: 'a0', trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 7000, lea.node)]);
    await sync(lea);
    await sync(lea, [rec('check', 'bread', { noteId: 'lea-note' }, T0 - 50, lea.node)]);
    expect(server.records.get('check', 'bread')?.fields.noteId).toBe('list');
    const back = (await sync({ ...lea, since: 0, shared: {} })).records.find(record => record.id === 'bread');
    expect(back?.fields.noteId).toBe('list');
  });

  it('lets a member leave by putting it in their bin, the owner’s note untouched', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    await call('POST', '/api/shares', { rootType: 'note', rootId: 'list', members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea);
    const left = await sync(lea, [rec('note', 'list', { trashedAt: T0 }, T0 - 10, lea.node)]);
    expect(left.forget?.map(ref => ref.id).sort()).toEqual(['bread', 'list', 'milk']);
    expect(left.shares).toEqual([]);
    expect(server.records.get('note', 'list')?.fields.trashedAt).toBeNull();
    expect((await call('GET', '/api/auth/me', undefined, camille.token)).status).toBe(200);
  });

  it('lets a member leave a list by deleting it, without binning the owner’s tasks with it', async () => {
    const { camille, lea } = await household();
    await sync(camille, [
      rec('taskList', 'house', { title: 'Maison', position: 'a1', sort: 'mine', createdAt: T0, deletedAt: null }, T0 - 9000, camille.node),
      rec('task', 't1', { listId: 'house', parentId: null, title: 'Aspirateur', position: 'a0', createdAt: T0, trashedAt: null, deletedAt: null }, T0 - 9000, camille.node),
    ]);
    await call('POST', '/api/shares', { rootType: 'taskList', rootId: 'house', members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea);
    // Léa's app deletes the list and bins its tasks in one push, the tasks first.
    const left = await sync(lea, [rec('task', 't1', { trashedAt: T0 + 100 }, T0 + 100, lea.node), rec('taskList', 'house', { deletedAt: T0 + 100 }, T0 + 100, lea.node)]);
    expect(left.forget?.map(ref => ref.id).sort()).toEqual(['house', 't1']);
    expect(server.records.get('task', 't1')?.fields.trashedAt).toBeNull();
    expect(server.records.get('taskList', 'house')?.fields.deletedAt).toBeNull();
  });

  it('forgets it on the members’ devices once unshared', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    const shared = await call('POST', '/api/shares', { rootType: 'note', rootId: 'list', members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea);
    expect((await call('DELETE', `/api/shares/${shared.body.id}`, undefined, camille.token)).status).toBe(204);
    const answer = await sync(lea);
    expect(answer.forget?.map(ref => ref.id).sort()).toEqual(['bread', 'list', 'milk']);
    expect(answer.shares).toEqual([]);
  });

  it('wakes a member’s waiting device when the owner writes', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    await call('POST', '/api/shares', { rootType: 'note', rootId: 'list', members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea);
    const waiting = sync(lea, [], 5_000);
    await new Promise(resolve => setTimeout(resolve, 30));
    await sync(camille, [rec('check', 'milk', { checked: true }, T0 - 5, camille.node)]);
    const woken = await waiting;
    expect(ids(woken)).toEqual(['milk']);
  });

  it('sends a device that keeps no share cursors (an older app) nothing of the shares', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    await call('POST', '/api/shares', { rootType: 'note', rootId: 'list', members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    const older = await postSync(server, { node: 'old001', since: 0 }, { Authorization: `Bearer ${lea.token}` });
    expect(older.body.records).toEqual([]);
    expect(older.body.sharedCursors).toBeUndefined();
  });

  it('refuses to share what is not one’s own, or not shareable', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    expect((await call('POST', '/api/shares', { rootType: 'note', rootId: 'list', members: [{ userId: camille.id, role: 'editor' }] }, lea.token)).status).toBe(404);
    expect((await call('POST', '/api/shares', { rootType: 'check', rootId: 'bread', members: [{ userId: lea.id, role: 'editor' }] }, camille.token)).status).toBe(404);
    expect((await call('POST', '/api/shares', { rootType: 'note', rootId: 'list', members: [{ userId: camille.id, role: 'editor' }] }, camille.token)).status).toBe(400);
  });
});

describe('sharing a page', () => {
  it('places a member’s new subpage in the owner’s page, and keeps their own pages out of it', async () => {
    const { camille, lea } = await household();
    const block = (id: string, parentId: string | null, text: string, node: string) => rec('block', id, { parentId, position: 'a0', kind: 'page', text, trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 6000, node);
    await sync(camille, [block('trip', null, 'Voyage', camille.node), block('days', 'trip', 'Jours', camille.node)]);
    await call('POST', '/api/shares', { rootType: 'block', rootId: 'trip', members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    const first = await sync(lea);
    expect(ids(first)).toEqual(['days', 'trip']);
    // Where it sits in Léa's pages is hers: at her top level.
    expect(first.records.find(record => record.id === 'trip')?.fields.parentId).toBeNull();
    await sync(lea, [block('lea-sub', 'days', 'Idées de Léa', lea.node), block('lea-own', null, 'Mes pages', lea.node)]);
    expect(server.records.get('block', 'lea-sub')?.fields.parentId).toBe('days');
    expect(server.records.get('block', 'lea-own')).toBeUndefined();
    // Her own page moved into the shared one: refused.
    await sync(lea, [rec('block', 'lea-own', { parentId: 'trip' }, T0 - 20, lea.node)]);
    expect(server.worlds.of(server.accounts.get(lea.id)!).records.get('block', 'lea-own')?.fields.parentId).toBeNull();
    // Sharing a block that is not a page is refused.
    expect((await call('POST', '/api/shares', { rootType: 'block', rootId: 'days', members: [{ userId: lea.id, role: 'editor' }] }, camille.token)).status).toBe(409);
  });
});
