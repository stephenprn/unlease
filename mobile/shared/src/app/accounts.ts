/**
 * The people of the server, from this phone app (`core/sync/accounts.ts` lists the routes; the web's
 * `app/accounts.ts`): the faces and signing in, the first account, one's own account and devices,
 * and the Administration's people.
 *
 * A session's token is what this app keeps as its server's token, so everything else (the sync,
 * files, the apps' routes) goes on unchanged. Each phone app has a session of its own: a second app
 * taking the first one's connection asks one for itself (`siblingSession`), never reuses its token.
 * What this app holds belongs to one person (`ownerDecision`, `app/owner`).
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
import { deviceModel } from '@shared/platform/device';

import { ownApp } from './store/library';
import { forgetSession, setAccount, setServer, useSettingsStore, type ServerConfig } from './store/settingsStore';
import { check, reachServer, request, SyncError } from './sync/transport';

/** How this app names itself in « Vos appareils »: the phone's model, and the app (the server names it). */
export function deviceInfo(): DeviceInfo {
  return { name: deviceModel(), app: ownApp() };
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
    const retry = Number(response.headers?.get?.('Retry-After') ?? '');
    if (typeof body.error === 'string' && body.error !== 'unauthorized') {
      throw new SyncError(response.status === 401 ? 'unauthorized' : 'http', t(body.error), response.status, Number.isFinite(retry) && retry > 0 ? retry * 1000 : null);
    }
  }
  await refused(response);
  check(response);
}

async function send(config: Pick<ServerConfig, 'url' | 'token'>, method: string, path: string, body?: unknown, withToken = true): Promise<Response> {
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

/**
 * The server key this app held before signing in (a phone from before accounts), and the server it
 * is of: offered to make that server's first account, never stored, never shown to another server.
 */
let heldKey: { readonly url: string; readonly key: string } | null = null;
export const rememberServerKey = (url: string, key: string): void => void (heldKey = { url, key });
export const heldServerKey = (url: string): string => (heldKey?.url === url ? heldKey.key : '');

// ---- before signing in ----

/** The faces of the sign-in screen, and whether the server's first account is still to be made. */
export async function fetchProfiles(url: string): Promise<ProfilesAnswer> {
  return json(await send({ url, token: '' }, 'GET', '/api/auth/profiles', undefined, false), parseProfiles);
}

/** Signs this app in: its token kept as its server's, its person with it. */
export async function signIn(url: string, user: string, password: string): Promise<SignedIn> {
  const signed = await json(await send({ url, token: '' }, 'POST', '/api/auth/sessions', { user, password, device: deviceInfo() }, false), parseSignedIn);
  keepSession(url, signed);
  return signed;
}

/** The server's first account, made with the server key. */
export async function claimServer(url: string, claim: Omit<ClaimRequest, 'device'>): Promise<SignedIn> {
  const signed = await json(await send({ url, token: '' }, 'POST', '/api/auth/claim', { ...claim, device: deviceInfo() }, false), parseSignedIn);
  keepSession(url, signed);
  return signed;
}

function keepSession(url: string, signed: SignedIn): void {
  setServer({ url, token: signed.token, account: signed.account });
}

/**
 * A session of this app's own, from a sibling app's connection on this phone (`POST /api/auth/sibling`
 * with its token): the same person, signed in without typing anything.
 *
 * The sibling's token itself is taken (the answer's `account` absent) only from a server that says
 * it has no accounts (one from before them: every app holds its one token, as before). On a server
 * with accounts, this app has a session of its own or none: whatever goes wrong (the network, a
 * refusal, an answer that cannot be read) is thrown, for the person to sign in themselves. Two apps
 * never share one session's token: signing one out would end the other's, and this app would sync
 * under a token before the server said whose records it opens.
 */
export async function siblingSession(sibling: Pick<ServerConfig, 'url' | 'token'>): Promise<ServerConfig> {
  // What the server says of itself, without a token: an address that does not answer throws here, and nothing is taken.
  const health = await reachServer(sibling.url);
  if (!health.accounts) return { url: sibling.url, token: sibling.token };
  const signed = await json(await send(sibling, 'POST', '/api/auth/sibling', { device: deviceInfo() }), parseSignedIn);
  return { url: sibling.url, token: signed.token, account: signed.account };
}

// ---- one's own account ----

/** Who this app's token signs in (a phone holding the server key learns it is the first account). */
export async function fetchMe(config: ServerConfig): Promise<AccountView> {
  const account = await json(await send(config, 'GET', '/api/auth/me'), parseAccount);
  // Someone else signed in while it was asked (or this one out): their account is not this answer's.
  const now = useSettingsStore.getState().server;
  if (now?.url === config.url && now.token === config.token) setAccount(account);
  return account;
}

/** What the server says of the person now, kept; null when it cannot say (offline, an older server). */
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

/** A new password: every other device of this person signs out (this phone's other apps too). */
export async function changePassword(config: ServerConfig, next: string, current?: string): Promise<void> {
  await send(config, 'PUT', '/api/auth/password', { next, ...(current !== undefined ? { current } : {}) });
  const account = useSettingsStore.getState().server?.account;
  if (account?.mustChangePassword) setAccount({ ...account, mustChangePassword: false });
}

/** Whether `password` is this person's (the lock's reset and « Effacer des données » ask it). */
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
 * Signs this app out: its session ends on the server (when it answers), the token goes, and the
 * person's records leave this phone's database at once (`app/owner`). This phone's other apps keep
 * their own sessions.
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

const parseUsersSettings = (value: unknown): { readonly showProfiles: boolean } | null =>
  typeof (value as { showProfiles?: unknown } | null)?.showProfiles === 'boolean' ? { showProfiles: (value as { showProfiles: boolean }).showProfiles } : null;

export async function fetchUsersSettings(config: ServerConfig): Promise<{ readonly showProfiles: boolean }> {
  return json(await send(config, 'GET', '/api/users/settings'), parseUsersSettings);
}

export async function saveUsersSettings(config: ServerConfig, showProfiles: boolean): Promise<{ readonly showProfiles: boolean }> {
  return json(await send(config, 'PUT', '/api/users/settings', { showProfiles }), parseUsersSettings);
}

// ---- whose records this phone holds ----

/**
 * Whom this app's database belongs to (the web's `ownerDecision`): the person signed in. A database
 * of another person's is emptied first. One without an owner is theirs when it never synced (a phone
 * that kept everything to itself); one that synced before accounts (`synced`) holds the first
 * account's data, and goes to no one else: anyone else signing in finds it emptied. Without a
 * server, nothing changes hands.
 */
export function ownerDecision(stored: string | null, server: ServerConfig | null, synced = false): { readonly empty: boolean; readonly owner: string | null } {
  if (!server) return { empty: false, owner: stored };
  const person = server.account?.id ?? null;
  // Signed out on purpose: what is here was theirs, and goes.
  if (!server.token && person === null) return { empty: stored !== null, owner: null };
  // A phone holding the server key, before the server said whose it is: left as it is.
  if (person === null) return { empty: false, owner: stored };
  if (stored === null) return { empty: synced && server.account?.founding !== true, owner: person };
  // Signed in, or a session that ended (a password changed elsewhere): theirs, kept for when they sign in again.
  return { empty: stored !== person, owner: person };
}
