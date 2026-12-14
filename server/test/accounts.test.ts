import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseAccount, parseProfiles, parseSignedIn, type SignedIn } from '@unlease/core/sync/accounts';
import { hashPassword, needsRehash, verifyPassword } from '../src/accounts/passwords';
import { AUTH, createTestServer, postSync, rec, T0, TOKEN, type TestServer } from './helpers';

let server: TestServer;
beforeEach(() => {
  server = createTestServer();
});
afterEach(() => server.close());

const device = { name: 'Pixel 9', app: 'notes' };

async function call(method: string, path: string, body?: unknown, token?: string) {
  const response = await server.app.request(path, {
    method,
    headers: { ...(token === undefined ? AUTH : token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  return { status: response.status, body: text ? (JSON.parse(text) as any) : null, headers: response.headers };
}

/** The founding account claimed with the server key, as the first device does. */
async function claim(): Promise<SignedIn> {
  const answer = await call('POST', '/api/auth/claim', { serverKey: TOKEN, name: 'Camille Martin', username: 'camille', password: 'correct horse', device }, '');
  expect(answer.status).toBe(200);
  return parseSignedIn(answer.body)!;
}

async function signIn(user: string, password: string) {
  return call('POST', '/api/auth/sessions', { user, password, device }, '');
}

/** An account made by an admin, signed in with its temporary password and given one of its own. */
async function person(admin: SignedIn, name: string, username: string, role: 'admin' | 'member' = 'member'): Promise<SignedIn & { readonly id: string }> {
  const made = await call('POST', '/api/users', { name, username, role }, admin.token);
  expect(made.status).toBe(201);
  const first = parseSignedIn((await signIn(username, made.body.temporaryPassword)).body)!;
  expect((await call('PUT', '/api/auth/password', { next: `${username} own password` }, first.token)).status).toBe(204);
  return { ...first, id: made.body.user.id };
}

describe('the first account', () => {
  it('is claimed with the server key, after which the faces show and the claim is closed', async () => {
    expect(parseProfiles((await call('GET', '/api/auth/profiles', undefined, '')).body)).toEqual({ profiles: null, claim: true });
    expect((await call('GET', '/api/health', undefined, '')).body.accounts).toEqual({ claim: true });

    const refused = await call('POST', '/api/auth/claim', { serverKey: 'not-the-key', name: 'X', username: 'x1', password: 'whatever1', device }, '');
    expect(refused.status).toBe(401);

    const signed = await claim();
    expect(signed.account).toMatchObject({ name: 'Camille Martin', username: 'camille', role: 'admin', mustChangePassword: false, serverKey: false });
    expect(signed.token).toMatch(/^uls_/);

    const profiles = parseProfiles((await call('GET', '/api/auth/profiles', undefined, '')).body)!;
    expect(profiles.claim).toBe(false);
    expect(profiles.profiles?.map(one => one.username)).toEqual(['camille']);
    expect((await call('POST', '/api/auth/claim', { serverKey: TOKEN, name: 'Other', username: 'other', password: 'whatever1', device }, '')).status).toBe(409);
  });

  it('keeps the data a server held before accounts, and the server key keeps opening it', async () => {
    await postSync(server, { node: 'phone1', since: 0, records: [rec('note', 'n1', { title: 'Avant les comptes' }, T0 - 5000)] });
    const signed = await claim();
    const pulled = await postSync(server, { node: 'phone2', since: 0 }, { Authorization: `Bearer ${signed.token}` });
    expect(pulled.body.records.map((one: { id: string }) => one.id)).toContain('n1');
    // A device from before accounts still syncs, as the founding account, and is told to sign in.
    const me = parseAccount((await call('GET', '/api/auth/me')).body)!;
    expect(me).toMatchObject({ username: 'camille', serverKey: true });
  });
});

describe('signing in', () => {
  it('opens a session for the right pair, the same refusal for a wrong password or an unknown name', async () => {
    await claim();
    const wrong = await signIn('camille', 'wrong password');
    const unknown = await signIn('nobody', 'wrong password');
    expect(wrong).toMatchObject({ status: 401, body: { error: 'Wrong name or password' } });
    expect(unknown).toMatchObject({ status: 401, body: { error: 'Wrong name or password' } });
    const right = await signIn('Camille', 'correct horse');
    expect(right.status).toBe(200);
    const sessions = await call('GET', '/api/auth/sessions', undefined, right.body.token);
    expect(sessions.body).toHaveLength(2);
    expect(sessions.body.filter((one: { current: boolean }) => one.current)).toHaveLength(1);
  });

  it('never lets guesses from elsewhere shut a person out of their own account', async () => {
    const proxied = createTestServer({ trustedProxyHeader: 'x-real-ip' });
    try {
      const from = (ip: string, password: string) =>
        proxied.app.request('/api/auth/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Real-IP': ip }, body: JSON.stringify({ user: 'camille', password, device }) });
      await proxied.app.request('/api/auth/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ serverKey: TOKEN, name: 'Camille', username: 'camille', password: 'correct horse', device }) });
      for (let i = 0; i < 6; i += 1) await from('203.0.113.9', `guess ${i}`);
      expect((await from('203.0.113.9', 'correct horse')).status).toBe(429);
      expect((await from('192.168.1.20', 'correct horse')).status).toBe(200);
    } finally {
      proxied.close();
    }
  });

  it('brakes wrong passwords on an account from one address, the right one included', async () => {
    await claim();
    for (let i = 0; i < 5; i += 1) expect((await signIn('camille', `guess ${i}`)).status).toBe(401);
    const braked = await signIn('camille', 'correct horse');
    expect(braked.status).toBe(429);
    expect(Number(braked.headers.get('retry-after'))).toBeGreaterThan(0);
    server.time.value += 16 * 60_000;
    expect((await signIn('camille', 'correct horse')).status).toBe(200);
  });

  it('never parses a body past its limit, nor hashes a password past its own', async () => {
    await claim();
    const huge = await signIn('camille', 'x'.repeat(200_000));
    expect(huge.status).toBe(400);
    const long = await signIn('camille', 'y'.repeat(2000));
    expect(long.status).toBe(401);
  });

  it('signs a device out, and ends every other device when the password changes', async () => {
    const first = await claim();
    const second = parseSignedIn((await signIn('camille', 'correct horse')).body)!;
    expect((await call('PUT', '/api/auth/password', { current: 'nope', next: 'a new password' }, second.token)).status).toBe(401);
    expect((await call('PUT', '/api/auth/password', { current: 'correct horse', next: 'a new password' }, second.token)).status).toBe(204);
    expect((await call('GET', '/api/auth/me', undefined, first.token)).status).toBe(401);
    expect((await call('GET', '/api/auth/me', undefined, second.token)).status).toBe(200);
    expect((await call('DELETE', '/api/auth/sessions/current', undefined, second.token)).status).toBe(204);
    expect((await call('GET', '/api/auth/me', undefined, second.token)).status).toBe(401);
    expect((await signIn('camille', 'a new password')).status).toBe(200);
  });

  it('gives a sibling app of the phone a session of its own', async () => {
    const first = await claim();
    const sibling = parseSignedIn((await call('POST', '/api/auth/sibling', { device: { name: 'Pixel 9', app: 'tasks' } }, first.token)).body)!;
    expect(sibling.token).not.toBe(first.token);
    expect(sibling.account.username).toBe('camille');
    const sessions = await call('GET', '/api/auth/sessions', undefined, first.token);
    expect(sessions.body.map((one: { app: string }) => one.app).sort()).toEqual(['notes', 'tasks']);
  });
});

describe('the people', () => {
  it('lets an admin make an account with a temporary password, which is changed before anything else', async () => {
    const admin = await claim();
    const made = await call('POST', '/api/users', { name: 'Léa', username: 'lea', role: 'member' }, admin.token);
    expect(made.status).toBe(201);
    expect(made.body.temporaryPassword).toMatch(/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);
    expect(made.body.user).toMatchObject({ username: 'lea', role: 'member', mustChangePassword: true, founding: false });

    const lea = parseSignedIn((await signIn('lea', made.body.temporaryPassword)).body)!;
    expect(lea.account.mustChangePassword).toBe(true);
    const blocked = await postSync(server, { node: 'lea001', since: 0 }, { Authorization: `Bearer ${lea.token}` });
    expect(blocked).toMatchObject({ status: 403, body: { mustChangePassword: true } });
    expect((await call('PUT', '/api/auth/password', { next: 'short' }, lea.token)).status).toBe(400);
    expect((await call('PUT', '/api/auth/password', { next: 'lea’s own password' }, lea.token)).status).toBe(204);
    expect((await postSync(server, { node: 'lea001', since: 0 }, { Authorization: `Bearer ${lea.token}` })).status).toBe(200);
  });

  it('keeps each person’s records apart, in a world of their own', async () => {
    const admin = await claim();
    const lea = await person(admin, 'Léa', 'lea');
    await postSync(server, { node: 'cam001', since: 0, records: [rec('note', 'n-camille', { title: 'Camille’s' }, T0 - 5000)] }, { Authorization: `Bearer ${admin.token}` });
    await postSync(server, { node: 'lea001', since: 0, records: [rec('note', 'n-lea', { title: 'Léa’s' }, T0 - 5000)] }, { Authorization: `Bearer ${lea.token}` });
    // The same seeded id in two worlds is two records.
    await postSync(server, { node: 'lea001', since: 0, records: [rec('note', 'inbox', { title: 'Non classé' }, T0 - 4000)] }, { Authorization: `Bearer ${lea.token}` });

    const camille = await postSync(server, { node: 'cam002', since: 0 }, { Authorization: `Bearer ${admin.token}` });
    const hers = await postSync(server, { node: 'lea002', since: 0 }, { Authorization: `Bearer ${lea.token}` });
    expect(camille.body.records.map((one: { id: string }) => one.id)).toEqual(['n-camille']);
    expect(hers.body.records.map((one: { id: string }) => one.id).sort()).toEqual(['inbox', 'n-lea']);
    expect(server.records.get('note', 'n-lea')).toBeUndefined();
    expect(existsSync(join(server.dir, 'users', lea.id, 'records.sqlite'))).toBe(true);
  });

  it('tells each person what their own data holds, for a first run to offer an import', async () => {
    const admin = await claim();
    const lea = await person(admin, 'Léa', 'lea');
    await postSync(server, { node: 'cam001', since: 0, records: [rec('note', 'n-camille', { title: 'Camille’s', kind: 'text', body: 'x', position: 'a0' }, T0 - 5000)] }, { Authorization: `Bearer ${admin.token}` });
    const mine = await call('GET', '/api/holdings', undefined, admin.token);
    const hers = await call('GET', '/api/holdings', undefined, lea.token);
    expect(mine.status).toBe(200);
    expect(mine.body.notes).toBeGreaterThan(0);
    // A member reads their own, never the Administration's whole server.
    expect(hers.status).toBe(200);
    expect(hers.body).toEqual({ notes: 0, pages: 0, contacts: 0, events: 0 });
    expect((await call('GET', '/api/admin', undefined, lea.token)).status).toBe(403);
  });

  it('keeps the Administration and the server’s settings to admins', async () => {
    const admin = await claim();
    const lea = await person(admin, 'Léa', 'lea');
    expect((await call('GET', '/api/admin', undefined, lea.token)).status).toBe(403);
    expect((await call('PUT', '/api/settings', { budgetUsd: 1 }, lea.token)).status).toBe(403);
    expect((await call('POST', '/api/users', { name: 'X', username: 'xx' }, lea.token)).status).toBe(403);
    expect((await call('GET', '/api/settings', undefined, lea.token)).status).toBe(200);
    // Everyone sees who else is here, to share with them: names and colours only.
    const directory = await call('GET', '/api/users', undefined, lea.token);
    expect(directory.body.map((one: { name: string }) => one.name)).toEqual(['Camille Martin', 'Léa']);
    expect(directory.body[0]).not.toHaveProperty('role');
    const listed = await call('GET', '/api/users', undefined, admin.token);
    expect(listed.body.map((one: { username: string; devices: number }) => [one.username, one.devices])).toEqual([
      ['camille', 1],
      ['lea', 1],
    ]);
  });

  it('resets a password, signing every device of that person out', async () => {
    const admin = await claim();
    const lea = await person(admin, 'Léa', 'lea');
    const reset = await call('POST', `/api/users/${lea.id}/password`, undefined, admin.token);
    expect(reset.status).toBe(200);
    expect((await call('GET', '/api/auth/me', undefined, lea.token)).status).toBe(401);
    const again = parseSignedIn((await signIn('lea', reset.body.temporaryPassword)).body)!;
    expect(again.account.mustChangePassword).toBe(true);
  });

  it('never leaves the server without an admin, and never deletes its first account', async () => {
    const admin = await claim();
    const lea = await person(admin, 'Léa', 'lea', 'admin');
    expect((await call('PUT', `/api/users/${admin.account.id}`, { role: 'member' }, lea.token)).status).toBe(200);
    expect((await call('PUT', `/api/users/${lea.id}`, { role: 'member' }, lea.token)).status).toBe(409);
    expect((await call('DELETE', `/api/users/${admin.account.id}`, undefined, lea.token)).status).toBe(409);
  });

  it('disables an account at once, and deletes one with everything it holds', async () => {
    const admin = await claim();
    const lea = await person(admin, 'Léa', 'lea');
    await postSync(server, { node: 'lea001', since: 0, records: [rec('note', 'n-lea', { title: 'Léa’s' }, T0 - 5000)] }, { Authorization: `Bearer ${lea.token}` });
    expect((await call('PUT', `/api/users/${lea.id}`, { disabled: true }, admin.token)).status).toBe(200);
    expect((await call('GET', '/api/auth/me', undefined, lea.token)).status).toBe(401);
    expect((await signIn('lea', 'lea own password')).status).toBe(401);
    expect((await call('DELETE', `/api/users/${lea.id}`, undefined, admin.token)).status).toBe(204);
    expect(existsSync(join(server.dir, 'users', lea.id))).toBe(false);
    expect((await call('GET', '/api/users', undefined, admin.token)).body).toHaveLength(1);
  });

  it('hides the faces when an admin says so', async () => {
    const admin = await claim();
    expect((await call('PUT', '/api/users/settings', { showProfiles: false }, admin.token)).status).toBe(200);
    expect(parseProfiles((await call('GET', '/api/auth/profiles', undefined, '')).body)).toEqual({ profiles: null, claim: false });
  });
});

describe('each person’s own settings', () => {
  it('keeps the days worked and the published calendar per person, the server’s to its admins', async () => {
    const admin = await claim();
    const lea = await person(admin, 'Léa', 'lea');
    // Léa's own: her days, her published calendar.
    const hers = await call('PUT', '/api/settings', { calendar: { workDays: [2, 3, 4], publish: true } }, lea.token);
    expect(hers.status).toBe(200);
    expect(hers.body.calendar.workDays).toEqual([2, 3, 4]);
    expect(hers.body.calendar.publishPath).toMatch(/^\/ical\/[A-Za-z0-9_-]+\.ics$/);
    // Camille's are untouched.
    const camille = await call('GET', '/api/settings', undefined, admin.token);
    expect(camille.body.calendar).toMatchObject({ workDays: [1, 2, 3, 4, 5], publishPath: null });
    // The server's stay an admin's: its budget, whether Agenda asks Claude.
    expect((await call('PUT', '/api/settings', { budgetUsd: 1 }, lea.token)).status).toBe(403);
    expect((await call('PUT', '/api/settings', { calendar: { ask: true } }, lea.token)).status).toBe(403);
    expect((await call('PUT', '/api/settings', { calendar: { ask: true } }, admin.token)).status).toBe(200);
    // Each published calendar answers at its own address, with its person's events.
    await postSync(server, { node: 'lea001', since: 0, records: [rec('calendarEvent', 'e-lea', { title: 'Dentiste de Léa', start: '2026-11-02T14:30', end: '2026-11-02T15:00', timeZone: 'Europe/Paris', feedId: null, recurringId: null, trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 5000)] }, { Authorization: `Bearer ${lea.token}` });
    const published = await server.app.request(hers.body.calendar.publishPath);
    expect(published.status).toBe(200);
    expect(await published.text()).toContain('Dentiste de Léa');
  });

  it('shows a member what is set up, never where the server’s backups go nor its keys', async () => {
    const admin = await claim();
    const lea = await person(admin, 'Léa', 'lea');
    server.settings.updateBackup({ endpoint: 'https://s3.example.org', region: 'eu', bucket: 'family', prefix: 'unlease/', accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'secret-secret-1234', recurrence: 'daily' });
    const seen = await call('GET', '/api/settings', undefined, lea.token);
    expect(seen.body.backup).toMatchObject({ configured: true, endpoint: '', bucket: '', accessKeyId: '', secretHint: null });
    expect(seen.body.analysis).toMatchObject({ enabled: true, keyHint: null });
    expect((await call('GET', '/api/settings', undefined, admin.token)).body.backup).toMatchObject({ bucket: 'family', secretHint: '…1234' });
  });
});

describe('backups', () => {
  it('archive every person, and a server restored from nothing signs them in as before', async () => {
    const admin = await claim();
    const lea = await person(admin, 'Léa', 'lea');
    await postSync(server, { node: 'cam001', since: 0, records: [rec('note', 'n-camille', { title: 'Camille’s' }, T0 - 5000)] }, { Authorization: `Bearer ${admin.token}` });
    await postSync(server, { node: 'lea001', since: 0, records: [rec('note', 'n-lea', { title: 'Léa’s' }, T0 - 5000)] }, { Authorization: `Bearer ${lea.token}` });
    const chunks: Buffer[] = [];
    const { Writable } = await import('node:stream');
    await server.backups.full(new Writable({ write: (chunk, _encoding, done) => (chunks.push(chunk as Buffer), done()) }));
    const { gunzipSync } = await import('node:zlib');
    const tar = gunzipSync(Buffer.concat(chunks)).toString('utf8');
    expect(tar).toContain('"people"');
    expect(tar).toContain('Personnes/lea/');

    // What they share comes back too, and the first account keeps the id its devices know it by.
    const shared = await call('POST', '/api/shares', { rootType: 'note', rootId: '01a00000-0000-7000-8000-0000000000c1', members: [{ userId: lea.id, role: 'viewer' }] }, admin.token);
    expect(shared.status).toBe(404);
    await postSync(server, { node: 'cam001', since: 0, records: [rec('note', '01a00000-0000-7000-8000-0000000000c1', { kind: 'text', title: 'Partagée', position: 'a1', trashedAt: null, deletedAt: null, createdAt: T0 }, T0 - 4000)] }, { Authorization: `Bearer ${admin.token}` });
    expect((await call('POST', '/api/shares', { rootType: 'note', rootId: '01a00000-0000-7000-8000-0000000000c1', members: [{ userId: lea.id, role: 'viewer' }] }, admin.token)).status).toBe(200);
    chunks.length = 0;
    await server.backups.full(new Writable({ write: (chunk, _encoding, done) => (chunks.push(chunk as Buffer), done()) }));
    const fresh = createTestServer();
    try {
      const { writeFileSync } = await import('node:fs');
      const path = join(fresh.dir, 'tmp', 'archive.tar.gz');
      writeFileSync(path, Buffer.concat(chunks));
      await fresh.restore.start({ kind: 'file', path, name: 'archive.tar.gz' }, 'merge');
      const answer = await fresh.app.request('/api/auth/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: 'lea', password: 'lea own password', device }) });
      expect(answer.status).toBe(200);
      const token = ((await answer.json()) as SignedIn).token;
      const pulled = await postSync(fresh, { node: 'lea009', since: 0 }, { Authorization: `Bearer ${token}` });
      expect(pulled.body.records.map((one: { id: string }) => one.id)).toEqual(['n-lea']);
      const camilleAgain = await fresh.app.request('/api/auth/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: 'camille', password: 'correct horse', device }) });
      expect(camilleAgain.status).toBe(200);
      expect(((await camilleAgain.json()) as SignedIn).account.id).toBe(admin.account.id);
      const hers = await postSync(fresh, { node: 'lea010', since: 0, shared: {} }, { Authorization: `Bearer ${token}` });
      expect(hers.body.shares).toEqual([expect.objectContaining({ role: 'viewer', root: { type: 'note', id: '01a00000-0000-7000-8000-0000000000c1' } })]);
      expect(hers.body.records.map((one: { id: string }) => one.id)).toContain('01a00000-0000-7000-8000-0000000000c1');
    } finally {
      fresh.close();
    }
  });
});

describe('passwords', () => {
  it('hash with Argon2id or scrypt, verify, and know a hash made with other costs', async () => {
    const hash = await hashPassword('Mot de passe é');
    expect(hash).toMatch(/^\$(argon2id|scrypt)\$/);
    expect(await verifyPassword('Mot de passe é', hash)).toBe(true);
    expect(await verifyPassword('Mot de passe e', hash)).toBe(false);
    expect(needsRehash(hash)).toBe(false);
    expect(needsRehash('$scrypt$ln=14,r=8,p=1$abc$def')).toBe(true);
  });
});
