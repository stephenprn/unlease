/**
 * The people of the server, from this browser (`core/sync/accounts.ts` lists the routes): the faces
 * and signing in, the first account, one's own account and devices, and the Administration's people.
 *
 * A session's token is what the browser keeps as its server's token, so everything else (the sync,
 * files, the apps' routes) goes on unchanged; every web app of this browser shares it. What this
 * browser holds belongs to one person: each app's database names them (`ownerOf`), and a database
 * found holding another person's records is emptied before it is read (`boot.ts`), so one person's
 * data never syncs into another's.
 */
import { t } from '@unlease/core/i18n';
import {
  parseAccount,
  parseDirectory,
  parseProfiles,
  parseSessions,
  parseSignedIn,
  parseUsers,
  parseUserSummary,
  type AccountView,
  type ClaimRequest,
  type CreatedUser,
  type DeviceInfo,
  type NewUser,
  type Person,
  type ProfilesAnswer,
  type SessionView,
  type SignedIn,
  type UserPatch,
  type UserSummary,
} from '@unlease/core/sync/accounts';
import { authHeader } from '@unlease/core/sync/protocol';

import { forgetSession, normalizeServer, setAccount, setServer, useSettingsStore, type ServerConfig } from './store/settings';
import { check, request, SyncError } from './sync/transport';

/** How this browser names itself in « Vos appareils »: its browser and system, read from the user agent. */
export function deviceInfo(): DeviceInfo {
  const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const browser = /Firefox\//.test(agent) ? 'Firefox' : /Edg\//.test(agent) ? 'Edge' : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : t('Browser');
  const system = /Android/.test(agent) ? 'Android' : /iPhone|iPad/.test(agent) ? 'iOS' : /Mac OS X/.test(agent) ? 'macOS' : /Windows/.test(agent) ? 'Windows' : /Linux/.test(agent) ? 'Linux' : '';
  return { name: system ? `${browser} · ${system}` : browser, app: 'web' };
}

/** Throws the server's own words (an English key, translated) when it refuses. */
async function refused(response: Response): Promise<void> {
  if (response.ok || response.status === 401 || response.status === 429) return;
  const body = (await response.json().catch(() => ({}))) as { error?: unknown };
  if (typeof body.error === 'string') throw new SyncError('http', t(body.error), response.status);
}

/** Like `check`, with the server's own words for a refused password or a brake. */
async function answered(response: Response): Promise<void> {
  if (response.status === 401 || response.status === 429) {
    const body = (await response.clone().json().catch(() => ({}))) as { error?: unknown };
    const retry = Number(response.headers.get('Retry-After') ?? '');
    if (typeof body.error === 'string' && body.error !== 'unauthorized') throw new SyncError(response.status === 401 ? 'unauthorized' : 'http', t(body.error), response.status, Number.isFinite(retry) && retry > 0 ? retry * 1000 : null);
  }
  await refused(response);
  check(response);
}

async function send(config: ServerConfig, method: string, path: string, body?: unknown, withToken = true): Promise<Response> {
  const response = await request(
    `${config.url}${path}`,
    {
      method,
      headers: { ...(withToken && config.token ? authHeader(config.token) : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    },
    undefined,
    30_000,
  );
  await answered(response);
  return response;
}

async function json<T>(response: Response, parse: (value: unknown) => T | null): Promise<T> {
  const parsed = parse(await response.json().catch(() => null));
  if (parsed === null) throw new SyncError('protocol', t('Unreadable server response'));
  return parsed;
}

/** The server key this browser held for a server before signing in there (a browser from before accounts): offered to make that server's first account, never stored, never offered to another server. */
let held: { readonly url: string; readonly key: string } | null = null;
export const rememberServerKey = (url: string, key: string): void => void (held = { url, key });
export const heldServerKey = (url: string): string => (held?.url === url ? held.key : '');

// ---- before signing in ----

/** The faces of the sign-in screen, and whether the server's first account is still to be made. */
export async function fetchProfiles(url: string): Promise<ProfilesAnswer> {
  return json(await send({ url, token: '' }, 'GET', '/api/auth/profiles', undefined, false), parseProfiles);
}

/** Signs in on this browser: every web app of it is signed in, its token kept as the server's. */
export async function signIn(url: string, user: string, password: string): Promise<SignedIn> {
  const signed = await json(await send({ url, token: '' }, 'POST', '/api/auth/sessions', { user, password, device: deviceInfo() }, false), parseSignedIn);
  keepSession(url, signed);
  return signed;
}

/** The server's first account, made with the server key. */
export async function claimServer(url: string, request: Omit<ClaimRequest, 'device'>): Promise<SignedIn> {
  const signed = await json(await send({ url, token: '' }, 'POST', '/api/auth/claim', { ...request, device: deviceInfo() }, false), parseSignedIn);
  keepSession(url, signed);
  return signed;
}

function keepSession(url: string, signed: SignedIn): void {
  setServer(normalizeServer({ url, token: signed.token, account: signed.account }));
}

// ---- one's own account ----

/** Who this browser's token signs in (a browser holding the server key learns it is the first account). */
export async function fetchMe(config: ServerConfig): Promise<AccountView> {
  const account = await json(await send(config, 'GET', '/api/auth/me'), parseAccount);
  // Someone else signed in while it was asked: their account is not this answer's.
  const now = useSettingsStore.getState().server;
  if (now?.url === config.url && now.token === config.token) setAccount(account);
  return account;
}

/** What the server says of the person now, kept; null when it cannot say (offline). */
export async function refreshAccount(): Promise<AccountView | null> {
  const server = useSettingsStore.getState().server;
  if (!server?.token) return null;
  try {
    return await fetchMe(server);
  } catch {
    return null;
  }
}

export async function updateMe(config: ServerConfig, patch: { readonly name?: string; readonly color?: string }): Promise<AccountView> {
  const account = await json(await send(config, 'PUT', '/api/auth/me', patch), parseAccount);
  setAccount(account);
  return account;
}

/** A new password: every other device of this person signs out. */
export async function changePassword(config: ServerConfig, next: string, current?: string): Promise<void> {
  await send(config, 'PUT', '/api/auth/password', { next, ...(current !== undefined ? { current } : {}) });
  const account = useSettingsStore.getState().server?.account;
  if (account?.mustChangePassword) setAccount({ ...account, mustChangePassword: false });
}

/** Whether `password` is this person's (the lock's reset asks it instead of the forgotten one). */
export async function checkPassword(config: ServerConfig, password: string): Promise<boolean> {
  try {
    await send(config, 'POST', '/api/auth/password/check', { password });
    return true;
  } catch (failure) {
    if (failure instanceof SyncError && failure.status === 401) return false;
    throw failure;
  }
}

export async function fetchSessions(config: ServerConfig): Promise<SessionView[]> {
  return json(await send(config, 'GET', '/api/auth/sessions'), value => (Array.isArray(value) ? parseSessions(value) : null));
}

export async function endSession(config: ServerConfig, id: string): Promise<void> {
  await send(config, 'DELETE', `/api/auth/sessions/${encodeURIComponent(id)}`);
}

/**
 * Signs this browser out: its session ends on the server (when it answers), the token goes, and
 * every web app's records of this person are dropped from the browser as each opens (`boot.ts`).
 */
export async function signOut(): Promise<void> {
  const server = useSettingsStore.getState().server;
  if (server?.token && server.account && !server.account.serverKey) {
    await send(server, 'DELETE', '/api/auth/sessions/current').catch(() => undefined);
  }
  forgetSession(false);
}

// ---- the people (an admin's) ----

export async function fetchDirectory(config: ServerConfig): Promise<Person[]> {
  return json(await send(config, 'GET', '/api/users?directory'), value => (Array.isArray(value) ? parseDirectory(value) : null));
}

export async function fetchUsers(config: ServerConfig): Promise<UserSummary[]> {
  return json(await send(config, 'GET', '/api/users'), value => (Array.isArray(value) ? parseUsers(value) : null));
}

export async function createUser(config: ServerConfig, user: NewUser): Promise<CreatedUser> {
  return json(await send(config, 'POST', '/api/users', user), value => {
    const raw = value as { user?: unknown; temporaryPassword?: unknown } | null;
    const summary = parseUserSummary(raw?.user);
    return summary ? { user: summary, temporaryPassword: typeof raw?.temporaryPassword === 'string' ? raw.temporaryPassword : null } : null;
  });
}

export async function updateUser(config: ServerConfig, id: string, patch: UserPatch): Promise<UserSummary> {
  return json(await send(config, 'PUT', `/api/users/${encodeURIComponent(id)}`, patch), parseUserSummary);
}

export async function resetUserPassword(config: ServerConfig, id: string): Promise<string> {
  return json(await send(config, 'POST', `/api/users/${encodeURIComponent(id)}/password`), value => {
    const raw = value as { temporaryPassword?: unknown } | null;
    return typeof raw?.temporaryPassword === 'string' ? raw.temporaryPassword : null;
  });
}

export async function deleteUser(config: ServerConfig, id: string): Promise<void> {
  await send(config, 'DELETE', `/api/users/${encodeURIComponent(id)}`);
}

export async function fetchUsersSettings(config: ServerConfig): Promise<{ readonly showProfiles: boolean }> {
  return json(await send(config, 'GET', '/api/users/settings'), value => (typeof (value as { showProfiles?: unknown } | null)?.showProfiles === 'boolean' ? (value as { showProfiles: boolean }) : null));
}

export async function saveUsersSettings(config: ServerConfig, showProfiles: boolean): Promise<{ readonly showProfiles: boolean }> {
  return json(await send(config, 'PUT', '/api/users/settings', { showProfiles }), value => (typeof (value as { showProfiles?: unknown } | null)?.showProfiles === 'boolean' ? (value as { showProfiles: boolean }) : null));
}

// ---- whose records this browser holds ----

/**
 * Whom an app's database belongs to, as `boot` decides: the person signed in. A database of another
 * person's is emptied first. One without an owner is theirs when it never synced (a browser that
 * kept everything to itself); one that synced before accounts (`synced`) holds the first account's
 * data, and goes to no one else: anyone else signing in finds it emptied. Without a server, nothing
 * changes hands.
 */
export function ownerDecision(stored: string | null, server: ServerConfig | null, synced = false): { readonly empty: boolean; readonly owner: string | null } {
  if (!server) return { empty: false, owner: stored };
  const person = server.account?.id ?? null;
  // Signed out on purpose: what is here was theirs, and goes.
  if (!server.token && person === null) return { empty: stored !== null, owner: null };
  // A browser holding the server key, before the server said whose it is: left as it is.
  if (person === null) return { empty: false, owner: stored };
  if (stored === null) return { empty: synced && server.account?.founding !== true, owner: person };
  // Signed in, or a session that ended (a password changed elsewhere): theirs, kept for when they sign in again.
  return { empty: stored !== person, owner: person };
}
