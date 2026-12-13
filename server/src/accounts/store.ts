/**
 * The server's people and the devices they signed in on, in the platform's database (`users`,
 * `sessions`). Each person's records live in a store of their own (`world`: a path under the data
 * directory, '' for the platform's own file, which holds the founding account's: the data of a
 * server from before accounts, so nothing moves on the upgrade).
 *
 * The founding account exists from the first start, without a password: the first device claims it
 * with the server key (`claim`), and until then a device holding that key acts as it (the devices
 * of a server from before accounts keep syncing). At least one admin always remains: the last one
 * is never demoted, disabled or deleted.
 *
 * A session is kept as its token's digest; it lasts while it is used (`IDLE_DAYS` without a request
 * ends it), and every session of a person ends when their password is set by someone else.
 */
import { createId } from '@unlease/core/services/ids';
import type { AccountView, Person, Profile, Role, SessionView, UserSummary } from '@unlease/core/sync/accounts';
import type { StatementSync } from 'node:sqlite';
import { transaction, type Database } from '../db/database';
import { newSessionToken, tokenDigest } from './passwords';

const DAY = 86_400_000;
/** A session unused this long ends. */
export const IDLE_DAYS = 180;
/** A session's `last_seen_at` is written at most this often. */
const TOUCH_MS = 60_000;

/** The founding account's colour and names until its person claims it. */
const FOUNDING = { username: 'admin', name: 'Admin', color: 'green' } as const;

export const DEFAULT_COLORS = ['green', 'blue', 'orange', 'violet', 'red', 'sky', 'ochre', 'magenta', 'olive', 'pink', 'lilac', 'brown'] as const;

export interface UserRow {
  readonly id: string;
  readonly username: string;
  readonly name: string;
  readonly color: string;
  readonly role: Role;
  /** PHC string; null until a password is set (the founding account before it is claimed). */
  readonly password: string | null;
  readonly mustChange: boolean;
  readonly disabled: boolean;
  /** Where their records are: '' for the platform's file, else a folder under the data directory. */
  readonly world: string;
  readonly createdAt: number;
}

export interface SessionRow {
  readonly id: string;
  readonly userId: string;
  readonly device: string;
  readonly app: string;
  /** Opened with a temporary password: the password's change asks nothing more. */
  readonly temporary: boolean;
  readonly createdAt: number;
  readonly lastSeenAt: number;
}

interface RawUser {
  id: string;
  username: string;
  name: string;
  color: string;
  role: string;
  password: string | null;
  must_change: number;
  disabled: number;
  world: string;
  created_at: number;
}

interface RawSession {
  id: string;
  user_id: string;
  device: string;
  app: string;
  temporary: number;
  created_at: number;
  last_seen_at: number;
}

const toUser = (row: RawUser): UserRow => ({
  id: row.id,
  username: row.username,
  name: row.name,
  color: row.color,
  role: row.role === 'admin' ? 'admin' : 'member',
  password: row.password,
  mustChange: row.must_change === 1,
  disabled: row.disabled === 1,
  world: row.world,
  createdAt: row.created_at,
});

const toSession = (row: RawSession): SessionRow => ({
  id: row.id,
  userId: row.user_id,
  device: row.device,
  app: row.app,
  temporary: row.temporary === 1,
  createdAt: row.created_at,
  lastSeenAt: row.last_seen_at,
});

/** Refused for a reason worth saying as it is (an English key the apps translate). */
export class AccountError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 409 = 400,
  ) {
    super(message);
  }
}

export class AccountStore {
  private readonly statements: Record<string, StatementSync>;
  private readonly now: () => number;

  constructor(
    readonly db: Database,
    now?: () => number,
  ) {
    this.now = now ?? Date.now;
    this.statements = {
      all: db.prepare('SELECT * FROM users ORDER BY created_at, id'),
      byId: db.prepare('SELECT * FROM users WHERE id = ?'),
      byUsername: db.prepare('SELECT * FROM users WHERE username = ?'),
      insert: db.prepare('INSERT INTO users (id, username, name, color, role, password, must_change, disabled, world, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)'),
      admins: db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND disabled = 0"),
      setPassword: db.prepare('UPDATE users SET password = ?, must_change = ? WHERE id = ?'),
      remove: db.prepare('DELETE FROM users WHERE id = ?'),
      session: db.prepare('SELECT * FROM sessions WHERE token = ?'),
      sessionById: db.prepare('SELECT * FROM sessions WHERE id = ?'),
      sessionsOf: db.prepare('SELECT * FROM sessions WHERE user_id = ? ORDER BY last_seen_at DESC'),
      insertSession: db.prepare('INSERT INTO sessions (id, user_id, token, device, app, temporary, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
      touch: db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?'),
      endSession: db.prepare('DELETE FROM sessions WHERE id = ?'),
      endAll: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
      endOthers: db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?'),
      endIdle: db.prepare('DELETE FROM sessions WHERE last_seen_at < ?'),
      lastSeen: db.prepare('SELECT user_id, MAX(last_seen_at) AS at, COUNT(*) AS count FROM sessions GROUP BY user_id'),
      setting: db.prepare('SELECT value FROM settings WHERE key = ?'),
      putSetting: db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value'),
    };
  }

  /** Whether the sign-in screen shows the people's faces (on by default: a household knows its own). */
  showProfiles(): boolean {
    const row = this.statements.setting!.get('accounts.showProfiles') as { value: unknown } | undefined;
    return row?.value !== 0;
  }

  setShowProfiles(shown: boolean): void {
    this.statements.putSetting!.run('accounts.showProfiles', shown ? 1 : 0);
  }

  // ---- people ----

  /** A new server, or one from before accounts: its founding account, the admin whose data is the platform file's. */
  ensureFounding(): UserRow {
    const first = this.all()[0];
    if (first) return first;
    const id = createId(this.now());
    this.statements.insert!.run(id, FOUNDING.username, FOUNDING.name, FOUNDING.color, 'admin', null, 0, '', this.now());
    return this.get(id)!;
  }

  /**
   * The founding account takes the id it had on the server an archive was made on (a restore onto a
   * new server, before anyone claimed it): its devices know it by that id, and keep what they hold.
   */
  adoptFoundingId(id: string): UserRow | undefined {
    const founding = this.founding();
    if (!founding || founding.id === id || founding.password !== null || this.get(id)) return founding;
    transaction(this.db, () => {
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(founding.id);
      this.db.prepare('UPDATE users SET id = ? WHERE id = ?').run(id, founding.id);
    });
    return this.get(id);
  }

  /** The account the platform file's records belong to. */
  founding(): UserRow | undefined {
    return this.all().find(user => user.world === '');
  }

  all(): UserRow[] {
    return (this.statements.all!.all() as unknown as RawUser[]).map(toUser);
  }

  get(id: string): UserRow | undefined {
    const row = this.statements.byId!.get(id) as RawUser | undefined;
    return row ? toUser(row) : undefined;
  }

  byUsername(username: string): UserRow | undefined {
    const row = this.statements.byUsername!.get(username.trim().toLowerCase()) as RawUser | undefined;
    return row ? toUser(row) : undefined;
  }

  /** A username or an id, as a sign-in names its person. */
  find(user: string): UserRow | undefined {
    return this.byUsername(user) ?? this.get(user);
  }

  /** The founding account has no password yet: the first device claims it with the server key. */
  claimable(): boolean {
    const founding = this.founding();
    return founding !== undefined && founding.password === null;
  }

  create(input: { readonly name: string; readonly username: string; readonly role: Role; readonly color?: string; readonly password: string; readonly mustChange: boolean }): UserRow {
    const username = input.username.trim().toLowerCase();
    if (this.byUsername(username)) throw new AccountError('This username is taken', 409);
    const id = createId(this.now());
    const color = input.color ?? DEFAULT_COLORS[this.all().length % DEFAULT_COLORS.length]!;
    this.statements.insert!.run(id, username, input.name.trim(), color, input.role, input.password, input.mustChange ? 1 : 0, `users/${id}`, this.now());
    return this.get(id)!;
  }

  /** An account an archive names, made again as it was (same id and password) when this server lacks it; a username taken meanwhile gets a suffix. */
  adopt(input: { readonly id: string; readonly username: string; readonly name: string; readonly color: string; readonly role: Role; readonly password: string | null; readonly disabled: boolean; readonly createdAt: number }): UserRow {
    const base = input.username.trim().toLowerCase();
    let username = base;
    // The suffix always fits: the base is cut to leave it room.
    for (let n = 2; this.byUsername(username); n += 1) username = `${base.slice(0, 32 - String(n).length - 1)}-${n}`;
    this.statements.insert!.run(input.id, username, input.name, input.color, input.role, input.password, input.password === null ? 1 : 0, `users/${input.id}`, input.createdAt);
    if (input.disabled) this.db.prepare('UPDATE users SET disabled = 1 WHERE id = ?').run(input.id);
    return this.get(input.id)!;
  }

  update(id: string, patch: { readonly name?: string; readonly username?: string; readonly color?: string; readonly role?: Role; readonly disabled?: boolean }): UserRow {
    const user = this.get(id);
    if (!user) throw new AccountError('No such account', 404);
    const losesAdmin = user.role === 'admin' && !user.disabled && ((patch.role !== undefined && patch.role !== 'admin') || patch.disabled === true);
    if (losesAdmin && this.adminCount() <= 1) throw new AccountError('The server needs at least one admin', 409);
    if (patch.username !== undefined) {
      const username = patch.username.trim().toLowerCase();
      const taken = this.byUsername(username);
      if (taken && taken.id !== id) throw new AccountError('This username is taken', 409);
    }
    const sets: string[] = [];
    const values: (string | number)[] = [];
    if (patch.name !== undefined) (sets.push('name = ?'), values.push(patch.name.trim()));
    if (patch.username !== undefined) (sets.push('username = ?'), values.push(patch.username.trim().toLowerCase()));
    if (patch.color !== undefined) (sets.push('color = ?'), values.push(patch.color));
    if (patch.role !== undefined) (sets.push('role = ?'), values.push(patch.role));
    if (patch.disabled !== undefined) (sets.push('disabled = ?'), values.push(patch.disabled ? 1 : 0));
    if (sets.length > 0) {
      transaction(this.db, () => {
        this.db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...values, id);
        // A disabled account's devices are signed out at once.
        if (patch.disabled === true) this.statements.endAll!.run(id);
      });
    }
    return this.get(id)!;
  }

  /** Sets a password: `mustChange` when someone else chose it (an admin, the shell), which signs every device of theirs out. */
  setPassword(id: string, hash: string, mustChange: boolean, keepSession?: string): void {
    transaction(this.db, () => {
      this.statements.setPassword!.run(hash, mustChange ? 1 : 0, id);
      if (keepSession) this.statements.endOthers!.run(id, keepSession);
      else this.statements.endAll!.run(id);
    });
  }

  /** A stronger hash of the same password, made at a sign-in: nothing else changes. */
  rehash(id: string, hash: string): void {
    const user = this.get(id);
    if (user) this.statements.setPassword!.run(hash, user.mustChange ? 1 : 0, id);
  }

  remove(id: string): UserRow {
    const user = this.get(id);
    if (!user) throw new AccountError('No such account', 404);
    if (user.world === '') throw new AccountError('The server’s first account cannot be deleted', 409);
    if (user.role === 'admin' && !user.disabled && this.adminCount() <= 1) throw new AccountError('The server needs at least one admin', 409);
    this.statements.remove!.run(id);
    return user;
  }

  adminCount(): number {
    return Number((this.statements.admins!.get() as { count: number }).count);
  }

  // ---- devices ----

  /** A new session for `userId`: its token, said once. */
  openSession(userId: string, device: { readonly name: string; readonly app: string }, temporary = false): { readonly token: string; readonly session: SessionRow } {
    const token = newSessionToken();
    const id = createId(this.now());
    const at = this.now();
    this.statements.insertSession!.run(id, userId, tokenDigest(token), device.name.slice(0, 80) || '?', device.app.slice(0, 16) || 'web', temporary ? 1 : 0, at, at);
    return { token, session: toSession(this.statements.sessionById!.get(id) as unknown as RawSession) };
  }

  /** The session a token opens, and its person, while both are live; its use is noted. */
  sessionOf(token: string): { readonly session: SessionRow; readonly user: UserRow } | null {
    const row = this.statements.session!.get(tokenDigest(token)) as RawSession | undefined;
    if (!row) return null;
    const session = toSession(row);
    const now = this.now();
    if (session.lastSeenAt < now - IDLE_DAYS * DAY) {
      this.statements.endSession!.run(session.id);
      return null;
    }
    const user = this.get(session.userId);
    if (!user || user.disabled) return null;
    if (now - session.lastSeenAt > TOUCH_MS) this.statements.touch!.run(now, session.id);
    return { session, user };
  }

  sessionsOf(userId: string): SessionRow[] {
    return (this.statements.sessionsOf!.all(userId) as unknown as RawSession[]).map(toSession);
  }

  endSession(id: string): void {
    this.statements.endSession!.run(id);
  }

  endSessionsOf(userId: string): number {
    return Number(this.statements.endAll!.run(userId).changes);
  }

  endIdleSessions(): number {
    return Number(this.statements.endIdle!.run(this.now() - IDLE_DAYS * DAY).changes);
  }

  /** Each person's most recent request and how many devices they have. */
  private activity(): Map<string, { readonly at: number; readonly count: number }> {
    const rows = this.statements.lastSeen!.all() as unknown as { user_id: string; at: number; count: number }[];
    return new Map(rows.map(row => [row.user_id, { at: row.at, count: row.count }]));
  }

  // ---- views ----

  summaries(): UserSummary[] {
    const activity = this.activity();
    return this.all().map(user => summaryOf(user, activity.get(user.id)));
  }

  summary(id: string): UserSummary {
    const user = this.get(id);
    if (!user) throw new AccountError('No such account', 404);
    return summaryOf(user, this.activity().get(id));
  }
}

export const personOf = (user: UserRow): Person => ({ id: user.id, name: user.name, color: user.color });

export const profileOf = (user: UserRow): Profile => ({ ...personOf(user), username: user.username });

export function accountOf(user: UserRow, serverKey = false): AccountView {
  return { ...profileOf(user), role: user.role, mustChangePassword: user.mustChange, serverKey, founding: user.world === '' };
}

function summaryOf(user: UserRow, activity: { readonly at: number; readonly count: number } | undefined): UserSummary {
  return {
    ...profileOf(user),
    role: user.role,
    disabled: user.disabled,
    mustChangePassword: user.mustChange,
    founding: user.world === '',
    createdAt: user.createdAt,
    lastSeenAt: activity?.at ?? null,
    devices: activity?.count ?? 0,
  };
}

export function sessionView(session: SessionRow, current: string | null): SessionView {
  return { id: session.id, device: session.device, app: session.app, createdAt: session.createdAt, lastSeenAt: session.lastSeenAt, current: session.id === current };
}
