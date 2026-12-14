/**
 * Sharing across people's worlds (`core/sync/sharing.ts` says what it is). A person's sync is their
 * own world's exchange, plus, for each share they are a member of, what changed in it in its owner's
 * world: the shared record and everything under it (its world's `parents`), the shared record carrying
 * the member's own values of its `personal` fields (`share_views`) instead of the owner's.
 *
 * Their pushes are routed record by record:
 * - a record of their own world, or a new one under nothing shared, goes to their world;
 * - a record in a share, or a new one under a record in a share, goes to the owner's world, an editor's;
 *   a viewer's edit is refused and undone (`SyncService.reassert`), a viewer's new record forgotten;
 * - on the shared record itself, the personal fields go to the member's view, the others as above;
 *   a member putting it in their bin (`leaveOn`) leaves the share instead;
 * - a move across worlds (out of a share, or into one) is refused: its container field is undone.
 *
 * What a member's devices were sent is noted (`share_sent`): what leaves the share, or the whole
 * share once left or lost, is forgotten on them (`forget`).
 */
import { MAX_PULL, type SyncRequest, type SyncResponse } from '@unlease/core/sync/protocol';
import { mergeRecord, type Fields, type SyncRecord } from '@unlease/core/sync/record';
import { parentField, parentOf, shareSpec, type RecordRef } from '@unlease/core/sync/schema';
import { sharesTag, type ShareInfo, type ShareRole } from '@unlease/core/sync/sharing';
import type { Hlc } from '@unlease/core/sync/hlc';
import { personOf, type AccountStore, type UserRow } from '../accounts/store';
import { filesInUse } from '../apps/hooks';
import { transaction } from '../db/database';
import { log } from '../log';
import { ChangeNotifier } from '../sync/notifier';
import type { StoredRecord } from '../sync/records';
import type { World } from '../worlds/world';
import type { Worlds } from '../worlds/worlds';
import type { ShareRow, ShareStore } from './store';

const keyOf = (ref: RecordRef): string => `${ref.type}:${ref.id}`;
/** An id a device minted (`createId`, a UUID): never one of the fixed ids every person's data holds. */
const MINTED_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const refOf = (key: string): RecordRef => {
  const at = key.indexOf(':');
  return { type: key.slice(0, at), id: key.slice(at + 1) };
};

/** A share as one member's push and pull see it. */
interface Joined {
  readonly share: ShareRow;
  readonly role: ShareRole;
  readonly world: World;
  readonly rootKey: string;
  /** The keys under the shared record, read once per exchange, grown by what this push adds. */
  readonly keys: Set<string>;
}

/** Where a pushed record goes. */
interface Routed {
  readonly own: SyncRecord[];
  readonly owners: Map<string, { readonly joined: Joined; readonly records: SyncRecord[] }>;
  /** Dropped: the device forgets them (a viewer's new record, an edit of what left a share). */
  readonly forget: RecordRef[];
  /** Refused on a record of a share: the device forgets its copy and is sent the record again. */
  readonly resend: { readonly one: Joined; readonly ref: RecordRef }[];
}

const EMPTY_ROUTE: Routed = { own: [], owners: new Map(), forget: [], resend: [] };

/** Nothing worth answering a waiting device for: no record, nothing to forget, no change of its shares. */
const isQuiet = (answer: SyncResponse): boolean => answer.records.length === 0 && !answer.forget?.length && answer.shares === undefined;

export interface SharingOptions {
  readonly accounts: AccountStore;
  readonly worlds: Worlds;
  readonly store: ShareStore;
  readonly now?: () => number;
}

export class Sharing {
  /** Wakes the long polls of people whose shares changed (made, joined, left). */
  readonly changes = new ChangeNotifier();

  constructor(private readonly options: SharingOptions) {}

  // ---- shares as devices know them ----

  /** Every share `user` is in, as their devices know it. */
  infosFor(user: UserRow): ShareInfo[] {
    const { store } = this.options;
    const owned = store.owned(user.id).map(share => this.info(share, 'owner'));
    const joined = store.joined(user.id).flatMap(share => {
      const member = store.member(share.id, user.id);
      return member ? [this.info(share, member.role)] : [];
    });
    return [...owned, ...joined].filter((info): info is ShareInfo => info !== null);
  }

  info(share: ShareRow, role: ShareInfo['role']): ShareInfo | null {
    const { accounts, store } = this.options;
    const owner = accounts.get(share.owner);
    if (!owner) return null;
    const members = store.members(share.id).flatMap(member => {
      const person = accounts.get(member.userId);
      return person ? [{ person: personOf(person), role: member.role }] : [];
    });
    return { id: share.id, root: share.root, owner: personOf(owner), members, role };
  }

  private joinedOf(user: UserRow): Joined[] {
    const { accounts, store, worlds } = this.options;
    return store.joined(user.id).flatMap(share => {
      const member = store.member(share.id, user.id);
      const owner = accounts.get(share.owner);
      if (!member || !owner) return [];
      const world = worlds.of(owner);
      return [{ share, role: member.role, world, rootKey: keyOf(share.root), keys: world.records.subtree(share.root.type, share.root.id) }];
    });
  }

  // ---- the exchange ----

  /** `POST /api/sync` for a person: their world's exchange, with what they share in and out. */
  async exchange(user: UserRow, request: SyncRequest, signal?: AbortSignal): Promise<SyncResponse> {
    const { store } = this.options;
    const world = this.options.worlds.of(user);
    let joined = this.joinedOf(user);
    const speaks = request.shared !== undefined || request.sharesTag !== undefined;
    // Nothing shared, nothing pushed and a device that knows no share: the world's own exchange, as before sharing.
    if (request.records.length === 0 && joined.length === 0 && !speaks && store.owned(user.id).length === 0) return world.sync.exchange(request, signal);

    const routed = request.records.length > 0 ? this.route(user, world, joined, request) : EMPTY_ROUTE;
    const baseOf = new Map((request.bases ?? []).map(base => [keyOf(base), base]));
    for (const { joined: into, records } of routed.owners.values()) {
      const bases = records.flatMap(record => baseOf.get(keyOf(record)) ?? []);
      into.world.sync.push(records, bases, request.node);
    }
    const ownBases = routed.own.flatMap(record => baseOf.get(keyOf(record)) ?? []);
    const own = await world.sync.exchange({ ...request, records: routed.own, wait: 0, ...(ownBases.length > 0 ? { bases: ownBases } : {}) }, signal);
    // What the push changed (a record made under a share, a member gone) is read again once.
    if (request.records.length > 0) joined = this.joinedOf(user);

    let answer = this.withShares(user, own, joined, request, routed);
    const wait = request.wait ?? 0;
    if (request.records.length === 0 && wait > 0 && isQuiet(answer)) {
      const until = performance.now() + wait;
      for (;;) {
        // Woken by a change in the person's world, in a world they share in, or in their shares; the
        // waiters the others registered are released as soon as one answers.
        const release = new AbortController();
        const onAbort = (): void => release.abort();
        signal?.addEventListener('abort', onAbort, { once: true });
        const watched = [world.notifier, this.changes, ...new Set(joined.map(one => one.world.notifier))];
        const left = Math.max(0, until - performance.now());
        await Promise.race(watched.map(notifier => notifier.wait(left, release.signal)));
        release.abort();
        signal?.removeEventListener('abort', onAbort);
        joined = this.joinedOf(user);
        const pulled = world.sync.pull(own.cursor, request.types);
        answer = this.withShares(user, { ...own, ...pulled }, joined, request, EMPTY_ROUTE);
        if (!isQuiet(answer) || signal?.aborted || world.notifier.isClosed || performance.now() >= until) break;
      }
    }
    return answer;
  }

  /** The world's answer with each share's news, the shares when they changed, and what to forget. */
  private withShares(user: UserRow, own: SyncResponse, joined: readonly Joined[], request: SyncRequest, routed: Pick<Routed, 'forget' | 'resend'>): SyncResponse {
    const { store } = this.options;
    const records: SyncRecord[] = [...own.records];
    // What leaves this device because it left a share, or a share was left: never what another share still holds.
    const left: RecordRef[] = [];
    const cursors: Record<string, number> = {};
    let more = own.more;
    const types = request.types ? new Set(request.types) : null;
    // Only a device that keeps share cursors (`shared`, even empty) is sent shares: one that does not would get them whole at every sync.
    const feeds = request.shared !== undefined ? joined : [];
    for (const one of feeds) {
      const pulled = this.pullShare(user, one, request.shared?.[one.share.id] ?? 0);
      for (const record of pulled.records) if (!types || types.has(record.type)) records.push(record);
      left.push(...pulled.forget);
      cursors[one.share.id] = pulled.cursor;
      more ||= pulled.more;
    }
    // A share the device holds that this person is no longer in (left, removed, unshared): forgotten whole.
    for (const id of Object.keys(request.shared ?? {})) {
      if (cursors[id] !== undefined) continue;
      for (const key of store.sent(id, user.id).keys()) left.push(refOf(key));
    }
    const reachable = (ref: RecordRef): boolean => joined.some(one => one.keys.has(keyOf(ref)));
    const forget: RecordRef[] = [...routed.forget, ...left.filter(ref => !reachable(ref))];
    // A refused edit: the device drops its copy, and takes the record again as it stands.
    for (const { one, ref } of routed.resend) {
      const still = joined.find(each => each.share.id === one.share.id);
      const record = still?.keys.has(keyOf(ref)) ? still.world.records.get(ref.type, ref.id) : undefined;
      forget.push(ref);
      if (record && still && (!types || types.has(record.type))) records.push(keyOf(ref) === still.rootKey ? this.asMember(record, still.share, store.view(still.share.id, user.id)) : bare(record));
    }
    const infos = this.infosFor(user);
    const tag = sharesTag(infos);
    return {
      ...own,
      records,
      more,
      ...(feeds.length > 0 ? { sharedCursors: cursors } : {}),
      ...(tag !== request.sharesTag ? { shares: infos, sharesTag: tag } : {}),
      ...(forget.length > 0 ? { forget: dedupe(forget) } : {}),
    };
  }

  /**
   * What changed in one share after `since`, the member's own values on its shared record. The
   * cursor is the sequence of the last thing sent, never the owner's head: what the owner writes
   * elsewhere neither wakes the member's devices nor shows in their cursor.
   */
  private pullShare(user: UserRow, one: Joined, since: number): { readonly records: SyncRecord[]; readonly cursor: number; readonly more: boolean; readonly forget: RecordRef[] } {
    const { store } = this.options;
    const { world, share } = one;
    const head = world.records.maxSeq();
    // A cursor past the owner's head counts another dataset (a restore): the share is sent again.
    const from = since > head ? 0 : since;
    const rows = world.records.sinceAmong(from, one.keys, MAX_PULL + 1);
    const more = rows.length > MAX_PULL;
    const page = rows.slice(0, MAX_PULL);
    const view = store.view(share.id, user.id);
    const records: SyncRecord[] = page.map(row => (keyOf(row) === one.rootKey ? this.asMember(row, share, view) : bare(row)));
    let cursor = page.length > 0 ? Math.max(from, page[page.length - 1]!.seq) : from;
    // The member's own values changed: the shared record again, with them, whatever else this page holds.
    if (view && view.seq > from) {
      if (!page.some(row => keyOf(row) === one.rootKey)) {
        const root = world.records.get(share.root.type, share.root.id);
        if (root) records.push(this.asMember(root, share, view));
      }
      // Past the view once everything before it went too (a page cut short comes back for the rest).
      if (!more) cursor = Math.max(cursor, view.seq);
    }
    transaction(store.db, () => {
      store.markSent(share.id, user.id, records.map(keyOf));
      const sent = store.sent(share.id, user.id);
      const gone = [...sent].filter(([key, goneSeq]) => goneSeq === null && !one.keys.has(key)).map(([key]) => key);
      if (gone.length > 0) store.markGone(share.id, user.id, gone, Math.max(head, 1));
    });
    const forget: RecordRef[] = [];
    for (const [key, goneSeq] of store.sent(share.id, user.id)) {
      if (goneSeq === null || goneSeq <= from) continue;
      forget.push(refOf(key));
      if (!more) cursor = Math.max(cursor, goneSeq);
    }
    return { records, cursor, more, forget };
  }

  /** The shared record as a member sees it: the owner's values, but the member's own in the personal fields. */
  private asMember(record: StoredRecord, share: ShareRow, view: { fields: Fields; clocks: Record<string, Hlc> } | undefined): SyncRecord {
    const personal = shareSpec(share.root.type)?.personal ?? [];
    const fields: Fields = {};
    const clocks: Record<string, Hlc> = {};
    for (const [field, value] of Object.entries(record.fields)) {
      if (personal.includes(field)) continue;
      fields[field] = value;
      if (record.clocks[field]) clocks[field] = record.clocks[field]!;
    }
    for (const [field, value] of Object.entries(view?.fields ?? {})) {
      if (!personal.includes(field) || !view?.clocks[field]) continue;
      fields[field] = value;
      clocks[field] = view.clocks[field]!;
    }
    return { type: record.type, id: record.id, fields, clocks };
  }

  // ---- routing a push ----

  private route(user: UserRow, world: World, joined: readonly Joined[], request: SyncRequest): Routed {
    const { store } = this.options;
    const routed: Routed = { own: [], owners: new Map(), forget: [], resend: [] };
    const send = (one: Joined, record: SyncRecord): void => {
      const entry = routed.owners.get(one.share.id) ?? { joined: one, records: [] };
      entry.records.push(record);
      routed.owners.set(one.share.id, entry);
    };
    // One record per key: two copies of one record in a push are one write (a second copy could
    // otherwise say another container than the one the first was placed by).
    const incoming = new Map<string, SyncRecord>();
    for (const record of request.records) {
      const key = keyOf(record);
      const before = incoming.get(key);
      incoming.set(key, before ? mergeRecord(before, record).record : record);
    }
    // A member putting the shared record in their bin leaves it, whatever else the push carries: what
    // came with it (its tasks binned with a list, its blocks with a page) never reaches the owner's.
    const leaving = new Set(
      joined
        .filter(one => {
          const spec = shareSpec(one.share.root.type);
          const root = incoming.get(one.rootKey);
          return spec && root && spec.leaveOn.some(field => root.fields[field] !== null && root.fields[field] !== undefined && typeof root.clocks[field] === 'string');
        })
        .map(one => one.share.id),
    );
    const inShare = (key: string): Joined | undefined => joined.find(one => one.keys.has(key));
    let waiting = [...incoming.values()];
    // New records under new records of the same push wait for their container to be placed.
    for (let pass = 0; pass < 8 && waiting.length > 0; pass += 1) {
      const next: SyncRecord[] = [];
      for (const record of waiting) {
        const key = keyOf(record);
        const ref = { type: record.type, id: record.id };
        const mine = world.records.get(record.type, record.id);
        if (mine) {
          // One's own record: never moved under what someone else shares (the container is undone).
          routed.own.push(this.keepContainer(record, mine, parent => parent === null || !inShare(parent), field => world.sync.reassert(record.type, record.id, [field], [record.clocks[field]])));
          continue;
        }
        const one = inShare(key);
        if (one && leaving.has(one.share.id) && key !== one.rootKey) {
          routed.forget.push(ref);
          continue;
        }
        if (one) {
          this.intoShare(user, one, record, send, routed);
          continue;
        }
        // Something this person was once sent of a share and no longer reaches (moved out of it, the
        // share left or ended): an edit of it arriving late is dropped, never kept as a stray of their own.
        if (store.wasSent(user.id, key)) {
          routed.forget.push(ref);
          continue;
        }
        const parent = parentOf(record.type, record.fields);
        const parentKey = parent ? keyOf(parent) : null;
        const under = parentKey ? inShare(parentKey) : undefined;
        if (under) {
          // A new record under what is shared goes to its owner's world, an editor's; never onto a
          // record the owner already holds outside the share.
          if (under.role === 'viewer' || leaving.has(under.share.id) || under.world.records.get(record.type, record.id)) routed.forget.push(ref);
          else {
            under.keys.add(key);
            send(under, record);
          }
          continue;
        }
        if (parentKey && incoming.has(parentKey) && pass < 7) {
          next.push(record);
          continue;
        }
        routed.own.push(record);
      }
      waiting = next;
    }
    return routed;
  }

  /**
   * A push to a record of a share: the member's own values to their view, the rest to its owner's
   * world for an editor; a viewer's refused (their device drops its copy and takes the record
   * again); the shared record put in the member's bin means leaving.
   */
  private intoShare(user: UserRow, one: Joined, record: SyncRecord, send: (one: Joined, record: SyncRecord) => void, routed: Routed): void {
    const { store } = this.options;
    const ref = { type: record.type, id: record.id };
    const isRoot = keyOf(record) === one.rootKey;
    const spec = shareSpec(one.share.root.type);
    const personal = isRoot ? (spec?.personal ?? []) : [];
    if (isRoot && spec && spec.leaveOn.some(field => record.fields[field] !== null && record.fields[field] !== undefined && typeof record.clocks[field] === 'string')) {
      // Put in the bin by a member: they leave it, and their devices forget it; the owner's stays.
      this.adopt(one.share);
      store.dropMember(one.share.id, user.id);
      for (const key of store.sent(one.share.id, user.id).keys()) routed.forget.push(refOf(key));
      this.changes.notify();
      log.info('a member left a share', { share: one.share.id, user: user.username });
      return;
    }
    const mine: Fields = {};
    const mineClocks: Record<string, Hlc> = {};
    const theirs: Fields = {};
    const theirsClocks: Record<string, Hlc> = {};
    for (const [field, value] of Object.entries(record.fields)) {
      const clock = record.clocks[field];
      if (!clock) continue;
      if (personal.includes(field)) {
        mine[field] = value;
        mineClocks[field] = clock;
      } else {
        theirs[field] = value;
        theirsClocks[field] = clock;
      }
    }
    if (Object.keys(mine).length > 0) this.mergeView(user, one, mine, mineClocks);
    if (Object.keys(theirs).length === 0) return;
    if (one.role === 'viewer') {
      // A record goes whole when one field of it changed (their pin): only a field they really
      // changed, of those that are not theirs, is a refusal.
      const stored = one.world.records.get(record.type, record.id);
      const changed = Object.keys(theirs).some(field => JSON.stringify(stored?.fields[field] ?? null) !== JSON.stringify(theirs[field] ?? null) && (stored?.clocks[field] ?? '') < theirsClocks[field]!);
      if (changed) routed.resend.push({ one, ref });
      return;
    }
    // Never moved out of the share (into the owner's other records, or another share's): the container stays.
    const kept = this.keepContainer({ type: record.type, id: record.id, fields: theirs, clocks: theirsClocks }, one.world.records.get(record.type, record.id), parent => parent !== null && one.keys.has(parent), () => routed.resend.push({ one, ref }));
    // Never made into something that could not be shared (an event handed to a subscription, which the server would then delete).
    if (isRoot && spec?.eligible && !spec.eligible({ ...one.world.records.get(record.type, record.id)?.fields, ...kept.fields })) {
      routed.resend.push({ one, ref });
      return;
    }
    if (Object.keys(kept.clocks).length > 0) send(one, kept);
  }

  /**
   * A pushed record's container changed to one `allowed` refuses (across people's data): that field
   * is dropped from the push and `refused` told (to undo it on the device), the rest goes through.
   */
  private keepContainer(record: SyncRecord, current: SyncRecord | undefined, allowed: (parentKey: string | null) => boolean, refused: (field: string) => void): SyncRecord {
    const field = parentField(record.type);
    if (!field || !Object.hasOwn(record.fields, field)) return record;
    const parent = parentOf(record.type, { ...current?.fields, ...record.fields });
    const before = current ? parentOf(record.type, current.fields) : null;
    const parentKey = parent ? keyOf(parent) : null;
    if ((current && parentKey === (before ? keyOf(before) : null)) || allowed(parentKey)) return record;
    refused(field);
    const fields = { ...record.fields };
    const clocks = { ...record.clocks };
    delete fields[field];
    delete clocks[field];
    return { ...record, fields, clocks };
  }

  /** A member's own values on a shared record, merged field by field (the later clock wins), under a new sequence of the owner's world. */
  private mergeView(user: UserRow, one: Joined, fields: Fields, clocks: Record<string, Hlc>): void {
    const { store } = this.options;
    const view = store.view(one.share.id, user.id) ?? { fields: {}, clocks: {}, seq: 0 };
    let changed = false;
    const next = { fields: { ...view.fields }, clocks: { ...view.clocks } as Record<string, Hlc> };
    for (const [field, value] of Object.entries(fields)) {
      const clock = clocks[field]!;
      const known = next.clocks[field];
      if (known !== undefined && known >= clock) continue;
      next.fields[field] = value;
      next.clocks[field] = clock;
      changed = true;
    }
    if (!changed) return;
    store.putView(one.share.id, user.id, { ...next, seq: one.world.records.nextSeq() });
    // The member's other devices hear of it: they wait on the owner's world.
    one.world.notifier.notify();
  }

  // ---- the files of what is shared ----

  private readonly files = new Map<string, { readonly seq: number; readonly ids: ReadonlySet<string> }>();

  /**
   * Whether `user` may read a file of `ownerId`'s: when a share they are both in (as its owner or a
   * member) holds a record that names it. Each share's files are read once per change of its
   * owner's world.
   */
  canRead(user: UserRow, blobId: string, ownerId: string): boolean {
    const { store } = this.options;
    for (const share of [...store.owned(user.id), ...store.joined(user.id)]) {
      const people = [share.owner, ...store.members(share.id).map(member => member.userId)];
      if (!people.includes(ownerId) || !people.includes(user.id)) continue;
      if (this.filesOf(share)?.has(blobId)) return true;
    }
    return false;
  }

  /** The files a share's own records name (never its owner's other files, nor their pages' past versions), read once per change of the owner's world. */
  private filesOf(share: ShareRow): ReadonlySet<string> | null {
    const { accounts, worlds } = this.options;
    const owner = accounts.get(share.owner);
    if (!owner) return null;
    const world = worlds.of(owner);
    const seq = world.records.maxSeq();
    let known = this.files.get(share.id);
    if (!known || known.seq !== seq) {
      const keys = world.records.subtree(share.root.type, share.root.id);
      known = { seq, ids: filesInUse(world.suite.apps, world.records.sinceAmong(0, keys, Number.MAX_SAFE_INTEGER), undefined, true) };
      this.files.set(share.id, known);
      if (this.files.size > 500) this.files.delete(this.files.keys().next().value!);
    }
    return known.ids;
  }

  /**
   * Whether `user` may send a file under this id: not one a record shared with them to view already
   * names (its owner's upload still on its way), which they could otherwise fill with their own bytes.
   */
  mayUpload(user: UserRow, blobId: string): boolean {
    const { store } = this.options;
    for (const share of store.joined(user.id)) {
      if (store.member(share.id, user.id)?.role === 'viewer' && this.filesOf(share)?.has(blobId)) return false;
    }
    return true;
  }

  /**
   * A share's files become its owner's: what a member added to the shared note, page or event is
   * part of it, and stays readable by its owner (and by who it is still shared with) once that
   * member leaves, is removed, or the share ends.
   */
  private adopt(share: ShareRow): void {
    const { accounts, worlds } = this.options;
    const owner = accounts.get(share.owner);
    const files = this.filesOf(share);
    if (!owner || !files) return;
    const blobs = worlds.of(owner).blobs;
    for (const id of files) {
      const held = blobs.ownerOf(id);
      if (held !== null && held !== owner.id && blobs.get(id)) blobs.assign(id, owner.id);
    }
  }

  // ---- sharing and unsharing ----

  /**
   * Shares `root` (one of `owner`'s records) with `members`, or changes with whom: a member added
   * starts with the type's fresh values in the personal fields and the owner's in the others; one
   * removed forgets it on their devices.
   */
  share(owner: UserRow, root: RecordRef, members: readonly { readonly userId: string; readonly role: ShareRole }[]): ShareRow {
    const { store, worlds, accounts } = this.options;
    const world = worlds.of(owner);
    const record = world.records.get(root.type, root.id);
    const spec = shareSpec(root.type);
    if (!record || !spec) throw new SharingError('Nothing to share here', 404);
    if (spec.eligible && !spec.eligible(record.fields)) throw new SharingError('This cannot be shared', 400);
    if (typeof record.fields.deletedAt === 'number') throw new SharingError('Nothing to share here', 404);
    // Only what a device minted (a UUID): an id every person's data holds (« Non classé », the default
    // list, a starter collection) would name the member's own record as well as the owner's.
    if (!MINTED_ID.test(root.id)) throw new SharingError('This cannot be shared', 400);
    // Shares never nest: what lies inside a share is shared with it, and nothing shared sits inside another.
    const under = world.records.subtree(root.type, root.id);
    for (const other of store.owned(owner.id)) {
      if (keyOf(other.root) === keyOf(root)) continue;
      if (world.records.subtree(other.root.type, other.root.id).has(keyOf(root))) throw new SharingError('It is shared already, with what holds it', 409);
      if (under.has(keyOf(other.root))) throw new SharingError('Something inside it is already shared: stop sharing that first', 409);
    }
    for (const member of members) {
      const person = accounts.get(member.userId);
      if (!person || person.disabled || person.id === owner.id) throw new SharingError('No such person', 400);
    }
    const share = transaction(store.db, () => {
      const existing = store.byRoot(owner.id, root) ?? store.create(owner.id, root);
      const wanted = new Map(members.map(member => [member.userId, member.role]));
      // What a member added stays the shared record's, its owner's, whoever goes.
      this.adopt(existing);
      for (const current of store.members(existing.id)) if (!wanted.has(current.userId)) store.dropMember(existing.id, current.userId);
      for (const [userId, role] of wanted) {
        const isNew = !store.member(existing.id, userId);
        store.putMember(existing.id, userId, role);
        if (isNew) this.freshView(existing, userId, record, world);
      }
      return existing;
    });
    if (store.members(share.id).length === 0) {
      store.remove(share.id);
      this.changes.notify();
      return share;
    }
    this.changes.notify();
    return share;
  }

  /** A new member's own values: the owner's, but the type's fresh ones (not pinned, in none of their labels). */
  private freshView(share: ShareRow, userId: string, record: StoredRecord, world: World): void {
    const spec = shareSpec(share.root.type);
    if (!spec) return;
    const fields: Fields = {};
    const clocks: Record<string, Hlc> = {};
    const stamp = world.clock.stampOver(Object.values(record.clocks));
    for (const field of spec.personal) {
      if (spec.fresh && Object.hasOwn(spec.fresh, field)) {
        fields[field] = spec.fresh[field];
        clocks[field] = stamp;
      } else if (Object.hasOwn(record.fields, field) && record.clocks[field]) {
        fields[field] = record.fields[field];
        clocks[field] = record.clocks[field]!;
      }
    }
    this.options.store.putView(share.id, userId, { fields, clocks, seq: world.records.nextSeq() });
  }

  /** No longer shared: its members' devices forget it. */
  unshare(owner: UserRow, shareId: string): void {
    const share = this.options.store.get(shareId);
    if (!share || share.owner !== owner.id) throw new SharingError('No such share', 404);
    this.adopt(share);
    this.options.store.remove(shareId);
    this.changes.notify();
  }

  /** A deleted person: what they shared ends, they leave the rest. */
  removePerson(userId: string): void {
    for (const share of this.options.store.joined(userId)) this.adopt(share);
    this.options.store.removePerson(userId);
    this.changes.notify();
  }

  /**
   * Hourly: shares whose shared record is gone for good end, and what was sent and has long left
   * is forgotten.
   */
  tidy(): number {
    const { store, accounts, worlds } = this.options;
    let ended = 0;
    for (const owner of accounts.all()) {
      const world = worlds.of(owner);
      for (const share of store.owned(owner.id)) {
        const root = world.records.get(share.root.type, share.root.id);
        if (root && typeof root.fields.deletedAt !== 'number') {
          // Hourly too: a member's upload is the shared record's owner's well before anyone leaves.
          this.adopt(share);
          continue;
        }
        store.remove(share.id);
        ended += 1;
      }
    }
    store.tidy();
    if (ended > 0) this.changes.notify();
    return ended;
  }

  /** A member leaves: their devices forget it. */
  leave(user: UserRow, shareId: string): void {
    const { store } = this.options;
    if (!store.member(shareId, user.id)) throw new SharingError('No such share', 404);
    const share = store.get(shareId);
    if (share) this.adopt(share);
    store.dropMember(shareId, user.id);
    this.changes.notify();
  }
}

export class SharingError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 409 = 400,
  ) {
    super(message);
  }
}

/** A stored record as it travels. */
const bare = (row: StoredRecord): SyncRecord => ({ type: row.type, id: row.id, fields: row.fields, clocks: row.clocks });

function dedupe(refs: readonly RecordRef[]): RecordRef[] {
  const seen = new Set<string>();
  return refs.filter(ref => {
    const key = keyOf(ref);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

