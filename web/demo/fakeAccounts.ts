/**
 * The demo's people (`/api/auth/…`, `/api/users`), all made up: Camille, the server's first account
 * and its admin, signed in on the demo's browser, and the household beside her. Any password opens
 * any face; a person added gets a temporary password, as the server makes one.
 */
import { createId } from '@unlease/core/services/ids';
import type { AccountView, Profile, SessionView, UserSummary } from '@unlease/core/sync/accounts';

const DAY = 86_400_000;

type Writable<T> = { -readonly [K in keyof T]: T[K] };

interface DemoPerson extends Writable<Profile> {
  role: 'admin' | 'member';
  disabled: boolean;
  mustChangePassword: boolean;
  founding: boolean;
  createdAt: number;
  lastSeenAt: number | null;
  devices: number;
}

/** The demo browser's token: Camille's session. */
export const DEMO_TOKEN = 'demo-session-camille';

const started = Date.now();
const people: DemoPerson[] = [
  { id: '01a00000-0000-7000-8000-000000000001', username: 'camille', name: 'Camille Martin', color: 'green', role: 'admin', disabled: false, mustChangePassword: false, founding: true, createdAt: started - 400 * DAY, lastSeenAt: started, devices: 3 },
  { id: '01a00000-0000-7000-8000-000000000002', username: 'lea', name: 'Léa Martin', color: 'violet', role: 'member', disabled: false, mustChangePassword: false, founding: false, createdAt: started - 120 * DAY, lastSeenAt: started - 2 * 3_600_000, devices: 2 },
  { id: '01a00000-0000-7000-8000-000000000003', username: 'hugo', name: 'Hugo Martin', color: 'orange', role: 'member', disabled: false, mustChangePassword: false, founding: false, createdAt: started - 30 * DAY, lastSeenAt: started - 3 * DAY, devices: 1 },
];
let showProfiles = true;
let me = people[0]!;

const accountOf = (person: DemoPerson): AccountView => ({ id: person.id, username: person.username, name: person.name, color: person.color, role: person.role, mustChangePassword: false, serverKey: false });
const summaryOf = (person: DemoPerson): UserSummary => ({ ...person });

/** What the demo browser holds as its server: Camille signed in. */
export const demoAccount = (): AccountView => accountOf(people[0]!);

const sessions = (): SessionView[] => [
  { id: 's-this', device: 'Firefox · macOS', app: 'web', createdAt: started - 40 * DAY, lastSeenAt: started, current: true },
  { id: 's-pixel', device: 'Pixel 9', app: 'notes', createdAt: started - 200 * DAY, lastSeenAt: started - 20 * 60_000, current: false },
  { id: 's-pixel-agenda', device: 'Pixel 9', app: 'calendar', createdAt: started - 120 * DAY, lastSeenAt: started - 3 * 3_600_000, current: false },
];

function temporary(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('')).join('-');
}

const json = (value: unknown, status = 200): Response => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
const empty = (): Response => new Response(null, { status: 204 });

/** The demo's answer to an account route, or null when the path is not one. */
export function accountRoute(url: URL, method: string, body: Record<string, unknown> | null): Response | null {
  const path = url.pathname;
  if (path === '/api/auth/profiles') return json({ profiles: showProfiles ? people.filter(one => !one.disabled).map(({ id, username, name, color }) => ({ id, username, name, color })) : null, claim: false });
  if (path === '/api/auth/sessions' && method === 'POST') {
    const login = String(body?.user ?? '').toLowerCase();
    const person = people.find(one => one.username === login || one.id === login);
    if (!person || !String(body?.password ?? '')) return json({ error: 'Wrong name or password' }, 401);
    me = person;
    return json({ token: `demo-session-${person.username}`, account: { ...accountOf(person), mustChangePassword: person.mustChangePassword } });
  }
  if (path === '/api/auth/claim') return json({ error: 'This server’s first account is already made: sign in' }, 409);
  if (path === '/api/auth/me') {
    if (method === 'PUT') {
      if (typeof body?.name === 'string' && body.name.trim()) me.name = body.name.trim();
      if (typeof body?.color === 'string') me.color = body.color;
    }
    return json(accountOf(me));
  }
  if (path === '/api/auth/sibling') return json({ token: `demo-session-${me.username}-sibling`, account: accountOf(me) });
  if (path === '/api/auth/password') {
    me.mustChangePassword = false;
    return empty();
  }
  if (path === '/api/auth/password/check') return String(body?.password ?? '') ? empty() : json({ error: 'This is not your password' }, 401);
  if (path === '/api/auth/sessions' && method === 'GET') return json(sessions());
  if (path.startsWith('/api/auth/sessions/') && method === 'DELETE') return empty();
  if (path === '/api/users/settings') {
    if (method === 'PUT' && typeof body?.showProfiles === 'boolean') showProfiles = body.showProfiles;
    return json({ showProfiles });
  }
  if (path === '/api/users' && method === 'GET') {
    if (url.searchParams.has('directory') || me.role !== 'admin') return json(people.filter(one => !one.disabled).map(({ id, name, color }) => ({ id, name, color })));
    return json(people.map(summaryOf));
  }
  if (path === '/api/users' && method === 'POST') {
    const username = String(body?.username ?? '').toLowerCase();
    if (people.some(one => one.username === username)) return json({ error: 'This username is taken' }, 409);
    const person: DemoPerson = { id: createId(), username, name: String(body?.name ?? username), color: ['blue', 'red', 'sky', 'ochre'][people.length % 4]!, role: body?.role === 'admin' ? 'admin' : 'member', disabled: false, mustChangePassword: true, founding: false, createdAt: Date.now(), lastSeenAt: null, devices: 0 };
    people.push(person);
    return json({ user: summaryOf(person), temporaryPassword: temporary() }, 201);
  }
  const one = /^\/api\/users\/([^/]+)(\/password)?$/.exec(path);
  if (one) {
    const person = people.find(each => each.id === decodeURIComponent(one[1]!));
    if (!person) return json({ error: 'No such account' }, 404);
    if (one[2] && method === 'POST') {
      person.mustChangePassword = true;
      person.devices = 0;
      return json({ temporaryPassword: temporary() });
    }
    if (method === 'DELETE') {
      if (person.founding) return json({ error: 'The server’s first account cannot be deleted' }, 409);
      people.splice(people.indexOf(person), 1);
      return empty();
    }
    if (method === 'PUT') {
      if ((body?.role === 'member' || body?.disabled === true) && person.role === 'admin' && people.filter(each => each.role === 'admin' && !each.disabled).length <= 1) return json({ error: 'The server needs at least one admin' }, 409);
      if (body?.role === 'admin' || body?.role === 'member') person.role = body.role;
      if (typeof body?.disabled === 'boolean') person.disabled = body.disabled;
      if (typeof body?.name === 'string') person.name = body.name;
      return json(summaryOf(person));
    }
  }
  return null;
}

/** How many people the demo server holds, for the Administration's status. */
export const demoPeopleCount = (): number => people.length;
