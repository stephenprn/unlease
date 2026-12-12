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
import type { Fields, SyncRecord } from '@unlease/core/sync/record';
import { parentField, parentOf, shareSpec, type RecordRef } from '@unlease/core/sync/schema';
import { sharesTag, type ShareInfo, type ShareRole } from '@unlease/core/sync/sharing';
import type { Hlc } from '@unlease/core/sync/hlc';
import { personOf, type AccountStore, type UserRow } from '../accounts/store';
import { transaction } from '../db/database';
import { log } from '../log';
import { ChangeNotifier } from '../sync/notifier';
import type { StoredRecord } from '../sync/records';
import type { World } from '../worlds/world';
import type { Worlds } from '../worlds/worlds';
import type { ShareRow, ShareStore } from './store';

const keyOf = (ref: RecordRef): string => `${ref.type}:${ref.id}`;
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
  readonly forget: RecordRef[];
}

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
    const world = this.options.worlds.of(user);
    const joined = this.joinedOf(user);
    const owned = this.options.store.owned(user.id);
    // No share at all, and none held by the device: the world's own exchange, as before sharing.
    if (joined.length === 0 && owned.length === 0 && !request.shared && !request.sharesTag) return world.sync.exchange(request, signal);

    const routed: Routed = request.records.length > 0 && joined.length > 0 ? this.route(user, world, joined, request) : { own: [...request.records], owners: new Map(), forget: [] };
    const baseOf = new Map((request.bases ?? []).map(base => [keyOf(base), base]));
    for (const { joined: into, records } of routed.owners.values()) {
      const bases = records.flatMap(record => baseOf.get(keyOf(record)) ?? []);
      into.world.sync.push(records, bases, request.node);
    }
    const ownBases = routed.own.flatMap(record => baseOf.get(keyOf(record)) ?? []);
    const own = await world.sync.exchange({ ...request, records: routed.own, wait: 0, ...(ownBases.length > 0 ? { bases: ownBases } : {}) }, signal);

    let answer = this.withShares(user, own, this.joinedOf(user), request, routed.forget);
    const wait = request.wait ?? 0;
    if (request.records.length === 0 && wait > 0 && this.isEmpty(answer, request)) {
      const until = performance.now() + wait;
      for (;;) {
        const watched = [world.notifier, this.changes, ...new Set(this.joinedOf(user).map(one => one.world.notifier))];
        const left = Math.max(0, until - performance.now());
        // Woken by a change in the person's world, in a world they share in, or in their shares.
        await Promise.race(watched.map(notifier => notifier.wait(left, signal)));
        const pulled = world.sync.pull(own.cursor, request.types);
        answer = this.withShares(user, { ...own, ...pulled }, this.joinedOf(user), request, []);
        if (!this.isEmpty(answer, request) || signal?.aborted || world.notifier.isClosed || performance.now() >= until) break;
      }
    }
    return answer;
  }

  private isEmpty(answer: SyncResponse, request: SyncRequest): boolean {
    return answer.records.length === 0 && !answer.forget?.length && answer.shares === undefined && sameCursors(answer.sharedCursors, request.shared);
  }

  /** The world's answer with each share's news, the shares when they changed, and what to forget. */
  private withShares(user: UserRow, own: SyncResponse, joined: readonly Joined[], request: SyncRequest, refused: readonly RecordRef[]): SyncResponse {
    const { store } = this.options;
    const records: SyncRecord[] = [...own.records];
    const forget: RecordRef[] = [...refused];
    const cursors: Record<string, number> = {};
    let more = own.more;
    const types = request.types ? new Set(request.types) : null;
    // Only a device that keeps share cursors (`shared`, even empty) is sent shares: one that does not would get them whole at every sync.
    const feeds = request.shared !== undefined ? joined : [];
    for (const one of feeds) {
      const pulled = this.pullShare(user, one, request.shared?.[one.share.id] ?? 0);
      for (const record of pulled.records) if (!types || types.has(record.type)) records.push(record);
      forget.push(...pulled.forget);
      cursors[one.share.id] = pulled.cursor;
      more ||= pulled.more;
    }
    // A share the device holds that this person is no longer in (left, removed, unshared): forgotten whole.
    for (const id of Object.keys(request.shared ?? {})) {
      if (cursors[id] !== undefined) continue;
      for (const key of store.sent(id, user.id).keys()) forget.push(refOf(key));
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

  /** What changed in one share after `since` (its owner's sequence), the member's own values on its shared record. */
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
    // The member's own values changed with nothing else: the shared record again, with them.
    if (!more && view && view.seq > from && !page.some(row => keyOf(row) === one.rootKey)) {
      const root = world.records.get(share.root.type, share.root.id);
      if (root) records.push(this.asMember(root, share, view));
    }
    const cursor = more ? page[page.length - 1]!.seq : Math.max(from, head);
    transaction(store.db, () => {
      store.markSent(share.id, user.id, records.map(keyOf));
      const sent = store.sent(share.id, user.id);
      const gone = [...sent].filter(([key, goneSeq]) => goneSeq === null && !one.keys.has(key)).map(([key]) => key);
      if (gone.length > 0) store.markGone(share.id, user.id, gone, Math.max(head, 1));
    });
    const forget = [...store.sent(share.id, user.id)].filter(([, goneSeq]) => goneSeq !== null && goneSeq > from).map(([key]) => refOf(key));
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
    const routed: Routed = { own: [], owners: new Map(), forget: [] };
    const send = (one: Joined, record: SyncRecord): void => {
      const entry = routed.owners.get(one.share.id) ?? { joined: one, records: [] };
      entry.records.push(record);
      routed.owners.set(one.share.id, entry);
    };
    // A member putting the shared record in their bin leaves it, whatever else the push carries: what
    // came with it (its tasks binned with a list, its blocks with a page) never reaches the owner's.
    const leaving = new Set(
      joined
        .filter(one => {
          const spec = shareSpec(one.share.root.type);
          const root = request.records.find(record => keyOf(record) === one.rootKey);
          return spec && root && spec.leaveOn.some(field => root.fields[field] !== null && root.fields[field] !== undefined && typeof root.clocks[field] === 'string');
        })
        .map(one => one.share.id),
    );
    const inShare = (key: string): Joined | undefined => joined.find(one => one.keys.has(key));
    const pushedKeys = new Set(request.records.map(keyOf));
    let waiting = [...request.records];
    // New records under new records of the same push wait for their container to be placed.
    for (let pass = 0; pass < 8 && waiting.length > 0; pass += 1) {
      const next: SyncRecord[] = [];
      for (const record of waiting) {
        const key = keyOf(record);
        const mine = world.records.get(record.type, record.id);
        if (mine) {
          routed.own.push(this.keepContainer(world, record, mine, parent => parent === null || !inShare(parent)));
          continue;
        }
        const one = inShare(key);
        if (one && leaving.has(one.share.id) && key !== one.rootKey) {
          routed.forget.push({ type: record.type, id: record.id });
          continue;
        }
        if (one) {
          this.intoShare(user, one, record, send, routed);
          continue;
        }
        // Someone else's record outside what this person may reach (moved out of a share meanwhile): dropped here.
        if (joined.some(each => each.world.records.get(record.type, record.id))) {
          routed.forget.push({ type: record.type, id: record.id });
          continue;
        }
        const parent = parentOf(record.type, record.fields);
        const parentKey = parent ? keyOf(parent) : null;
        const under = parentKey ? inShare(parentKey) : undefined;
        if (under) {
          if (under.role === 'viewer' || leaving.has(under.share.id)) routed.forget.push({ type: record.type, id: record.id });
          else {
            under.keys.add(key);
            send(under, record);
          }
          continue;
        }
        if (parentKey && pushedKeys.has(parentKey) && pass < 7) {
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
   * world for an editor; a viewer's undone; the shared record put in the member's bin means leaving.
   */
  private intoShare(user: UserRow, one: Joined, record: SyncRecord, send: (one: Joined, record: SyncRecord) => void, routed: Routed): void {
    const { store } = this.options;
    const isRoot = keyOf(record) === one.rootKey;
    const spec = shareSpec(one.share.root.type);
    const personal = isRoot ? (spec?.personal ?? []) : [];
    if (isRoot && spec && spec.leaveOn.some(field => record.fields[field] !== null && record.fields[field] !== undefined && typeof record.clocks[field] === 'string')) {
      // Put in the bin by a member: they leave it, and their devices forget it; the owner's stays.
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
      one.world.sync.reassert(record.type, record.id, Object.keys(theirs), Object.values(theirsClocks));
      return;
    }
    const kept = this.keepContainer(one.world, { type: record.type, id: record.id, fields: theirs, clocks: theirsClocks }, one.world.records.get(record.type, record.id), parent => parent !== null && (one.keys.has(parent) || parent === one.rootKey));
    if (Object.keys(kept.clocks).length > 0) send(one, kept);
  }

  /**
   * A pushed record's container changed to one `allowed` refuses (across worlds): that field is
   * dropped from the push and undone on the devices, the rest goes through.
   */
  private keepContainer(world: World, record: SyncRecord, current: SyncRecord | undefined, allowed: (parentKey: string | null) => boolean): SyncRecord {
    const field = parentField(record.type);
    if (!field || !current || !Object.hasOwn(record.fields, field)) return record;
    const parent = parentOf(record.type, { ...current.fields, ...record.fields });
    const before = parentOf(record.type, current.fields);
    const parentKey = parent ? keyOf(parent) : null;
    if (parentKey === (before ? keyOf(before) : null) || allowed(parentKey)) return record;
    world.sync.reassert(record.type, record.id, [field], [record.clocks[field]]);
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
    // Something already inside another share of the owner's is shared with it.
    const containing = store.owned(owner.id).find(other => keyOf(other.root) !== keyOf(root) && world.records.subtree(other.root.type, other.root.id).has(keyOf(root)));
    if (containing) throw new SharingError('It is shared already, with what holds it', 409);
    for (const member of members) {
      const person = accounts.get(member.userId);
      if (!person || person.disabled || person.id === owner.id) throw new SharingError('No such person', 400);
    }
    const share = transaction(store.db, () => {
      const existing = store.byRoot(owner.id, root) ?? store.create(owner.id, root);
      const wanted = new Map(members.map(member => [member.userId, member.role]));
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
    this.options.store.remove(shareId);
    this.changes.notify();
  }

  /** A deleted person: what they shared ends, they leave the rest. */
  removePerson(userId: string): void {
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
        if (root && typeof root.fields.deletedAt !== 'number') continue;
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

function sameCursors(next: Readonly<Record<string, number>> | undefined, before: Readonly<Record<string, number>> | undefined): boolean {
  const a = next ?? {};
  const b = before ?? {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) if (a[key] !== b[key]) return false;
  return true;
}
