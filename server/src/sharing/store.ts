/**
 * The shares, in the platform's database: what each owner shares (`shares`: a record of theirs,
 * everything under it going with it), with whom and how (`share_members`), what each member keeps
 * to themselves on it (`share_views`: their own values of the type's `personal` fields, with their
 * clocks and the sequence, in the owner's world, at which they last changed), and what each member's
 * devices were sent of it (`share_sent`), so what leaves it is taken off them (`gone_seq`) and a share
 * left or lost is forgotten whole (`share_left`).
 */
import type { StatementSync } from 'node:sqlite';
import { createId } from '@unlease/core/services/ids';
import type { Clocks, Fields } from '@unlease/core/sync/record';
import type { RecordRef } from '@unlease/core/sync/schema';
import type { ShareRole } from '@unlease/core/sync/sharing';
import type { Database } from '../db/database';

const DAY = 86_400_000;
/** How long what a device was sent of a share is remembered once gone from it: a device offline longer resyncs its share whole. */
export const SENT_KEPT_DAYS = 60;

export interface ShareRow {
  readonly id: string;
  readonly owner: string;
  readonly root: RecordRef;
  readonly createdAt: number;
}

export interface MemberRow {
  readonly userId: string;
  readonly role: ShareRole;
  readonly addedAt: number;
}

/** A share as an archive keeps it. */
export interface ArchivedShare {
  readonly id: string;
  readonly owner: string;
  readonly root: RecordRef;
  readonly createdAt: number;
  readonly members: readonly { readonly userId: string; readonly role: ShareRole; readonly addedAt: number; readonly view?: { readonly fields: Fields; readonly clocks: Clocks } }[];
}

export interface ViewRow {
  readonly fields: Fields;
  readonly clocks: Clocks;
  readonly seq: number;
}

interface RawShare {
  id: string;
  owner: string;
  root_type: string;
  root_id: string;
  created_at: number;
}

const toShare = (row: RawShare): ShareRow => ({ id: row.id, owner: row.owner, root: { type: row.root_type, id: row.root_id }, createdAt: row.created_at });

export class ShareStore {
  private readonly q: Record<string, StatementSync>;
  private readonly now: () => number;

  constructor(
    readonly db: Database,
    now?: () => number,
  ) {
    this.now = now ?? Date.now;
    this.q = {
      byId: db.prepare('SELECT * FROM shares WHERE id = ?'),
      byRoot: db.prepare('SELECT * FROM shares WHERE owner = ? AND root_type = ? AND root_id = ?'),
      owned: db.prepare('SELECT * FROM shares WHERE owner = ? ORDER BY created_at'),
      joined: db.prepare('SELECT shares.* FROM shares JOIN share_members ON share_members.share_id = shares.id WHERE share_members.user_id = ? ORDER BY shares.created_at'),
      insert: db.prepare('INSERT INTO shares (id, owner, root_type, root_id, created_at) VALUES (?, ?, ?, ?, ?)'),
      remove: db.prepare('DELETE FROM shares WHERE id = ?'),
      members: db.prepare('SELECT user_id, role, added_at FROM share_members WHERE share_id = ? ORDER BY added_at, user_id'),
      member: db.prepare('SELECT user_id, role, added_at FROM share_members WHERE share_id = ? AND user_id = ?'),
      putMember: db.prepare('INSERT INTO share_members (share_id, user_id, role, added_at) VALUES (?, ?, ?, ?) ON CONFLICT (share_id, user_id) DO UPDATE SET role = excluded.role'),
      dropMember: db.prepare('DELETE FROM share_members WHERE share_id = ? AND user_id = ?'),
      view: db.prepare('SELECT fields, clocks, seq FROM share_views WHERE share_id = ? AND user_id = ?'),
      putView: db.prepare('INSERT INTO share_views (share_id, user_id, fields, clocks, seq) VALUES (?, ?, ?, ?, ?) ON CONFLICT (share_id, user_id) DO UPDATE SET fields = excluded.fields, clocks = excluded.clocks, seq = excluded.seq'),
      dropView: db.prepare('DELETE FROM share_views WHERE share_id = ? AND user_id = ?'),
      sent: db.prepare('SELECT key, gone_seq FROM share_sent WHERE share_id = ? AND user_id = ?'),
      putSent: db.prepare('INSERT INTO share_sent (share_id, user_id, key, gone_seq, gone_at) VALUES (?, ?, ?, NULL, NULL) ON CONFLICT (share_id, user_id, key) DO UPDATE SET gone_seq = NULL, gone_at = NULL'),
      goneSent: db.prepare('UPDATE share_sent SET gone_seq = ?, gone_at = ? WHERE share_id = ? AND user_id = ? AND key = ? AND gone_seq IS NULL'),
      putLeft: db.prepare('INSERT INTO share_left (share_id, user_id, left_at) VALUES (?, ?, ?) ON CONFLICT (share_id, user_id) DO UPDATE SET left_at = excluded.left_at'),
      dropLeft: db.prepare('DELETE FROM share_left WHERE share_id = ? AND user_id = ?'),
      left: db.prepare('SELECT 1 AS yes FROM share_left WHERE share_id = ? AND user_id = ?'),
      tidySent: db.prepare('DELETE FROM share_sent WHERE gone_at IS NOT NULL AND gone_at < ?'),
      tidyLeft: db.prepare('DELETE FROM share_left WHERE left_at < ?'),
      tidyLeftSent: db.prepare('DELETE FROM share_sent WHERE NOT EXISTS (SELECT 1 FROM share_members WHERE share_members.share_id = share_sent.share_id AND share_members.user_id = share_sent.user_id) AND NOT EXISTS (SELECT 1 FROM share_left WHERE share_left.share_id = share_sent.share_id AND share_left.user_id = share_sent.user_id)'),
      wasSent: db.prepare('SELECT 1 AS yes FROM share_sent WHERE user_id = ? AND key = ? LIMIT 1'),
      ofUser: db.prepare('SELECT * FROM shares WHERE owner = ?'),
      dropUserMemberships: db.prepare('DELETE FROM share_members WHERE user_id = ?'),
    };
  }

  get(id: string): ShareRow | undefined {
    const row = this.q.byId!.get(id) as RawShare | undefined;
    return row ? toShare(row) : undefined;
  }

  byRoot(owner: string, root: RecordRef): ShareRow | undefined {
    const row = this.q.byRoot!.get(owner, root.type, root.id) as RawShare | undefined;
    return row ? toShare(row) : undefined;
  }

  /** What `userId` shares. */
  owned(userId: string): ShareRow[] {
    return (this.q.owned!.all(userId) as unknown as RawShare[]).map(toShare);
  }

  /** What is shared with `userId`. */
  joined(userId: string): ShareRow[] {
    return (this.q.joined!.all(userId) as unknown as RawShare[]).map(toShare);
  }

  create(owner: string, root: RecordRef): ShareRow {
    const id = createId(this.now());
    this.q.insert!.run(id, owner, root.type, root.id, this.now());
    return this.get(id)!;
  }

  /** No longer shared: its members' devices forget it (`share_left`), their own values go. */
  remove(id: string): void {
    for (const member of this.members(id)) this.q.putLeft!.run(id, member.userId, this.now());
    this.q.remove!.run(id);
  }

  members(shareId: string): MemberRow[] {
    return (this.q.members!.all(shareId) as unknown as { user_id: string; role: ShareRole; added_at: number }[]).map(row => ({ userId: row.user_id, role: row.role, addedAt: row.added_at }));
  }

  member(shareId: string, userId: string): MemberRow | undefined {
    const row = this.q.member!.get(shareId, userId) as { user_id: string; role: ShareRole; added_at: number } | undefined;
    return row ? { userId: row.user_id, role: row.role, addedAt: row.added_at } : undefined;
  }

  putMember(shareId: string, userId: string, role: ShareRole): void {
    this.q.putMember!.run(shareId, userId, role, this.now());
    this.q.dropLeft!.run(shareId, userId);
  }

  /** A member gone (removed by the owner, or leaving): their devices forget the share, their own values go. */
  dropMember(shareId: string, userId: string): void {
    this.q.dropMember!.run(shareId, userId);
    this.q.dropView!.run(shareId, userId);
    this.q.putLeft!.run(shareId, userId, this.now());
  }

  /** Whether `userId` left (or lost) `shareId` lately: their devices still holding it are told to forget it. */
  hasLeft(shareId: string, userId: string): boolean {
    return this.q.left!.get(shareId, userId) !== undefined;
  }

  view(shareId: string, userId: string): ViewRow | undefined {
    const row = this.q.view!.get(shareId, userId) as { fields: string; clocks: string; seq: number } | undefined;
    return row ? { fields: JSON.parse(row.fields) as Fields, clocks: JSON.parse(row.clocks) as Clocks, seq: row.seq } : undefined;
  }

  putView(shareId: string, userId: string, view: ViewRow): void {
    this.q.putView!.run(shareId, userId, JSON.stringify(view.fields), JSON.stringify(view.clocks), view.seq);
  }

  /** What a member's devices were sent of a share: each key, and the owner's sequence at which it left the share (null: still in it). */
  sent(shareId: string, userId: string): Map<string, number | null> {
    const rows = this.q.sent!.all(shareId, userId) as unknown as { key: string; gone_seq: number | null }[];
    return new Map(rows.map(row => [row.key, row.gone_seq]));
  }

  /** Whether this person's devices were ever sent this record through a share (still in it or not). */
  wasSent(userId: string, key: string): boolean {
    return this.q.wasSent!.get(userId, key) !== undefined;
  }

  markSent(shareId: string, userId: string, keys: Iterable<string>): void {
    for (const key of keys) this.q.putSent!.run(shareId, userId, key);
  }

  markGone(shareId: string, userId: string, keys: Iterable<string>, seq: number): void {
    const at = this.now();
    for (const key of keys) this.q.goneSent!.run(seq, at, shareId, userId, key);
  }

  /** What was sent and has long left, and shares left long ago, are forgotten. */
  tidy(): void {
    const cutoff = this.now() - SENT_KEPT_DAYS * DAY;
    this.q.tidySent!.run(cutoff);
    this.q.tidyLeft!.run(cutoff);
    this.q.tidyLeftSent!.run();
  }

  /** Every share with its members and what each keeps to themselves, for an archive. */
  exportAll(): ArchivedShare[] {
    return (this.db.prepare('SELECT * FROM shares ORDER BY created_at').all() as unknown as RawShare[]).map(toShare).map(share => ({
      id: share.id,
      owner: share.owner,
      root: share.root,
      createdAt: share.createdAt,
      members: this.members(share.id).map(member => {
        const view = this.view(share.id, member.userId);
        return { userId: member.userId, role: member.role, addedAt: member.addedAt, ...(view ? { view: { fields: view.fields, clocks: view.clocks } } : {}) };
      }),
    }));
  }

  /**
   * The shares an archive holds, made again where this server lacks them (never changing one it has):
   * `known` says whether an account still exists, `seqOf` gives a member's values a sequence in the owner's world.
   */
  importAll(shares: readonly ArchivedShare[], known: (userId: string) => boolean, seqOf: (ownerId: string) => number): number {
    let made = 0;
    for (const share of shares) {
      if (!known(share.owner) || this.get(share.id) || this.byRoot(share.owner, share.root)) continue;
      this.q.insert!.run(share.id, share.owner, share.root.type, share.root.id, share.createdAt);
      for (const member of share.members) {
        if (!known(member.userId)) continue;
        this.q.putMember!.run(share.id, member.userId, member.role, member.addedAt);
        if (member.view) this.putView(share.id, member.userId, { fields: member.view.fields, clocks: member.view.clocks, seq: seqOf(share.owner) });
      }
      made += 1;
    }
    return made;
  }

  /** A person's account deleted: what they shared ends for its members, and they leave what others shared. */
  removePerson(userId: string): void {
    for (const share of (this.q.ofUser!.all(userId) as unknown as RawShare[]).map(toShare)) this.remove(share.id);
    for (const share of this.joined(userId)) this.dropMember(share.id, userId);
    this.q.dropUserMemberships!.run(userId);
  }
}
