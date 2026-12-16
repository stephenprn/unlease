import { afterEach, describe, expect, it } from 'vitest';
import { SESSION_TYPE } from '@unlease/sport/models/session';
import { stravaSessionId } from '@unlease/sport/services/strava';
import { sessionFields, sessionFromRecord } from '@unlease/sport/sync/entities';
import { AUTH, createTestServer, rec, T0, type TestServer } from './helpers';

const CLIENT_ID = '123456';
const SECRET = 'a1b2c3d4e5f6a7b8c9d0a1b2c3d4e5f6a7b8c9d0';
const SERVER = 'https://unlease.example.org';
const BACK = `${SERVER}/sport/settings`;

interface Asked {
  readonly url: string;
  readonly method: string;
  readonly auth: string | null;
  readonly body: URLSearchParams | null;
}

/** Strava's token endpoint and activities, as its docs describe them: what the server sends is kept in `asked`. */
function fakeStrava(options: { activities?: unknown[]; refuseRefresh?: boolean } = {}) {
  const asked: Asked[] = [];
  let refreshes = 0;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    const body = typeof init?.body === 'string' ? new URLSearchParams(init.body) : null;
    asked.push({ url: url.toString(), method: init?.method ?? 'GET', auth: headers.get('authorization'), body });
    if (url.pathname === '/oauth/token') {
      if (body?.get('client_id') !== CLIENT_ID) return json({ message: 'Bad Request', errors: [{ resource: 'Application', field: 'client_id', code: 'invalid' }] }, 400);
      if (body.get('client_secret') !== SECRET) return json({ message: 'Bad Request', errors: [{ resource: 'Application', field: 'client_secret', code: 'invalid' }] }, 400);
      if (body.get('grant_type') === 'authorization_code') {
        if (body.get('code') !== 'good-code') return json({ message: 'Bad Request', errors: [{ resource: 'RequestToken', field: 'code', code: 'invalid' }] }, 400);
        return json({ token_type: 'Bearer', access_token: 'access-1', refresh_token: 'refresh-1', expires_at: Math.floor(T0 / 1000) + 21_600, expires_in: 21_600, scope: 'read,activity:read_all', athlete: { id: 42, firstname: 'Alex', lastname: 'Martin' } });
      }
      if (options.refuseRefresh) return json({ message: 'Bad Request', errors: [{ resource: 'RefreshToken', field: 'refresh_token', code: 'invalid' }] }, 400);
      refreshes++;
      return json({ token_type: 'Bearer', access_token: `access-${refreshes + 1}`, refresh_token: `refresh-${refreshes + 1}`, expires_at: Math.floor(T0 / 1000) + 100_000, expires_in: 21_600 });
    }
    if (url.pathname === '/api/v3/athlete/activities') {
      const page = Number(url.searchParams.get('page'));
      return json(page === 1 ? (options.activities ?? []) : []);
    }
    if (url.pathname === '/oauth/revoke') return new Response(null, { status: 200 });
    return json({ message: 'Not Found' }, 404);
  }) as typeof globalThis.fetch;
  return { fetch, asked };
}

const run = (id: number, start: string, extra: Record<string, unknown> = {}) => ({ id, id_str: String(id), name: 'Morning Run', sport_type: 'Run', type: 'Run', start_date: start, elapsed_time: 1800, moving_time: 1750, distance: 5012.4, total_elevation_gain: 31, ...extra });

let server: TestServer;
afterEach(() => server.close());

const put = (body: unknown) => server.app.request('/api/settings', { method: 'PUT', headers: { ...AUTH, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const post = (path: string, body: unknown = {}) => server.app.request(path, { method: 'POST', headers: { ...AUTH, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const settings = async () => ((await (await server.app.request('/api/settings', { headers: AUTH })).json()) as { strava: Record<string, unknown> }).strava;

/** Sets the application, links the account through the callback, and waits for the first reading. */
async function link(): Promise<string> {
  expect((await put({ strava: { clientId: CLIENT_ID, clientSecret: SECRET } })).status).toBe(200);
  const answer = await post('/api/sport/strava/connect', { server: SERVER, back: BACK });
  expect(answer.status).toBe(200);
  const { url } = (await answer.json()) as { url: string };
  const authorize = new URL(url);
  expect(authorize.origin + authorize.pathname).toBe('https://www.strava.com/oauth/authorize');
  expect(authorize.searchParams.get('redirect_uri')).toBe(`${SERVER}/strava/callback`);
  expect(authorize.searchParams.get('scope')).toBe('read,activity:read_all');
  const state = authorize.searchParams.get('state')!;
  const back = await server.app.request(`/strava/callback?state=${state}&code=good-code&scope=read,activity:read_all`);
  expect(back.status).toBe(302);
  await server.sport.strava.importNow();
  return back.headers.get('location')!;
}

describe('Strava in Sport', () => {
  it('keeps an application Strava knows, and refuses one it does not', async () => {
    const strava = fakeStrava();
    server = createTestServer({ stravaFetch: strava.fetch });
    expect(await settings()).toEqual({ clientId: '', secretHint: null, athlete: null, connectedAt: null, importedAt: null, refusedAt: null });
    const refused = await put({ strava: { clientId: CLIENT_ID, clientSecret: 'f'.repeat(40) } });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: 'Strava refused this Client ID or Client Secret' });
    expect((await put({ strava: { clientId: 'abc', clientSecret: SECRET } })).status).toBe(400);
    expect((await put({ strava: { clientId: CLIENT_ID, clientSecret: SECRET } })).status).toBe(200);
    expect(await settings()).toMatchObject({ clientId: CLIENT_ID, secretHint: '…c9d0', athlete: null });
    expect(JSON.stringify(await settings())).not.toContain(SECRET);
  });

  it('links an account, imports its activities once each, and sends the browser back', async () => {
    const strava = fakeStrava({ activities: [run(9001, '2026-10-17T07:00:00Z'), run(9002, '2026-10-17T18:00:00Z', { name: 'Vélotaf', sport_type: 'Ride', distance: 12_000, total_elevation_gain: 0 }), run(9003, '2026-10-16T06:00:00Z', { sport_type: 'Kitesurf' })] });
    server = createTestServer({ stravaFetch: strava.fetch });
    expect(await link()).toBe(`${BACK}?strava=connected`);
    expect(await settings()).toMatchObject({ athlete: 'Alex Martin', connectedAt: T0, importedAt: T0, refusedAt: null });
    const first = sessionFromRecord(server.records.get(SESSION_TYPE, stravaSessionId('9001'))!);
    expect(first).toMatchObject({ title: 'Morning Run', activity: 'running', startedAt: Date.parse('2026-10-17T07:00:00Z'), endedAt: Date.parse('2026-10-17T07:30:00Z'), metrics: { distance: 5012, elevation: 31 }, strava: '9001' });
    expect(sessionFromRecord(server.records.get(SESSION_TYPE, stravaSessionId('9002'))!)).toMatchObject({ title: 'Vélotaf', activity: 'cycling', metrics: { distance: 12_000 } });
    expect(sessionFromRecord(server.records.get(SESSION_TYPE, stravaSessionId('9003'))!).activity).toBe('other');
    // A session binned stays binned, and nothing is written twice.
    server.sync.push([rec(SESSION_TYPE as never, stravaSessionId('9001'), { trashedAt: T0 }, T0 + 1)]);
    expect(await server.sport.strava.importNow()).toBe(0);
    expect(server.records.get(SESSION_TYPE, stravaSessionId('9001'))!.fields.trashedAt).toBe(T0);
    // The next reading starts a few days before the newest activity seen.
    const reads = strava.asked.filter(each => each.url.includes('/athlete/activities'));
    expect(new URL(reads.at(-1)!.url).searchParams.get('after')).toBe(String(Date.parse('2026-10-17T18:00:00Z') / 1000 - 3 * 86_400));
    expect(reads.at(-1)!.auth).toBe('Bearer access-1');
  });

  it('leaves out an activity the person already logged in Sport', async () => {
    const strava = fakeStrava({ activities: [run(9001, '2026-10-17T07:00:00Z')] });
    server = createTestServer({ stravaFetch: strava.fetch });
    const start = Date.parse('2026-10-17T07:02:00Z');
    server.sync.push([rec(SESSION_TYPE as never, 'own', sessionFields({ title: '', activity: 'running', routineId: null, startedAt: start, endedAt: start + 28 * 60_000, exercises: [], metrics: {}, effort: null, note: '', strava: null, createdAt: start, trashedAt: null, deletedAt: null }), T0)]);
    await link();
    expect(server.records.get(SESSION_TYPE, stravaSessionId('9001'))).toBeUndefined();
  });

  it('renews the access token, and says so when Strava withdrew the link', async () => {
    const strava = fakeStrava({ activities: [run(9001, '2026-10-17T07:00:00Z')] });
    server = createTestServer({ stravaFetch: strava.fetch });
    await link();
    server.time.value = T0 + 7 * 3_600_000;
    await server.sport.strava.importNow();
    expect(strava.asked.filter(each => each.body?.get('grant_type') === 'refresh_token').map(each => each.body!.get('refresh_token'))).toEqual(['refresh-1']);
    expect(strava.asked.at(-1)!.auth).toBe('Bearer access-2');

    const withdrawn = fakeStrava({ refuseRefresh: true });
    server.close();
    server = createTestServer({ stravaFetch: withdrawn.fetch });
    await put({ strava: { clientId: CLIENT_ID, clientSecret: SECRET } });
    server.settings.setStravaLink({ clientId: CLIENT_ID, athleteId: '42', athlete: 'Alex', accessToken: 'old', refreshToken: 'old', expiresAt: T0 - 1, connectedAt: T0 - 1 });
    const answer = await post('/api/sport/strava/import');
    expect(answer.status).toBe(409);
    expect(await answer.json()).toEqual({ error: 'Strava refused the link: connect again' });
    expect((await settings()).refusedAt).toBe(T0);
  });

  it('refuses a stranger’s callback and an address to go back to that is no page, and unlinks', async () => {
    const strava = fakeStrava();
    server = createTestServer({ stravaFetch: strava.fetch });
    expect((await post('/api/sport/strava/connect', { server: SERVER, back: BACK })).status).toBe(409);
    await put({ strava: { clientId: CLIENT_ID, clientSecret: SECRET } });
    expect((await post('/api/sport/strava/connect', { server: SERVER, back: 'javascript:alert(1)' })).status).toBe(400);
    expect((await post('/api/sport/strava/connect', { server: SERVER, back: 'unlease-sport://settings/own/sport-strava' })).status).toBe(200);
    expect((await server.app.request('/strava/callback?state=nope&code=good-code&scope=activity:read_all')).status).toBe(404);
    await link();
    const out = await server.app.request('/api/sport/strava', { method: 'DELETE', headers: AUTH });
    expect(out.status).toBe(200);
    expect(strava.asked.at(-1)!.url).toBe('https://www.strava.com/oauth/revoke');
    expect(await settings()).toMatchObject({ clientId: CLIENT_ID, athlete: null, importedAt: null });
    expect(server.records.get(SESSION_TYPE, stravaSessionId('9001'))).toBeUndefined();
  });

  it('sends the browser back refused when the person declines', async () => {
    server = createTestServer({ stravaFetch: fakeStrava().fetch });
    await put({ strava: { clientId: CLIENT_ID, clientSecret: SECRET } });
    const { url } = (await (await post('/api/sport/strava/connect', { server: SERVER, back: BACK })).json()) as { url: string };
    const state = new URL(url).searchParams.get('state')!;
    const back = await server.app.request(`/strava/callback?state=${state}&error=access_denied`);
    expect(back.headers.get('location')).toBe(`${BACK}?strava=refused`);
    expect((await settings()).athlete).toBeNull();
  });
});
