/**
 * What both clients say about people and their accounts: the sign-in's steps, a field's problem,
 * a role, a device, the Administration's « Personnes ». The API is `core/sync/accounts.ts`.
 */
import { APPS, isAppId } from '../apps';
import { localized, t, tx } from '../i18n';
import { nameProblem, passwordProblem, usernameProblem, type Role, type SessionView, type UserSummary } from '../sync/accounts';
import { formatRelative } from './format';

export const ACCOUNT_WORDS = localized({
  who: tx('Who are you?'),
  whoLead: tx('Choose your face, then type your password.'),
  typedLead: tx('Your username and your password on this server.'),
  claim: tx('The server’s first account'),
  claimLead: tx('It will be an admin, the one who adds the others. The server key proves this server is yours.'),
  choose: tx('Choose your password'),
  chooseLead: tx('The one you were given is temporary: replace it with your own. Your other devices will be signed out.'),
  ended: tx('Your session ended: sign in again.'),
  signIn: tx('Sign in'),
  createAccount: tx('Create the account'),
  otherAccount: tx('Another account'),
  pickFace: tx('Choose a face'),
  password: tx('Password'),
  newPassword: tx('New password'),
  currentPassword: tx('Current password'),
  username: tx('Username'),
  yourName: tx('Your name'),
  serverKey: tx('Server key'),
  signOut: tx('Sign out'),
  account: tx('Account'),
  people: tx('People'),
});

/** Help under the sign-in's and the first account's fields. */
export function accountFieldHelp(field: 'username' | 'newPassword' | 'serverKey'): string {
  switch (field) {
    case 'username':
      return t('Typed to sign in when the faces are hidden: lower-case letters, digits, dots.');
    case 'newPassword':
      return t('At least 8 characters. A sentence is easier to remember than a jumble.');
    case 'serverKey':
      return t('The value of UNLEASE_TOKEN, in the .env file next to docker-compose.yml on your server.');
  }
}

/** What is wrong with a field of the sign-in or the first account, translated; null when nothing. Empty fields only once sent (`useForm`). */
export function accountProblem(field: 'name' | 'username' | 'password' | 'newPassword' | 'serverKey', value: string): string | null {
  switch (field) {
    case 'name':
      return value.trim() ? (nameProblem(value) && t(nameProblem(value)!)) : t('Type your name.');
    case 'username':
      return value.trim() ? (usernameProblem(value.trim().toLowerCase()) && t(usernameProblem(value.trim().toLowerCase())!)) : t('Type your username.');
    case 'password':
      return value ? null : t('Type your password.');
    case 'newPassword':
      return value ? (passwordProblem(value) && t(passwordProblem(value)!)) : t('Choose a password.');
    case 'serverKey':
      return value.trim() ? null : t('Paste the server key.');
  }
}

export const ROLE_NAMES: Record<Role, string> = localized({ admin: tx('Admin'), member: tx('Member') });

/** « Pixel 9 · Carnet », « Firefox · macOS · Web ». */
export function deviceWords(session: Pick<SessionView, 'device' | 'app'>): string {
  const app = isAppId(session.app) ? APPS[session.app].name : session.app === 'web' ? t('Web') : session.app;
  return [session.device, app].filter(Boolean).join(' · ');
}

/** A device's second line: « Cet appareil », or when it was last seen. */
export function sessionMeta(session: SessionView, now: number): string {
  if (session.current) return t('This device');
  return t('Seen {when}', { when: formatRelative(session.lastSeenAt, now) });
}

/** A person's line in « Personnes »: their role, then what is special (disabled, a temporary password, never seen). */
export function personMeta(user: UserSummary, now: number): string {
  const parts = [`@${user.username}`, ROLE_NAMES[user.role]];
  if (user.disabled) parts.push(t('Disabled'));
  else if (user.mustChangePassword) parts.push(t('Temporary password'));
  else if (user.lastSeenAt !== null) parts.push(t('Seen {when}', { when: formatRelative(user.lastSeenAt, now) }));
  else parts.push(t('Never signed in'));
  return parts.join(' · ');
}

/** What « Personnes » says of itself, its « i ». */
export const PEOPLE_INFO = tx('Each person has their own data on this server, and shares what they choose. An admin adds people and runs the server; whoever runs commands on the server can do the same with `unlease users`.');

/** Said once a temporary password is made: who it is for, and that it shows once. */
export function temporaryPasswordLead(name: string): string {
  return t('Give it to {name}: they will choose their own at their first sign-in. It will not be shown again.', { name });
}
