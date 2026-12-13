import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseSignedIn, type SignedIn } from '@unlease/core/sync/accounts';
import type { SyncRecord } from '@unlease/core/sync/record';
import { createTestServer, postSync, rec, T0, TOKEN, type TestServer } from './helpers';

let server: TestServer;
beforeEach(() => {
  server = createTestServer();
});
afterEach(() => server.close());

const device = { name: 'Pixel', app: 'calendar' };

async function call(method: string, path: string, body: unknown, token: string) {
  const response = await server.app.request(path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const text = await response.text();
  return { status: response.status, body: text ? (JSON.parse(text) as any) : null };
}

interface Person extends SignedIn {
  readonly id: string;
  readonly node: string;
}

async function household(): Promise<{ camille: Person; lea: Person }> {
  const claimed = await server.app.request('/api/auth/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ serverKey: TOKEN, name: 'Camille', username: 'camille', password: 'correct horse', device }) });
  const camille = parseSignedIn(await claimed.json())!;
  const made = await call('POST', '/api/users', { name: 'Léa', username: 'lea', role: 'member' }, camille.token);
  const signed = await server.app.request('/api/auth/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: 'lea', password: made.body.temporaryPassword, device }) });
  const lea = parseSignedIn(await signed.json())!;
  await call('PUT', '/api/auth/password', { next: 'lea own password' }, lea.token);
  return { camille: { ...camille, id: camille.account.id, node: 'cam001' }, lea: { ...lea, id: made.body.user.id, node: 'lea001' } };
}

const push = (person: Person, records: SyncRecord[]) => postSync(server, { node: person.node, since: 0, records }, { Authorization: `Bearer ${person.token}` });
const pull = async (person: Person): Promise<SyncRecord[]> => (await postSync(server, { node: `${person.node}x`, since: 0 }, { Authorization: `Bearer ${person.token}` })).body.records;

const event = (id: string, title: string, node: string, over: Record<string, unknown> = {}, wall = T0 - 9000) =>
  rec('calendarEvent', id, { title, description: 'Chez le Dr Petit', place: '12 rue des Lilas', start: '2026-11-02T14:30', end: '2026-11-02T15:00', timeZone: 'Europe/Paris', rrule: '', exdates: [], recurringId: null, originalStart: '', reminders: [], labelIds: [], contactIds: [], files: [], feedId: null, uid: '', url: '', color: null, dayOff: false, trashedAt: null, createdAt: T0, deletedAt: null, ...over }, wall, node);

const invite = (camille: Person, lea: Person, detail: 'details' | 'busy' = 'details', id = 'share-1') =>
  push(camille, [rec('calendarShare', id, { personId: lea.id, personName: 'Léa', personColor: 'blue', detail, createdAt: T0, deletedAt: null }, T0 - 8000, camille.node)]);

describe('a calendar shared with a person of the server', () => {
  it('reaches them as an invitation, and holds nothing until they accept', async () => {
    const { camille, lea } = await household();
    await push(camille, [event('dentist', 'Dentiste', camille.node)]);
    await invite(camille, lea);
    const hers = await pull(lea);
    const feed = hers.find(record => record.type === 'calendarFeed')!;
    expect(feed.fields).toMatchObject({ kind: 'person', name: 'Camille', url: `person:${camille.id}`, accepted: false, detail: 'details' });
    expect(hers.filter(record => record.type === 'calendarEvent')).toEqual([]);
    expect(server.records.get('calendarShare', 'share-1')?.fields.state).toBe('pending');
  });

  it('once accepted, holds the owner’s own events, and follows their changes', async () => {
    const { camille, lea } = await household();
    await push(camille, [event('dentist', 'Dentiste', camille.node), event('ics', 'Match', camille.node, { feedId: 'some-feed' }), event('binned', 'Annulé', camille.node, { trashedAt: T0 })]);
    await invite(camille, lea);
    await push(lea, [rec('calendarFeed', 'share-1', { accepted: true }, T0 + 1000, lea.node)]);
    expect(server.records.get('calendarShare', 'share-1')?.fields.state).toBe('accepted');
    let events = (await pull(lea)).filter(record => record.type === 'calendarEvent' && record.fields.deletedAt === null);
    expect(events.map(record => record.fields.title)).toEqual(['Dentiste']);
    expect(events[0]!.fields).toMatchObject({ feedId: 'share-1', place: '12 rue des Lilas', reminders: [] });
    // Camille moves it and adds another: Léa's copy follows.
    await push(camille, [event('dentist', 'Dentiste', camille.node, { start: '2026-11-03T09:00', end: '2026-11-03T09:30' }, T0 - 100), event('dinner', 'Dîner', camille.node, {}, T0 - 100)]);
    events = (await pull(lea)).filter(record => record.type === 'calendarEvent' && record.fields.deletedAt === null);
    expect(events.map(record => [record.fields.title, record.fields.start]).sort()).toEqual([
      ['Dentiste', '2026-11-03T09:00'],
      ['Dîner', '2026-11-02T14:30'],
    ]);
    // Nothing of it reaches Camille's own world twice, and Léa's copies are never Camille's records.
    expect(server.records.ofType('calendarEvent').filter(record => record.fields.feedId === 'share-1')).toEqual([]);
  });

  it('shares only when one is busy, without the words', async () => {
    const { camille, lea } = await household();
    await push(camille, [event('dentist', 'Dentiste', camille.node)]);
    await invite(camille, lea, 'busy');
    await push(lea, [rec('calendarFeed', 'share-1', { accepted: true }, T0 + 1000, lea.node)]);
    const copy = (await pull(lea)).find(record => record.type === 'calendarEvent')!;
    expect(copy.fields).toMatchObject({ title: '', description: '', place: '', start: '2026-11-02T14:30' });
  });

  it('ends when the owner stops sharing, or the other person removes it', async () => {
    const { camille, lea } = await household();
    await push(camille, [event('dentist', 'Dentiste', camille.node)]);
    await invite(camille, lea);
    await push(lea, [rec('calendarFeed', 'share-1', { accepted: true }, T0 + 1000, lea.node)]);
    // Léa removes it: declined on Camille's side, its events gone from Léa's.
    await push(lea, [rec('calendarFeed', 'share-1', { deletedAt: T0 + 2000 }, T0 + 2000, lea.node)]);
    expect(server.records.get('calendarShare', 'share-1')?.fields.state).toBe('declined');
    expect((await pull(lea)).filter(record => record.type === 'calendarEvent' && record.fields.deletedAt === null)).toEqual([]);
    // Another invitation, accepted, then revoked by Camille.
    await invite(camille, lea, 'details', 'share-2');
    await push(lea, [rec('calendarFeed', 'share-2', { accepted: true }, T0 + 3000, lea.node)]);
    await push(camille, [rec('calendarShare', 'share-2', { deletedAt: T0 + 4000 }, T0 + 4000, camille.node)]);
    const hers = await pull(lea);
    expect(hers.find(record => record.id === 'share-2')?.fields.deletedAt).not.toBeNull();
    expect(hers.filter(record => record.type === 'calendarEvent' && record.fields.deletedAt === null)).toEqual([]);
  });

  it('never writes on a calendar of the other person that only bears the invitation’s id', async () => {
    const { camille, lea } = await household();
    await push(lea, [rec('calendarFeed', 'holidays', { kind: 'holidays', name: 'Jours fériés', url: 'nager:FR', color: 'green', hidden: false, position: 'a0', createdAt: T0, deletedAt: null }, T0 - 9000, lea.node)]);
    await invite(camille, lea, 'details', 'holidays');
    expect((await pull(lea)).find(record => record.id === 'holidays')?.fields.name).toBe('Jours fériés');
    expect(server.records.get('calendarShare', 'holidays')?.fields.state).toBe('declined');
  });
});
