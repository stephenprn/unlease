/**
 * Signing in and out, one's own account and devices, and the Administration's people
 * (`core/sync/accounts.ts` lists the routes). A wrong password is answered the same whether the
 * account exists or not, after the same work (`burnCheck`); each account's wrong guesses are braked
 * (`LoginBrake`), and each address's too, by the guard that brakes wrong tokens.
 */
import type { Context, Hono } from 'hono';
import {
  isRole,
  nameProblem,
  passwordProblem,
  PASSWORD_MAX,
  PERSON_COLOR_PATTERN,
  usernameProblem,
  type DeviceInfo,
  type ProfilesAnswer,
  type SignedIn,
} from '@unlease/core/sync/accounts';
import type { Env } from '../apps/types';
import type { AuthGuard } from '../http/auth';
import { log } from '../log';
import type { Worlds } from '../worlds/worlds';
import { burnCheck, hashPassword, needsRehash, temporaryPassword, verifyPassword } from './passwords';
import { AccountError, accountOf, personOf, profileOf, sessionView, type AccountStore, type UserRow } from './store';

const noStore = { 'Cache-Control': 'no-store' };

/** Who a request comes from, once the bearer token is read (`who` in the context). */
export interface Who {
  readonly user: UserRow;
  /** Null for the server key (a device from before accounts, acting as the founding account). */
  readonly sessionId: string | null;
  /** The session was opened with a temporary password. */
  readonly temporary: boolean;
}

/**
 * Each account's wrong passwords: five in a quarter of an hour, then each further one doubles the
 * wait (30 s, 1 min, 2 min… up to 15), the right password included, so guessing one person's
 * password stays slow whatever addresses it comes from. In memory: a restart forgets it, which costs
 * a guesser a restart of the server.
 */
export class LoginBrake {
  private readonly failures = new Map<string, number[]>();
  private static readonly FREE = 5;
  private static readonly WINDOW_MS = 15 * 60_000;
  private static readonly MAX_WAIT_MS = 15 * 60_000;

  constructor(private readonly now: () => number = Date.now) {}

  private recent(key: string): number[] {
    const cutoff = this.now() - LoginBrake.WINDOW_MS;
    const kept = (this.failures.get(key) ?? []).filter(at => at > cutoff);
    if (kept.length === 0) this.failures.delete(key);
    else this.failures.set(key, kept);
    return kept;
  }

  /** Seconds before this account may be tried again; 0 when it may. */
  wait(key: string): number {
    const times = this.recent(key);
    if (times.length < LoginBrake.FREE) return 0;
    const span = Math.min(LoginBrake.MAX_WAIT_MS, 30_000 * 2 ** (times.length - LoginBrake.FREE));
    const until = times[times.length - 1]! + span;
    return Math.max(0, Math.ceil((until - this.now()) / 1000));
  }

  fail(key: string): void {
    const times = this.recent(key);
    times.push(this.now());
    this.failures.set(key, times.slice(-20));
    if (this.failures.size > 10_000) this.failures.delete(this.failures.keys().next().value!);
  }

  clear(key: string): void {
    this.failures.delete(key);
  }
}

export interface AccountRoutesOptions {
  readonly accounts: AccountStore;
  readonly worlds: Worlds;
  /** UNLEASE_TOKEN: the server key, which claims the first account. */
  readonly serverKey: string;
  readonly guard: AuthGuard;
  readonly brake: LoginBrake;
  readonly clientIp: (c: Context<Env>) => string;
  readonly now: () => number;
  /** What a deleted person shared ends, and they leave what was shared with them. */
  readonly sharing?: { removePerson(userId: string): void };
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The most a request about accounts may weigh: names and passwords, never more. */
const BODY_LIMIT = 16 * 1024;

async function bodyOf(c: Context<Env>): Promise<Record<string, unknown> | null> {
  try {
    // Read as text first: a body past the limit is never parsed, a password never hashed.
    if (Number(c.req.header('content-length') ?? 0) > BODY_LIMIT) return null;
    const text = await c.req.text();
    if (text.length > BODY_LIMIT) return null;
    const body: unknown = JSON.parse(text);
    return isObject(body) ? body : null;
  } catch {
    return null;
  }
}

/** How a device names itself; the browser's own words when it says nothing. */
function deviceOf(c: Context<Env>, value: unknown): DeviceInfo {
  const raw = isObject(value) ? value : {};
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : browserName(c.req.header('user-agent') ?? '');
  const app = typeof raw.app === 'string' && /^[a-z]{2,16}$/.test(raw.app) ? raw.app : 'web';
  return { name, app };
}

function browserName(agent: string): string {
  const browser = /Firefox\//.test(agent) ? 'Firefox' : /Edg\//.test(agent) ? 'Edge' : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : 'Browser';
  const system = /Android/.test(agent) ? 'Android' : /iPhone|iPad/.test(agent) ? 'iOS' : /Mac OS X/.test(agent) ? 'macOS' : /Windows/.test(agent) ? 'Windows' : /Linux/.test(agent) ? 'Linux' : '';
  return system ? `${browser} · ${system}` : browser;
}

const fail = (c: Context<Env>, error: unknown) => {
  if (error instanceof AccountError) return c.json({ error: error.message }, error.status);
  throw error;
};

/** The routes reached without a token: the faces, signing in, claiming the first account. */
export function publicAccountRoutes(app: Hono<Env>, options: AccountRoutesOptions): void {
  const { accounts, guard, brake, clientIp } = options;

  app.get('/api/auth/profiles', c => {
    const claim = accounts.claimable();
    const shown = !claim && accounts.showProfiles();
    const answer: ProfilesAnswer = { profiles: shown ? accounts.all().filter(user => !user.disabled && user.password !== null).map(profileOf) : null, claim };
    return c.json(answer, 200, noStore);
  });

  app.post('/api/auth/sessions', async c => {
    const ip = clientIp(c);
    if (guard.isLimited(ip)) {
      guard.recordLimited();
      return c.json({ error: 'Too many attempts: try again in a moment' }, 429, { 'Retry-After': String(guard.retryAfter(ip)) });
    }
    const body = await bodyOf(c);
    const login = typeof body?.user === 'string' ? body.user.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!login || !password) return c.json({ error: 'Your name and your password, please' }, 400);
    const user = accounts.find(login);
    // Braked per account and per address: someone guessing from elsewhere never shuts the person out of their own account.
    const key = `${user?.id ?? `?${login}`} ${ip}`;
    const wait = brake.wait(key);
    if (wait > 0) {
      guard.recordLimited();
      return c.json({ error: 'Too many attempts: try again in a moment' }, 429, { 'Retry-After': String(wait) });
    }
    const ok = password.length <= PASSWORD_MAX * 4 && user && user.password !== null && !user.disabled ? await verifyPassword(password, user.password) : (await burnCheck(password.slice(0, PASSWORD_MAX)), false);
    if (!ok || !user) {
      brake.fail(key);
      guard.recordFailure({ ip, path: c.req.path });
      return c.json({ error: 'Wrong name or password' }, 401);
    }
    brake.clear(key);
    if (needsRehash(user.password!)) accounts.rehash(user.id, await hashPassword(password));
    const device = deviceOf(c, body?.device);
    const { token } = accounts.openSession(user.id, device, user.mustChange);
    log.info('signed in', { user: user.username, device: device.name, app: device.app });
    const answer: SignedIn = { token, account: accountOf(accounts.get(user.id)!) };
    return c.json(answer, 200, noStore);
  });

  // The first account: whoever holds the server key (UNLEASE_TOKEN) runs the server, and names its first admin.
  app.post('/api/auth/claim', async c => {
    const ip = clientIp(c);
    if (guard.isLimited(ip)) {
      guard.recordLimited();
      return c.json({ error: 'Too many attempts: try again in a moment' }, 429, { 'Retry-After': String(guard.retryAfter(ip)) });
    }
    const body = await bodyOf(c);
    if (!body || typeof body.serverKey !== 'string' || !guard.verify(`Bearer ${body.serverKey}`)) {
      guard.recordFailure({ ip, path: c.req.path });
      return c.json({ error: 'This is not the server key' }, 401);
    }
    const founding = accounts.founding();
    if (!founding || founding.password !== null) return c.json({ error: 'This server’s first account is already made: sign in' }, 409);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const problem = nameProblem(name) ?? usernameProblem(username) ?? passwordProblem(password);
    if (problem) return c.json({ error: problem }, 400);
    const color = typeof body.color === 'string' && PERSON_COLOR_PATTERN.test(body.color) ? body.color : undefined;
    try {
      accounts.update(founding.id, { name, username, ...(color ? { color } : {}) });
    } catch (error) {
      return fail(c, error);
    }
    accounts.setPassword(founding.id, await hashPassword(password), false);
    const device = deviceOf(c, body.device);
    const { token } = accounts.openSession(founding.id, device);
    log.info('first account claimed', { user: username });
    const answer: SignedIn = { token, account: accountOf(accounts.get(founding.id)!) };
    return c.json(answer, 200, noStore);
  });
}

/** The routes behind a token: one's own account and devices, and the Administration's people (admins only). */
export function accountRoutes(app: Hono<Env>, options: AccountRoutesOptions): void {
  const { accounts, worlds } = options;
  const who = (c: Context<Env>): Who => c.get('who');
  const adminOnly = (c: Context<Env>) => (who(c).user.role === 'admin' ? null : c.json({ error: 'Only an admin can do this' }, 403));

  app.get('/api/auth/me', c => c.json(accountOf(who(c).user, who(c).sessionId === null), 200, noStore));

  app.put('/api/auth/me', async c => {
    const body = await bodyOf(c);
    if (!body) return c.json({ error: 'Invalid request' }, 400);
    const patch: { name?: string; color?: string } = {};
    if (body.name !== undefined) {
      if (typeof body.name !== 'string' || nameProblem(body.name)) return c.json({ error: nameProblem(String(body.name)) ?? 'Invalid request' }, 400);
      patch.name = body.name;
    }
    if (body.color !== undefined) {
      if (typeof body.color !== 'string' || !PERSON_COLOR_PATTERN.test(body.color)) return c.json({ error: 'Invalid request' }, 400);
      patch.color = body.color;
    }
    try {
      const user = accounts.update(who(c).user.id, patch);
      return c.json(accountOf(user, who(c).sessionId === null), 200, noStore);
    } catch (error) {
      return fail(c, error);
    }
  });

  // Another app of this phone signs in from this one's session (SuiteLink): a session of its own, ended on its own.
  app.post('/api/auth/sibling', async c => {
    const { user, sessionId } = who(c);
    const body = await bodyOf(c);
    const { token } = accounts.openSession(user.id, deviceOf(c, body?.device), sessionId !== null && who(c).temporary);
    const answer: SignedIn = { token, account: accountOf(user) };
    return c.json(answer, 200, noStore);
  });

  app.put('/api/auth/password', async c => {
    const { user, sessionId, temporary } = who(c);
    const body = await bodyOf(c);
    const next = typeof body?.next === 'string' ? body.next : '';
    const problem = passwordProblem(next);
    if (problem) return c.json({ error: problem }, 400);
    // A temporary password's session (or a device holding the server key) chooses without the old one.
    const asked = !(temporary || sessionId === null || user.password === null);
    if (asked) {
      const current = typeof body?.current === 'string' ? body.current : '';
      const key = `${user.id} ${options.clientIp(c)}`;
      const wait = options.brake.wait(key);
      if (wait > 0) return c.json({ error: 'Too many attempts: try again in a moment' }, 429, { 'Retry-After': String(wait) });
      if (!(await verifyPassword(current, user.password!))) {
        options.brake.fail(key);
        return c.json({ error: 'This is not your current password' }, 401);
      }
    }
    // Every other device signs out: whoever knew the old password is out too.
    accounts.setPassword(user.id, await hashPassword(next), false, sessionId ?? undefined);
    if (sessionId) accounts.db.prepare('UPDATE sessions SET temporary = 0 WHERE id = ?').run(sessionId);
    log.info('password changed', { user: user.username });
    return c.body(null, 204);
  });

  // The lock's reset: the account's password stands for the forgotten one.
  app.post('/api/auth/password/check', async c => {
    const { user } = who(c);
    const body = await bodyOf(c);
    const password = typeof body?.password === 'string' ? body.password : '';
    const key = `${user.id} ${options.clientIp(c)}`;
    const wait = options.brake.wait(key);
    if (wait > 0) return c.json({ error: 'Too many attempts: try again in a moment' }, 429, { 'Retry-After': String(wait) });
    if (user.password === null || !(await verifyPassword(password, user.password))) {
      options.brake.fail(key);
      return c.json({ error: 'This is not your password' }, 401);
    }
    return c.body(null, 204);
  });

  app.get('/api/auth/sessions', c => {
    const { user, sessionId } = who(c);
    return c.json(accounts.sessionsOf(user.id).map(session => sessionView(session, sessionId)), 200, noStore);
  });

  app.delete('/api/auth/sessions/current', c => {
    const { sessionId } = who(c);
    if (sessionId) accounts.endSession(sessionId);
    return c.body(null, 204);
  });

  app.delete('/api/auth/sessions/:id', c => {
    const { user } = who(c);
    const id = c.req.param('id');
    const session = accounts.sessionsOf(user.id).find(one => one.id === id);
    if (!session) return c.json({ error: 'No such device' }, 404);
    accounts.endSession(id);
    return c.body(null, 204);
  });

  // ---- the people (the Administration) ----

  app.get('/api/users', c => {
    // Everyone sees who else is on the server, to share with them: names and colours only.
    if (c.req.query('directory') !== undefined || who(c).user.role !== 'admin') {
      return c.json(accounts.all().filter(user => !user.disabled && user.password !== null).map(personOf), 200, noStore);
    }
    return c.json(accounts.summaries(), 200, noStore);
  });

  app.get('/api/users/settings', c => c.json({ showProfiles: accounts.showProfiles() }, 200, noStore));

  app.put('/api/users/settings', async c => {
    const refused = adminOnly(c);
    if (refused) return refused;
    const body = await bodyOf(c);
    if (typeof body?.showProfiles !== 'boolean') return c.json({ error: 'Invalid request' }, 400);
    accounts.setShowProfiles(body.showProfiles);
    return c.json({ showProfiles: accounts.showProfiles() }, 200, noStore);
  });

  app.post('/api/users', async c => {
    const refused = adminOnly(c);
    if (refused) return refused;
    const body = await bodyOf(c);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
    const role = isRole(body?.role) ? body.role : 'member';
    const given = typeof body?.password === 'string' && body.password.length > 0 ? body.password : null;
    const problem = nameProblem(name) ?? usernameProblem(username) ?? (given !== null ? passwordProblem(given) : null);
    if (problem) return c.json({ error: problem }, 400);
    const color = typeof body?.color === 'string' && PERSON_COLOR_PATTERN.test(body.color) ? body.color : undefined;
    const temporary = given === null ? temporaryPassword() : null;
    try {
      const user = accounts.create({ name, username, role, ...(color ? { color } : {}), password: await hashPassword(given ?? temporary!), mustChange: true });
      worlds.of(user);
      log.info('account created', { user: username, role, by: who(c).user.username });
      return c.json({ user: accounts.summary(user.id), temporaryPassword: temporary }, 201, noStore);
    } catch (error) {
      return fail(c, error);
    }
  });

  app.put('/api/users/:id', async c => {
    const refused = adminOnly(c);
    if (refused) return refused;
    const body = await bodyOf(c);
    if (!body) return c.json({ error: 'Invalid request' }, 400);
    const patch: { name?: string; color?: string; role?: 'admin' | 'member'; disabled?: boolean } = {};
    if (body.name !== undefined) {
      if (typeof body.name !== 'string' || nameProblem(body.name)) return c.json({ error: nameProblem(String(body.name)) ?? 'Invalid request' }, 400);
      patch.name = body.name;
    }
    if (body.color !== undefined) {
      if (typeof body.color !== 'string' || !PERSON_COLOR_PATTERN.test(body.color)) return c.json({ error: 'Invalid request' }, 400);
      patch.color = body.color;
    }
    if (body.role !== undefined) {
      if (!isRole(body.role)) return c.json({ error: 'Invalid request' }, 400);
      patch.role = body.role;
    }
    if (body.disabled !== undefined) {
      if (typeof body.disabled !== 'boolean') return c.json({ error: 'Invalid request' }, 400);
      if (body.disabled && c.req.param('id') === who(c).user.id) return c.json({ error: 'You cannot disable your own account' }, 409);
      patch.disabled = body.disabled;
    }
    try {
      accounts.update(c.req.param('id'), patch);
      return c.json(accounts.summary(c.req.param('id')), 200, noStore);
    } catch (error) {
      return fail(c, error);
    }
  });

  app.post('/api/users/:id/password', async c => {
    const refused = adminOnly(c);
    if (refused) return refused;
    const user = accounts.get(c.req.param('id'));
    if (!user) return c.json({ error: 'No such account' }, 404);
    const password = temporaryPassword();
    accounts.setPassword(user.id, await hashPassword(password), true);
    log.info('password reset', { user: user.username, by: who(c).user.username });
    return c.json({ temporaryPassword: password }, 200, noStore);
  });

  app.delete('/api/users/:id', async c => {
    const refused = adminOnly(c);
    if (refused) return refused;
    const id = c.req.param('id');
    if (id === who(c).user.id) return c.json({ error: 'You cannot delete your own account' }, 409);
    try {
      const user = accounts.remove(id);
      options.sharing?.removePerson(user.id);
      await worlds.erase(user);
      log.info('account deleted', { user: user.username, by: who(c).user.username });
      return c.body(null, 204);
    } catch (error) {
      return fail(c, error);
    }
  });
}
