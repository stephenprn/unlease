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

/**
 * Only what a device minted (a UUID) is shared: an id every person's data holds (« Non classé », the
 * default list, a one-tap starter collection) would name the member's own record as well as the owner's.
 */
const MINTED_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether a record with this id may be shared: the server refuses any other, so the clients never offer it. */
export const isShareableId = (id: string): boolean => MINTED_ID.test(id);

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

/** A local write as an app makes it: a record's fields to set. */
export interface GuardedChange {
  readonly type: string;
  readonly id: string;
  readonly patch: Readonly<Record<string, unknown>>;
}

/**
 * What of a local write this device's person may make, before it is written (both clients' one
 * door, `writeLocal`): everything on their own records and on what they may edit; on what is shared
 * with them to view, only what each person keeps their own on the shared record (their pin, labels,
 * colour) and putting it away (which leaves it), nothing else and nothing under it. `purging` (a bin
 * emptied, data erased, something deleted for good) never reaches what someone else shared.
 *
 * Returns the patch to write (null: none of it), and the share that refused something.
 */
export function guardChange(
  change: GuardedChange,
  read: (type: string, id: string) => Pick<SyncRecord, 'fields'> | undefined,
  shares: readonly ShareInfo[],
  purging = false,
): { readonly patch: Readonly<Record<string, unknown>> | null; readonly refused: ShareInfo | null } {
  if (shares.length === 0) return { patch: change.patch, refused: null };
  // A record being made lies where its patch says; a kept one where it is, or where the patch moves it.
  const fields = { ...read(change.type, change.id)?.fields, ...change.patch };
  const share = shareOf(change, (type, id) => (type === change.type && id === change.id ? { fields } : read(type, id)), shares);
  if (!share || share.role === 'owner') return { patch: change.patch, refused: null };
  if (purging) return { patch: null, refused: share };
  if (share.role === 'editor') return { patch: change.patch, refused: null };
  const isRoot = share.root.type === change.type && share.root.id === change.id;
  if (!isRoot) return { patch: null, refused: share };
  const spec = shareSpec(change.type);
  const mine = new Set([...(spec?.personal ?? []), ...(spec?.leaveOn ?? [])]);
  const kept = Object.fromEntries(Object.entries(change.patch).filter(([field]) => mine.has(field)));
  const all = Object.keys(kept).length === Object.keys(change.patch).length;
  return { patch: Object.keys(kept).length > 0 ? kept : null, refused: all ? null : share };
}

/** The keys (`type:id`) of the records this device holds through shares it does not own: other people's, never re-sent wholesale nor erased from here. */
export function foreignKeys(records: Iterable<SyncRecord>, read: (type: string, id: string) => Pick<SyncRecord, 'fields'> | undefined, shares: readonly ShareInfo[]): Set<string> {
  const out = new Set<string>();
  const foreign = shares.filter(share => share.role !== 'owner');
  if (foreign.length === 0) return out;
  for (const record of records) if (shareOf(record, read, foreign)) out.add(`${record.type}:${record.id}`);
  return out;
}

/**
 * The shares a batch of local writes would leave: those of other people whose shared record itself
 * the batch puts away (its type's `leaveOn`: the bin, a deletion). Both clients ask before leaving
 * rather than write it: the person confirms « Quitter », and nothing of the batch touches the share.
 */
export function leftShares(changes: readonly GuardedChange[], shares: readonly ShareInfo[]): ShareInfo[] {
  const out: ShareInfo[] = [];
  for (const share of shares) {
    if (share.role === 'owner') continue;
    const fields = shareSpec(share.root.type)?.leaveOn ?? [];
    const leaves = changes.some(change => change.type === share.root.type && change.id === share.root.id && fields.some(field => change.patch[field] !== null && change.patch[field] !== undefined));
    if (leaves) out.push(share);
  }
  return out;
}
