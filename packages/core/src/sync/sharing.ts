/**
 * Sharing between the people of one server: a note or a collection, a task list, an event, a page
 * (a type that declares `share` in its schema) with everything under it (`parent`), shared by its
 * owner with others, each as an editor or a viewer. It stays in its owner's data; the others' devices
 * hold it beside their own, synced through the same `POST /api/sync`:
 *
 * - the request names, for each share the device holds, the server's sequence it has seen of it
 *   (`shared`), and the version of the shares it knows (`sharesTag`);
 * - the answer carries their new records among its own (`records`), each share's new sequence
 *   (`sharedCursors`), the shares when they changed (`shares`, `sharesTag`), and the records this
 *   device must drop without a trace (`forget`: a share it left or lost, a page moved out of one,
 *   an edit a viewer may not make).
 *
 * What each person keeps to themselves on what is shared (`ShareSpec.personal`: pinned, filed,
 * coloured…) is kept apart on the server, and each device receives its person's own values.
 *
 * `POST   /api/shares`            -> ShareInfo for `{ rootType, rootId, members: [{ userId, role }] }` (the owner)
 * `PUT    /api/shares/:id`        -> ShareInfo for `{ members }` (the owner)
 * `DELETE /api/shares/:id`        -> 204: no longer shared (the owner)
 * `POST   /api/shares/:id/leave`  -> 204: a member leaves it
 */
import type { Person } from './accounts';
import type { SyncRecord } from './record';
import { parentOf, shareSpec, type RecordRef } from './schema';

export const SHARE_ROLES = ['editor', 'viewer'] as const;
export type ShareRole = (typeof SHARE_ROLES)[number];

export function isShareRole(value: unknown): value is ShareRole {
  return value === 'editor' || value === 'viewer';
}

export interface ShareMember {
  readonly person: Person;
  readonly role: ShareRole;
}

/** A share as each of its people's devices know it. */
export interface ShareInfo {
  readonly id: string;
  /** What is shared: a record whose type declares `share`. */
  readonly root: RecordRef;
  readonly owner: Person;
  readonly members: readonly ShareMember[];
  /** This device's person: the owner, or one of the members with their role. */
  readonly role: 'owner' | ShareRole;
}

/** The most people one thing is shared with. */
export const MAX_SHARE_MEMBERS = 50;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function parsePerson(value: unknown): Person | null {
  if (!isObject(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return null;
  return { id: value.id, name: value.name, color: typeof value.color === 'string' ? value.color : 'grey' };
}

export function parseShare(value: unknown): ShareInfo | null {
  if (!isObject(value) || typeof value.id !== 'string' || !isObject(value.root)) return null;
  const root = value.root;
  const owner = parsePerson(value.owner);
  if (typeof root.type !== 'string' || typeof root.id !== 'string' || !owner) return null;
  const role = value.role === 'owner' || isShareRole(value.role) ? value.role : null;
  if (!role) return null;
  const members = Array.isArray(value.members)
    ? value.members.flatMap((raw): ShareMember[] => {
        const person = isObject(raw) ? parsePerson(raw.person) : null;
        return person && isObject(raw) && isShareRole(raw.role) ? [{ person, role: raw.role }] : [];
      })
    : [];
  return { id: value.id, root: { type: root.type, id: root.id }, owner, members, role };
}

export function parseShares(value: unknown): ShareInfo[] | null {
  if (!Array.isArray(value)) return null;
  return value.map(parseShare).filter((share): share is ShareInfo => share !== null);
}

/** A request's `shared`: share id -> sequence seen; undefined when absent, null when malformed. */
export function parseSharedCursors(value: unknown): Record<string, number> | undefined | null {
  if (value === undefined) return undefined;
  if (!isObject(value) || Array.isArray(value)) return null;
  const out: Record<string, number> = {};
  const entries = Object.entries(value);
  if (entries.length > 500) return null;
  for (const [id, cursor] of entries) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || typeof cursor !== 'number' || !Number.isSafeInteger(cursor) || cursor < 0) return null;
    out[id] = cursor;
  }
  return out;
}

export function parseForget(value: unknown): RecordRef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw): RecordRef[] => (isObject(raw) && typeof raw.type === 'string' && typeof raw.id === 'string' ? [{ type: raw.type, id: raw.id }] : []));
}

/** Whether a record can be shared as it stands. */
export function isShareable(type: string, fields: Readonly<Record<string, unknown>>): boolean {
  const spec = shareSpec(type);
  return spec !== undefined && (spec.eligible?.(fields) ?? true);
}

const keyOf = (ref: RecordRef): string => `${ref.type}:${ref.id}`;

/**
 * The share a record lies in, walking up its containers (`parent`) on this device's records: a
 * checklist line in a shared note, a block deep in a shared page. Null when none is shared.
 */
export function shareOf(record: RecordRef, read: (type: string, id: string) => Pick<SyncRecord, 'fields'> | undefined, shares: readonly ShareInfo[]): ShareInfo | null {
  if (shares.length === 0) return null;
  const byRoot = new Map(shares.map(share => [keyOf(share.root), share]));
  const seen = new Set<string>();
  let at: RecordRef | null = record;
  while (at && !seen.has(keyOf(at))) {
    const share = byRoot.get(keyOf(at));
    if (share) return share;
    seen.add(keyOf(at));
    const fields: Readonly<Record<string, unknown>> | undefined = read(at.type, at.id)?.fields;
    at = fields ? parentOf(at.type, fields) : null;
  }
  return null;
}

/** Whether this device's person may change what a share holds (its owner, or an editor). */
export const canEdit = (share: ShareInfo | null): boolean => share === null || share.role !== 'viewer';

/** A stable tag of a list of shares, for the device to say which it knows. */
export function sharesTag(shares: readonly ShareInfo[]): string {
  const text = JSON.stringify(shares.map(share => [share.id, share.role, share.root, share.owner, share.members]).sort());
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return hash.toString(36);
}
