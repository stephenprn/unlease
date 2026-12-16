/**
 * The demo's people (`/api/auth/…`, `/api/users`), all made up: Camille, the server's first account
 * and its admin, signed in on the demo's browser, and the household beside her. Any password opens
 * any face; a person added gets a temporary password, as the server makes one.
 */
import { createId } from '@unlease/core/services/ids';
import type { AccountView, Person, Profile, SessionView, UserSummary } from '@unlease/core/sync/accounts';
import { isShareRole, sharesTag, type ShareInfo, type ShareRole } from '@unlease/core/sync/sharing';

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

/** Léa's account: she shares a note and offers her calendar. */
export const DEMO_LEA_ID = '01a00000-0000-7000-8000-000000000002';
export const DEMO_HUGO_ID = '01a00000-0000-7000-8000-000000000003';

const started = Date.now();
const people: DemoPerson[] = [
  { id: '01a00000-0000-7000-8000-000000000001', username: 'camille', name: 'Camille Martin', color: 'green', role: 'admin', disabled: false, mustChangePassword: false, founding: true, createdAt: started - 400 * DAY, lastSeenAt: started, devices: 3 },
  { id: DEMO_LEA_ID, username: 'lea', name: 'Léa Martin', color: 'violet', role: 'member', disabled: false, mustChangePassword: false, founding: false, createdAt: started - 120 * DAY, lastSeenAt: started - 2 * 3_600_000, devices: 2 },
  { id: DEMO_HUGO_ID, username: 'hugo', name: 'Hugo Martin', color: 'orange', role: 'member', disabled: false, mustChangePassword: false, founding: false, createdAt: started - 30 * DAY, lastSeenAt: started - 3 * DAY, devices: 1 },
];
let showProfiles = true;
let me = people[0]!;

const accountOf = (person: DemoPerson): AccountView => ({ id: person.id, username: person.username, name: person.name, color: person.color, role: person.role, mustChangePassword: false, serverKey: false, founding: person.founding });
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
  // An even draw, as the server's `crypto.randomInt`: a byte past the alphabet's last whole multiple is drawn again.
  const limit = 256 - (256 % alphabet.length);
  const pick = (): string => {
    for (;;) {
      const byte = crypto.getRandomValues(new Uint8Array(1))[0]!;
      if (byte < limit) return alphabet[byte % alphabet.length]!;
    }
  };
  return Array.from({ length: 4 }, () => Array.from({ length: 4 }, pick).join('')).join('-');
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

// ---- sharing: what Camille shares, and what the household shares with her ----

const personOf = (person: DemoPerson): Person => ({ id: person.id, name: person.name, color: person.color });

interface DemoShare {
  readonly id: string;
  readonly root: { readonly type: string; readonly id: string };
  readonly owner: string;
  members: { userId: string; role: ShareRole }[];
}

const shares: DemoShare[] = [];

/** A share as the demo seeds it: `owner` shares `root` with `with` (usernames). */
export function seedShare(root: { type: string; id: string }, owner: string, members: readonly { readonly username: string; readonly role: ShareRole }[]): void {
  const from = people.find(one => one.username === owner)!;
  shares.push({ id: createId(), root, owner: from.id, members: members.map(member => ({ userId: people.find(one => one.username === member.username)!.id, role: member.role })) });
}

function infoOf(share: DemoShare): ShareInfo | null {
  const owner = people.find(one => one.id === share.owner);
  if (!owner) return null;
  const members = share.members.flatMap(member => {
    const person = people.find(one => one.id === member.userId);
    return person ? [{ person: personOf(person), role: member.role }] : [];
  });
  const mine = share.members.find(member => member.userId === me.id);
  return { id: share.id, root: share.root, owner: personOf(owner), members, role: share.owner === me.id ? 'owner' : (mine?.role ?? 'viewer') };
}

/** The shares the demo's person is in, and their tag, for the sync's answer. */
export function demoShares(): { readonly shares: ShareInfo[]; readonly tag: string } {
  const list = shares.filter(share => share.owner === me.id || share.members.some(member => member.userId === me.id)).flatMap(share => infoOf(share) ?? []);
  return { shares: list, tag: sharesTag(list) };
}

/** `/api/shares…`, or null when the path is not one. */
export function shareRoute(url: URL, method: string, body: Record<string, unknown> | null): Response | null {
  if (!url.pathname.startsWith('/api/shares')) return null;
  const members = Array.isArray(body?.members) ? (body.members as { userId?: unknown; role?: unknown }[]).flatMap(raw => (typeof raw.userId === 'string' && isShareRole(raw.role) ? [{ userId: raw.userId, role: raw.role }] : [])) : null;
  if (url.pathname === '/api/shares' && method === 'POST') {
    if (typeof body?.rootType !== 'string' || typeof body.rootId !== 'string' || !members) return json({ error: 'Invalid request' }, 400);
    const root = { type: body.rootType, id: body.rootId };
    let share = shares.find(one => one.owner === me.id && one.root.type === root.type && one.root.id === root.id);
    if (!share) {
      share = { id: createId(), root, owner: me.id, members: [] };
      shares.push(share);
    }
    share.members = members;
    return json(infoOf(share));
  }
  const one = /^\/api\/shares\/([^/]+)(\/leave)?$/.exec(url.pathname);
  const share = one ? shares.find(each => each.id === decodeURIComponent(one[1]!)) : undefined;
  if (!one || !share) return json({ error: 'No such share' }, 404);
  if (one[2]) {
    share.members = share.members.filter(member => member.userId !== me.id);
    return empty();
  }
  if (method === 'DELETE') {
    shares.splice(shares.indexOf(share), 1);
    return empty();
  }
  if (method === 'PUT' && members) {
    share.members = members;
    return json(infoOf(share));
  }
  return null;
}
