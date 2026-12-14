/**
 * The people of a server: their accounts, the devices they signed in on, and who may run the
 * server. One server, a household: each person their own data (the server keeps one store per
 * account), the Administration for its admins.
 *
 * `GET    /api/auth/profiles`            -> ProfilesAnswer (no token): who may sign in here, unless an admin hid the list
 * `POST   /api/auth/sessions`            -> SignedIn for `SignInRequest` (no token); 401 { error } for a wrong pair
 * `POST   /api/auth/claim`               -> SignedIn for `ClaimRequest` (no token): the first account, with the server key
 * `POST   /api/auth/sibling`             -> SignedIn: another app of this phone signs in from this one's session
 * `GET    /api/auth/me`                  -> AccountView
 * `PUT    /api/auth/me`                  -> AccountView for `ProfilePatch` (name, colour)
 * `PUT    /api/auth/password`            -> 204 for `PasswordChange`: every other device is signed out
 * `POST   /api/auth/password/check`      -> 204 or 401 for `{ password }` (the lock's reset asks it)
 * `GET    /api/auth/sessions`            -> SessionView[]
 * `DELETE /api/auth/sessions/current`    -> 204: this device signs out
 * `DELETE /api/auth/sessions/:id`        -> 204: one of this person's devices signed out
 * `GET    /api/users`                    -> UserSummary[] (an admin), or the directory (anyone: `Person[]`, `?directory`)
 * `POST   /api/users`                    -> CreatedUser for `NewUser` (an admin)
 * `PUT    /api/users/:id`                -> UserSummary for `UserPatch` (an admin)
 * `POST   /api/users/:id/password`       -> TemporaryPassword (an admin): signs every device of theirs out
 * `DELETE /api/users/:id`                -> 204 (an admin): the account and everything it holds
 * `PUT    /api/users/settings`           -> UsersSettings (an admin)
 * `GET    /api/holdings`                 -> Holdings: what the signed-in person's own data holds (a first run offers an import on none)
 *
 * The same in a shell on the server (`unlease users …`, `server/src/cli.ts`): whoever runs commands
 * there is trusted, so it creates accounts and resets passwords without signing in.
 *
 * A session's token is the bearer token every other route reads: a device keeps it where it kept
 * the server's token before accounts. Refusals are `{ error }` in English, translated by the apps.
 */

export const ROLES = ['admin', 'member'] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return value === 'admin' || value === 'member';
}

/** A username: what is typed to sign in when the faces are hidden, and what `unlease users` names. */
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{1,31}$/;

export const NAME_MAX = 60;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 256;

/** The pebble's colour a person is drawn in: one of the design system's pigments (`LINE_COLORS`), as a key. */
export const PERSON_COLOR_PATTERN = /^[a-z]{2,16}$/;

/** A person as everyone on the server sees them: a pebble with their initials, their name. */
export interface Person {
  readonly id: string;
  readonly name: string;
  readonly color: string;
}

/** A face on the sign-in screen. */
export interface Profile extends Person {
  readonly username: string;
}

export interface ProfilesAnswer {
  /** Null when an admin hid the list: the username is typed. */
  readonly profiles: readonly Profile[] | null;
  /** The server's first account is still to be made (with the server key): no one can sign in yet. */
  readonly claim: boolean;
}

/** The signed-in person, as their devices know them. */
export interface AccountView extends Profile {
  readonly role: Role;
  /** An admin reset their password, or the shell did: they choose their own before anything else. */
  readonly mustChangePassword: boolean;
  /** This device holds the server key rather than a session (a device from before accounts): it should sign in. */
  readonly serverKey: boolean;
  /** The server's first account: what a device synced before accounts is theirs, and no one else's. */
  readonly founding: boolean;
}

export interface SignedIn {
  /** The bearer token for every request from now on; shown once, kept by the device. */
  readonly token: string;
  readonly account: AccountView;
}

/** How a device names itself in « Vos appareils ». */
export interface DeviceInfo {
  /** « Pixel 9 », « Firefox sur Mac »… */
  readonly name: string;
  /** The app signing in (`AppId`), or 'web' for a web app. */
  readonly app: string;
}

export interface SignInRequest {
  /** A username, or a profile's id. */
  readonly user: string;
  readonly password: string;
  readonly device: DeviceInfo;
}

export interface ClaimRequest {
  /** UNLEASE_TOKEN: whoever has it runs the server. */
  readonly serverKey: string;
  readonly name: string;
  readonly username: string;
  readonly password: string;
  readonly color?: string;
  readonly device: DeviceInfo;
}

export interface ProfilePatch {
  readonly name?: string;
  readonly color?: string;
}

export interface PasswordChange {
  /** Not asked when an admin or the shell set a temporary one (`mustChangePassword`) and this device signed in with it. */
  readonly current?: string;
  readonly next: string;
}

export interface SessionView {
  readonly id: string;
  readonly device: string;
  readonly app: string;
  readonly createdAt: number;
  readonly lastSeenAt: number;
  /** The device asking. */
  readonly current: boolean;
}

/** An account as the Administration lists it. */
export interface UserSummary extends Profile {
  readonly role: Role;
  readonly disabled: boolean;
  readonly mustChangePassword: boolean;
  /** The server's first account, whose world is the platform's file (the data from before accounts): never deleted. */
  readonly founding: boolean;
  readonly createdAt: number;
  /** Its most recent device's last request; null before any. */
  readonly lastSeenAt: number | null;
  readonly devices: number;
}

export interface NewUser {
  readonly name: string;
  readonly username: string;
  readonly role: Role;
  readonly color?: string;
  /** Left out: the server makes a temporary one, said once. */
  readonly password?: string;
}

export interface CreatedUser {
  readonly user: UserSummary;
  /** The temporary password the server made, shown once to the admin; null when one was given. */
  readonly temporaryPassword: string | null;
}

export interface UserPatch {
  readonly name?: string;
  readonly role?: Role;
  readonly color?: string;
  readonly disabled?: boolean;
}

export interface TemporaryPassword {
  readonly temporaryPassword: string;
}

export interface UsersSettings {
  /** The faces on the sign-in screen; off, a username is typed. */
  readonly showProfiles: boolean;
}

// ---- checks, the same on every side -------------------------------------------------------------

export function isUsername(value: unknown): value is string {
  return typeof value === 'string' && USERNAME_PATTERN.test(value);
}

/** A name typed into a username: lower case, accents dropped, spaces as dots. */
export function usernameFrom(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '')
    .replace(/\.{2,}/g, '.')
    .slice(0, 32);
  return base.length >= 2 ? base : '';
}

/** Why a password is refused, as an English key; null when it is fine. */
export function passwordProblem(password: string): string | null {
  const length = [...password].length;
  if (length < PASSWORD_MIN) return 'At least 8 characters';
  if (length > PASSWORD_MAX) return 'At most 256 characters';
  return null;
}

/** Why a name is refused; null when it is fine. */
export function nameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) return 'A name, please';
  if (trimmed.length > NAME_MAX) return 'At most 60 characters';
  return null;
}

export function usernameProblem(username: string): string | null {
  if (username.length < 2) return 'At least 2 characters';
  if (!USERNAME_PATTERN.test(username)) return 'Lower-case letters, digits, dots, dashes';
  return null;
}

/** A person's initials, for their pebble: the first letters of the first two words. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = (words.length > 1 ? [words[0]!, words[words.length - 1]!] : words).map(word => [...word][0] ?? '');
  return letters.join('').toLocaleUpperCase() || '?';
}

// ---- parsing what the server answers ------------------------------------------------------------

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** What one person's own data holds, app by app (`GET /api/holdings`): a first run offers the app's import while its count is 0. */
export interface Holdings {
  readonly notes: number;
  readonly pages: number;
  readonly contacts: number;
  readonly events: number;
}

export function parseHoldings(value: unknown): Holdings | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  const count = (key: string): number | null => (typeof raw[key] === 'number' && Number.isFinite(raw[key]) && (raw[key] as number) >= 0 ? (raw[key] as number) : null);
  const notes = count('notes');
  const pages = count('pages');
  const contacts = count('contacts');
  const events = count('events');
  if (notes === null || pages === null || contacts === null || events === null) return null;
  return { notes, pages, contacts, events };
}

export function parsePerson(value: unknown): Person | null {
  if (!isObject(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return null;
  return { id: value.id, name: value.name, color: typeof value.color === 'string' ? value.color : 'grey' };
}

export function parseProfile(value: unknown): Profile | null {
  const person = parsePerson(value);
  if (!person || !isObject(value) || typeof value.username !== 'string') return null;
  return { ...person, username: value.username };
}

export function parseProfiles(value: unknown): ProfilesAnswer | null {
  if (!isObject(value)) return null;
  const profiles = Array.isArray(value.profiles) ? value.profiles.map(parseProfile).filter((one): one is Profile => one !== null) : null;
  return { profiles, claim: value.claim === true };
}

export function parseAccount(value: unknown): AccountView | null {
  const profile = parseProfile(value);
  if (!profile || !isObject(value) || !isRole(value.role)) return null;
  return { ...profile, role: value.role, mustChangePassword: value.mustChangePassword === true, serverKey: value.serverKey === true, founding: value.founding === true };
}

export function parseSignedIn(value: unknown): SignedIn | null {
  if (!isObject(value) || typeof value.token !== 'string' || value.token.length < 16) return null;
  const account = parseAccount(value.account);
  return account ? { token: value.token, account } : null;
}

export function parseSessions(value: unknown): SessionView[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw): SessionView[] => {
    if (!isObject(raw) || typeof raw.id !== 'string') return [];
    return [
      {
        id: raw.id,
        device: typeof raw.device === 'string' ? raw.device : '',
        app: typeof raw.app === 'string' ? raw.app : '',
        createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
        lastSeenAt: typeof raw.lastSeenAt === 'number' ? raw.lastSeenAt : 0,
        current: raw.current === true,
      },
    ];
  });
}

export function parseUserSummary(value: unknown): UserSummary | null {
  const profile = parseProfile(value);
  if (!profile || !isObject(value) || !isRole(value.role)) return null;
  return {
    ...profile,
    role: value.role,
    disabled: value.disabled === true,
    mustChangePassword: value.mustChangePassword === true,
    founding: value.founding === true,
    createdAt: typeof value.createdAt === 'number' ? value.createdAt : 0,
    lastSeenAt: typeof value.lastSeenAt === 'number' ? value.lastSeenAt : null,
    devices: typeof value.devices === 'number' ? value.devices : 0,
  };
}

export function parseUsers(value: unknown): UserSummary[] {
  return Array.isArray(value) ? value.map(parseUserSummary).filter((one): one is UserSummary => one !== null) : [];
}

export function parseDirectory(value: unknown): Person[] {
  return Array.isArray(value) ? value.map(parsePerson).filter((one): one is Person => one !== null) : [];
}
