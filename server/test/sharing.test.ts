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
// What is shared bears an id a device minted (a UUID), never one of the fixed ids every person's data holds.
const LIST = '01a00000-0000-7000-8000-0000000000a1';
const TRIP = '01a00000-0000-7000-8000-0000000000a2';
const HOUSE = '01a00000-0000-7000-8000-0000000000a3';
const DAYS = '01a00000-0000-7000-8000-0000000000a4';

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
    rec('note', LIST, { kind: 'checklist', title: 'Courses', pinned: true, archived: false, labelIds: ['label-maison'], position: 'a0', trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 9000, camille.node),
    rec('check', 'bread', { noteId: LIST, text: 'Pain', checked: false, position: 'a0', createdAt: T0 }, T0 - 9000, camille.node),
    rec('check', 'milk', { noteId: LIST, text: 'Lait', checked: false, position: 'a1', createdAt: T0 }, T0 - 9000, camille.node),
  ]);
}

describe('sharing a note', () => {
  it('sends it and its lines to the member, with their own pin, labels and place', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    const shared = await call('POST', '/api/shares', { rootType: 'note', rootId: LIST, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    expect(shared.status).toBe(200);
    expect(shared.body).toMatchObject({ root: { type: 'note', id: LIST }, role: 'owner', members: [{ person: { name: 'Léa' }, role: 'editor' }] });

    const first = await sync(lea);
    expect(ids(first)).toEqual([LIST, 'bread', 'milk'].sort());
    expect(first.shares).toEqual([expect.objectContaining({ id: shared.body.id, role: 'editor', owner: expect.objectContaining({ name: 'Camille' }) })]);
    const note = first.records.find(record => record.id === LIST)!;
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
    await call('POST', '/api/shares', { rootType: 'note', rootId: LIST, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea);
    await sync(camille);
    await sync(lea, [rec('check', 'eggs', { noteId: LIST, text: 'Œufs', checked: false, position: 'a2', createdAt: T0 }, T0 - 1000, lea.node), rec('note', LIST, { pinned: true }, T0 + 1000, lea.node)]);
    // In Camille's world, not Léa's.
    expect(server.records.get('check', 'eggs')?.fields.text).toBe('Œufs');
    expect(server.worlds.of(server.accounts.get(lea.id)!).records.get('check', 'eggs')).toBeUndefined();
    const camilleSees = await sync(camille);
    expect(ids(camilleSees)).toEqual(['eggs']);
    // Léa's pin is hers: Camille's note keeps her own.
    expect(server.records.get('note', LIST)?.fields.pinned).toBe(true);
    const leaSees = await sync({ ...lea, since: 0, shared: {} });
    expect(leaSees.records.find(record => record.id === LIST)?.fields.pinned).toBe(true);
  });

  it('refuses a viewer’s edit: their device drops its copy and takes the record again, and forgets what they add', async () => {
    const { camille, hugo } = await household();
    await groceries(camille);
    await call('POST', '/api/shares', { rootType: 'note', rootId: LIST, members: [{ userId: hugo.id, role: 'viewer' }] }, camille.token);
    await sync(hugo);
    const before = server.records.maxSeq();
    // Even under a clock years ahead, nothing of the owner's is written.
    const answer = await sync(hugo, [rec('check', 'bread', { text: 'Brioche' }, T0 + 20 * 365 * 86_400_000, hugo.node), rec('check', 'beer', { noteId: LIST, text: 'Bière', checked: false, position: 'a3', createdAt: T0 }, T0 - 500, hugo.node)]);
    expect(answer.forget?.map(ref => ref.id).sort()).toEqual(['beer', 'bread']);
    expect(answer.records.find(record => record.id === 'bread')?.fields.text).toBe('Pain');
    expect(server.records.get('check', 'bread')?.fields.text).toBe('Pain');
    expect(server.records.maxSeq()).toBe(before);
    // The owner's later edit still wins.
    await sync(camille, [rec('check', 'bread', { text: 'Pain complet' }, T0 + 1000, camille.node)]);
    expect(server.records.get('check', 'bread')?.fields.text).toBe('Pain complet');
  });

  it('takes what leaves the note off the member’s devices', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    await sync(camille, [rec('note', 'other', { kind: 'checklist', title: 'Autre', pinned: false, archived: false, labelIds: [], position: 'a1', trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 8000, camille.node)]);
    await call('POST', '/api/shares', { rootType: 'note', rootId: LIST, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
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
    await call('POST', '/api/shares', { rootType: 'note', rootId: LIST, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea, [rec('note', 'lea-note', { kind: 'checklist', title: 'Mine', pinned: false, archived: false, labelIds: [], position: 'a0', trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 7000, lea.node)]);
    await sync(lea);
    await sync(lea, [rec('check', 'bread', { noteId: 'lea-note' }, T0 - 50, lea.node)]);
    expect(server.records.get('check', 'bread')?.fields.noteId).toBe(LIST);
    const back = (await sync({ ...lea, since: 0, shared: {} })).records.find(record => record.id === 'bread');
    expect(back?.fields.noteId).toBe(LIST);
  });

  it('lets a member leave by putting it in their bin, the owner’s note untouched', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    await call('POST', '/api/shares', { rootType: 'note', rootId: LIST, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea);
    const left = await sync(lea, [rec('note', LIST, { trashedAt: T0 }, T0 - 10, lea.node)]);
    expect(left.forget?.map(ref => ref.id).sort()).toEqual([LIST, 'bread', 'milk'].sort());
    expect(left.shares).toEqual([]);
    expect(server.records.get('note', LIST)?.fields.trashedAt).toBeNull();
    expect((await call('GET', '/api/auth/me', undefined, camille.token)).status).toBe(200);
  });

  it('lets a member leave a list by deleting it, without binning the owner’s tasks with it', async () => {
    const { camille, lea } = await household();
    await sync(camille, [
      rec('taskList', HOUSE, { title: 'Maison', position: 'a1', sort: 'mine', createdAt: T0, deletedAt: null }, T0 - 9000, camille.node),
      rec('task', 't1', { listId: HOUSE, parentId: null, title: 'Aspirateur', position: 'a0', createdAt: T0, trashedAt: null, deletedAt: null }, T0 - 9000, camille.node),
    ]);
    await call('POST', '/api/shares', { rootType: 'taskList', rootId: HOUSE, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea);
    // Léa's app deletes the list and bins its tasks in one push, the tasks first.
    const left = await sync(lea, [rec('task', 't1', { trashedAt: T0 + 100 }, T0 + 100, lea.node), rec('taskList', HOUSE, { deletedAt: T0 + 100 }, T0 + 100, lea.node)]);
    expect(left.forget?.map(ref => ref.id).sort()).toEqual([HOUSE, 't1'].sort());
    expect(server.records.get('task', 't1')?.fields.trashedAt).toBeNull();
    expect(server.records.get('taskList', HOUSE)?.fields.deletedAt).toBeNull();
  });

  it('forgets it on the members’ devices once unshared', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    const shared = await call('POST', '/api/shares', { rootType: 'note', rootId: LIST, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea);
    expect((await call('DELETE', `/api/shares/${shared.body.id}`, undefined, camille.token)).status).toBe(204);
    const answer = await sync(lea);
    expect(answer.forget?.map(ref => ref.id).sort()).toEqual([LIST, 'bread', 'milk'].sort());
    expect(answer.shares).toEqual([]);
  });

  it('wakes a member’s waiting device when the owner writes', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    await call('POST', '/api/shares', { rootType: 'note', rootId: LIST, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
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
    await call('POST', '/api/shares', { rootType: 'note', rootId: LIST, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    const older = await postSync(server, { node: 'old001', since: 0 }, { Authorization: `Bearer ${lea.token}` });
    expect(older.body.records).toEqual([]);
    expect(older.body.sharedCursors).toBeUndefined();
  });

  it('refuses to share what is not one’s own, or not shareable', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    expect((await call('POST', '/api/shares', { rootType: 'note', rootId: LIST, members: [{ userId: camille.id, role: 'editor' }] }, lea.token)).status).toBe(404);
    expect((await call('POST', '/api/shares', { rootType: 'check', rootId: 'bread', members: [{ userId: lea.id, role: 'editor' }] }, camille.token)).status).toBe(404);
    expect((await call('POST', '/api/shares', { rootType: 'note', rootId: LIST, members: [{ userId: camille.id, role: 'editor' }] }, camille.token)).status).toBe(400);
  });
});

describe('the files of what is shared', () => {
  it('are read by their owner and by who a share puts them in front of, no one else', async () => {
    const { camille, lea, hugo } = await household();
    const FILE = '01a00000-0000-7000-8000-0000000000f1';
    const put = (person: Person) => server.app.request(`/api/files/${FILE}`, { method: 'PUT', headers: { Authorization: `Bearer ${person.token}`, 'Content-Type': 'application/pdf' }, body: Buffer.from('%PDF-1.4 plan') });
    const get = (person: Person) => server.app.request(`/api/blobs/${FILE}?variant=original`, { headers: { Authorization: `Bearer ${person.token}` } });
    expect((await put(camille)).status).toBe(200);
    expect((await get(camille)).status).toBe(200);
    expect((await get(lea)).status).toBe(404);
    // Never replaced by someone else sending the same id.
    expect((await put(lea)).status).toBe(404);
    await sync(camille, [
      rec('block', TRIP, { parentId: null, position: 'a0', kind: 'page', text: 'Voyage', trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 6000, camille.node),
      rec('block', 'plan', { parentId: TRIP, position: 'a0', kind: 'file', text: '', fileId: FILE, fileName: 'plan.pdf', mime: 'application/pdf', bytes: 13, uploaded: true, trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 6000, camille.node),
    ]);
    await call('POST', '/api/shares', { rootType: 'block', rootId: TRIP, members: [{ userId: lea.id, role: 'viewer' }] }, camille.token);
    expect((await get(lea)).status).toBe(200);
    expect((await get(hugo)).status).toBe(404);
  });
});

describe('what the review found, kept fixed', () => {
  const page = (owner: Person, id: string, title: string) => rec('block', id, { parentId: null, position: 'a0', kind: 'page', text: title, trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 6000, owner.node);
  const fileBlock = (who: Person, id: string, parent: string, file: string, wall = T0 - 5000) => rec('block', id, { parentId: parent, position: 'a0', kind: 'file', text: '', fileId: file, fileName: 'plan.pdf', mime: 'application/pdf', bytes: 13, uploaded: true, trashedAt: null, deletedAt: null, createdAt: T0 }, wall, who.node);
  const put = (person: Person, file: string) => server.app.request(`/api/files/${file}`, { method: 'PUT', headers: { Authorization: `Bearer ${person.token}`, 'Content-Type': 'application/pdf' }, body: Buffer.from('%PDF-1.4 plan') });
  const get = (person: Person, file: string) => server.app.request(`/api/blobs/${file}?variant=original`, { headers: { Authorization: `Bearer ${person.token}` } });
  const F1 = '01a00000-0000-7000-8000-0000000000a1';
  const F2 = '01a00000-0000-7000-8000-0000000000a2';

  it('a member’s upload into a shared page stays its owner’s to read once the share ends', async () => {
    const { camille, lea } = await household();
    await sync(camille, [page(camille, TRIP, 'Voyage')]);
    const share = (await call('POST', '/api/shares', { rootType: 'block', rootId: TRIP, members: [{ userId: lea.id, role: 'editor' }] }, camille.token)).body;
    await sync(lea);
    expect((await put(lea, F1)).status).toBe(200);
    await sync(lea, [fileBlock(lea, '01a00000-0000-7000-8000-0000000000b1', TRIP, F1, T0 + 1000)]);
    expect((await get(camille, F1)).status).toBe(200);
    expect((await call('DELETE', `/api/shares/${share.id}`, undefined, camille.token)).status).toBeLessThan(300);
    // The page still names the file: it is Camille's now, and no longer Léa's to read.
    expect((await get(camille, F1)).status).toBe(200);
    expect((await get(lea, F1)).status).toBe(404);
  });

  it('a share opens its own files only, and a viewer cannot take a file’s id before its owner sends it', async () => {
    const { camille, lea } = await household();
    await put(camille, F1);
    await sync(camille, [page(camille, TRIP, 'Voyage'), page(camille, HOUSE, 'Privé'), fileBlock(camille, '01a00000-0000-7000-8000-0000000000b2', HOUSE, F1), fileBlock(camille, '01a00000-0000-7000-8000-0000000000b3', TRIP, F2)]);
    await call('POST', '/api/shares', { rootType: 'block', rootId: TRIP, members: [{ userId: lea.id, role: 'viewer' }] }, camille.token);
    // A private page's file, even one its versions keep, is not opened by sharing another page.
    expect((await get(lea, F1)).status).toBe(404);
    // The shared page names F2, not sent yet: Léa cannot fill it; Camille's upload goes through and is what she reads.
    expect((await put(lea, F2)).status).toBe(404);
    expect((await put(camille, F2)).status).toBe(200);
    expect((await get(lea, F2)).status).toBe(200);
  });

  it('an editor cannot hand a shared event to a subscription, which would delete it', async () => {
    const { camille, lea } = await household();
    const EVENT = '01a00000-0000-7000-8000-0000000000e1';
    await sync(camille, [rec('calendarEvent', EVENT, { title: 'Dîner', start: '2026-11-02T19:00', end: '2026-11-02T21:00', timeZone: 'Europe/Paris', rrule: '', recurringId: null, feedId: null, trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 6000, camille.node)]);
    await call('POST', '/api/shares', { rootType: 'calendarEvent', rootId: EVENT, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea);
    await sync(lea, [rec('calendarEvent', EVENT, { feedId: 'holidays', title: 'Dîner chez nous' }, T0 + 1000, lea.node)]);
    const kept = server.worlds.of(server.accounts.get(camille.id)!).records.get('calendarEvent', EVENT)!;
    expect(kept.fields.feedId).toBeNull();
  });
});

describe('what Claude cost, per person', () => {
  it('is told to each person for themselves, and person by person to an admin only', async () => {
    const { camille, lea } = await household();
    const usage = { model: 'claude-haiku-5-5', inputTokens: 1000, outputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0 };
    // Each person's world records its own calls; the budget and the totals stay the server's.
    server.worlds.of(server.accounts.get(lea.id)!).suite.usage.record('read', { ok: true, cached: false, error: null, durationMs: 10, usage: { ...usage, costUsd: 0.5 } });
    server.worlds.of(server.accounts.get(camille.id)!).suite.usage.record('read', { ok: true, cached: false, error: null, durationMs: 10, usage: { ...usage, costUsd: 0.25 } });
    const hers = (await call('GET', '/api/usage', undefined, lea.token)).body;
    expect(hers.monthToDate.costUsd).toBe(0.75);
    expect(hers.mine).toEqual({ userId: lea.id, calls: 1, costUsd: 0.5 });
    expect(hers.people).toBeUndefined();
    const admin = (await call('GET', '/api/usage', undefined, camille.token)).body;
    expect(admin.mine).toEqual({ userId: camille.id, calls: 1, costUsd: 0.25 });
    expect(admin.people).toEqual([
      { userId: lea.id, calls: 1, costUsd: 0.5 },
      { userId: camille.id, calls: 1, costUsd: 0.25 },
    ]);
  });
});

describe('what a share never touches', () => {
  it('leaves each person’s fixed records their own, and refuses to share one', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    await sync(camille, [rec('note', 'inbox', { kind: 'links', title: 'Non classé', position: 'a0', trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 9000, camille.node)]);
    await call('POST', '/api/shares', { rootType: 'note', rootId: LIST, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea);
    // Léa's own « Non classé » bears the same id as Camille's: it is hers, in her world.
    const answer = await sync(lea, [rec('note', 'inbox', { kind: 'links', title: 'Non classé', position: 'a0', trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 100, lea.node)]);
    expect(answer.forget).toBeUndefined();
    expect(server.worlds.of(server.accounts.get(lea.id)!).records.get('note', 'inbox')).toBeDefined();
    expect((await call('POST', '/api/shares', { rootType: 'note', rootId: 'inbox', members: [{ userId: lea.id, role: 'editor' }] }, camille.token)).status).toBe(400);
  });

  it('keeps an editor inside the share, even with two copies of one record in a push', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    await sync(camille, [rec('note', 'private', { kind: 'checklist', title: 'Privé', position: 'a1', trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 9000, camille.node), rec('check', 'secret', { noteId: 'private', text: 'Cadeau de Léa', checked: false, position: 'a0', createdAt: T0 }, T0 - 9000, camille.node)]);
    await call('POST', '/api/shares', { rootType: 'note', rootId: LIST, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea);
    // The same new record twice: under the shared note, then under Camille's private one.
    await sync(lea, [rec('check', 'sneak', { noteId: LIST, text: 'x', checked: false, position: 'a9', createdAt: T0 }, T0 + 10, lea.node), rec('check', 'sneak', { noteId: 'private' }, T0 + 20, lea.node)]);
    expect(server.records.get('check', 'sneak')?.fields.noteId ?? LIST).not.toBe('private');
    // A new record under the share never lands on one Camille already holds outside it.
    const answer = await sync(lea, [rec('check', 'secret', { noteId: LIST, text: 'écrasé', checked: true, position: 'a9', createdAt: T0 }, T0 + 30, lea.node)]);
    expect(answer.forget).toEqual([{ type: 'check', id: 'secret' }]);
    expect(server.records.get('check', 'secret')?.fields).toMatchObject({ noteId: 'private', text: 'Cadeau de Léa' });
  });

  it('drops an edit of what was shared arriving after the share ended, instead of keeping a stray', async () => {
    const { camille, lea } = await household();
    await groceries(camille);
    const shared = await call('POST', '/api/shares', { rootType: 'note', rootId: LIST, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    await sync(lea);
    await call('DELETE', `/api/shares/${shared.body.id}`, undefined, camille.token);
    const answer = await sync(lea, [rec('check', 'bread', { text: 'Brioche' }, T0 + 50, lea.node)]);
    expect(answer.forget?.map(ref => ref.id)).toContain('bread');
    expect(server.worlds.of(server.accounts.get(lea.id)!).records.get('check', 'bread')).toBeUndefined();
    expect(server.records.get('check', 'bread')?.fields.text).toBe('Pain');
  });
});

describe('sharing a page', () => {
  it('sends a member what a page moved into the shared one brings along, and never nests two shares', async () => {
    const { camille, lea } = await household();
    const block = (id: string, parentId: string | null, kind: string, text: string, wall = T0 - 6000) => rec('block', id, { parentId, position: 'a0', kind, text, trashedAt: null, deletedAt: null, createdAt: T0 }, wall, camille.node);
    await sync(camille, [block(TRIP, null, 'page', 'Voyage'), block(DAYS, null, 'page', 'Jours'), block('day-1', DAYS, 'text', 'Jeudi')]);
    await call('POST', '/api/shares', { rootType: 'block', rootId: TRIP, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    expect(ids(await sync(lea))).toEqual([TRIP]);
    // Camille moves « Jours » into the shared page: its blocks, unchanged, come along.
    await sync(camille, [rec('block', DAYS, { parentId: TRIP }, T0 - 50, camille.node)]);
    expect(ids(await sync(lea))).toEqual([DAYS, 'day-1'].sort());
    // What lies inside a share cannot be shared again, nor what holds one.
    expect((await call('POST', '/api/shares', { rootType: 'block', rootId: DAYS, members: [{ userId: lea.id, role: 'editor' }] }, camille.token)).status).toBe(409);
    await sync(camille, [block('01a00000-0000-7000-8000-0000000000b1', null, 'page', 'Tout')]);
    await sync(camille, [rec('block', TRIP, { parentId: '01a00000-0000-7000-8000-0000000000b1' }, T0 - 40, camille.node)]);
    expect((await call('POST', '/api/shares', { rootType: 'block', rootId: '01a00000-0000-7000-8000-0000000000b1', members: [{ userId: lea.id, role: 'editor' }] }, camille.token)).status).toBe(409);
  });

  it('places a member’s new subpage in the owner’s page, and keeps their own pages out of it', async () => {
    const { camille, lea } = await household();
    const block = (id: string, parentId: string | null, text: string, node: string) => rec('block', id, { parentId, position: 'a0', kind: 'page', text, trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 6000, node);
    await sync(camille, [block(TRIP, null, 'Voyage', camille.node), block(DAYS, TRIP, 'Jours', camille.node)]);
    await call('POST', '/api/shares', { rootType: 'block', rootId: TRIP, members: [{ userId: lea.id, role: 'editor' }] }, camille.token);
    const first = await sync(lea);
    expect(ids(first)).toEqual([TRIP, DAYS].sort());
    // Where it sits in Léa's pages is hers: at her top level.
    expect(first.records.find(record => record.id === TRIP)?.fields.parentId).toBeNull();
    await sync(lea, [block('lea-sub', DAYS, 'Idées de Léa', lea.node), block('lea-own', null, 'Mes pages', lea.node)]);
    expect(server.records.get('block', 'lea-sub')?.fields.parentId).toBe(DAYS);
    expect(server.records.get('block', 'lea-own')).toBeUndefined();
    // Her own page moved into the shared one: refused.
    await sync(lea, [rec('block', 'lea-own', { parentId: TRIP }, T0 - 20, lea.node)]);
    expect(server.worlds.of(server.accounts.get(lea.id)!).records.get('block', 'lea-own')?.fields.parentId).toBeNull();
    // Sharing a block that is not a page is refused.
    expect((await call('POST', '/api/shares', { rootType: 'block', rootId: DAYS, members: [{ userId: lea.id, role: 'editor' }] }, camille.token)).status).toBe(409);
  });
});
