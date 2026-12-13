/**
 * The `records` table: one row per synced record, fields and clocks as JSON,
 * and the server sequence of its last change. `seq` comes from one counter in
 * `meta`, so "everything after N" is an index range whatever the record type.
 */
import type { StatementSync } from 'node:sqlite';
import type { Clocks, Fields, SyncRecord } from '@unlease/core/sync/record';
import { parentOf, seededRecords } from '@unlease/core/sync/schema';
import { readMeta, transaction, writeMeta, type Database } from '../db/database';

export interface StoredRecord extends SyncRecord {
  readonly seq: number;
}

interface Row {
  type: string;
  id: string;
  fields: string;
  clocks: string;
  seq: number;
}

function fromRow(row: Row): StoredRecord {
  return {
    type: row.type,
    id: row.id,
    fields: JSON.parse(row.fields) as Fields,
    clocks: JSON.parse(row.clocks) as Clocks,
    seq: row.seq,
  };
}

export class RecordStore {
  private readonly getOne: StatementSync;
  private readonly upsert: StatementSync;
  private readonly bump: StatementSync;
  private readonly current: StatementSync;
  private readonly after: StatementSync;
  private readonly afterOfTypes: StatementSync;
  private readonly byType: StatementSync;
  private readonly everything: StatementSync;
  private readonly someLive: StatementSync;
  private readonly setParent: StatementSync;
  private readonly dropParent: StatementSync;
  private readonly subtreeOf: StatementSync;
  private readonly parentOfKey: StatementSync;
  private readonly amongAfter: StatementSync;
  private readonly reseq: StatementSync;

  constructor(readonly db: Database) {
    this.getOne = db.prepare('SELECT type, id, fields, clocks, seq FROM records WHERE type = ? AND id = ?');
    this.upsert = db.prepare(
      `INSERT INTO records (type, id, fields, clocks, seq) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (type, id) DO UPDATE SET fields = excluded.fields, clocks = excluded.clocks, seq = excluded.seq`,
    );
    this.bump = db.prepare("UPDATE meta SET value = value + 1 WHERE key = 'seq' RETURNING value");
    this.current = db.prepare("SELECT value FROM meta WHERE key = 'seq'");
    this.after = db.prepare('SELECT type, id, fields, clocks, seq FROM records WHERE seq > ? ORDER BY seq LIMIT ?');
    // Walks the sequence's index as `after` does, skipping the other types: one statement whatever the list.
    this.afterOfTypes = db.prepare('SELECT type, id, fields, clocks, seq FROM records WHERE seq > ? AND type IN (SELECT value FROM json_each(?)) ORDER BY seq LIMIT ?');
    this.byType = db.prepare('SELECT type, id, fields, clocks, seq FROM records WHERE type = ?');
    this.everything = db.prepare('SELECT type, id, fields, clocks, seq FROM records ORDER BY seq');
    this.someLive = db.prepare(`SELECT type, id FROM records WHERE json_extract(fields, '$.deletedAt') IS NULL LIMIT ?`);
    this.setParent = db.prepare('INSERT INTO parents (key, parent) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET parent = excluded.parent');
    this.dropParent = db.prepare('DELETE FROM parents WHERE key = ?');
    this.subtreeOf = db.prepare('WITH RECURSIVE under(key) AS (SELECT ? UNION SELECT parents.key FROM parents JOIN under ON parents.parent = under.key) SELECT key FROM under');
    this.parentOfKey = db.prepare('SELECT parent FROM parents WHERE key = ?');
    this.amongAfter = db.prepare(`SELECT type, id, fields, clocks, seq FROM records WHERE seq > ? AND (type || ':' || id) IN (SELECT value FROM json_each(?)) ORDER BY seq LIMIT ?`);
    this.reseq = db.prepare(`UPDATE records SET seq = ? WHERE (type || ':' || id) = ?`);
    this.indexParents();
  }

  /** What every record belongs to, written once for a store from before sharing. */
  private indexParents(): void {
    if (readMeta(this.db, 'parents') === 1) return;
    transaction(this.db, () => {
      for (const record of this.all()) this.noteParent(record);
      writeMeta(this.db, 'parents', 1);
    });
  }

  /** Notes what a record belongs to; returns whether that changed for a record already placed. */
  private noteParent(record: SyncRecord): boolean {
    const parent = parentOf(record.type, record.fields);
    const key = `${record.type}:${record.id}`;
    const before = (this.parentOfKey.get(key) as { parent: string } | undefined)?.parent ?? null;
    const now = parent ? `${parent.type}:${parent.id}` : null;
    if (before === now) return false;
    if (now) this.setParent.run(key, now);
    else this.dropParent.run(key);
    return true;
  }

  /**
   * A record moved to another container takes everything under it along: each is given a new
   * sequence, so whoever starts seeing them through the move (a page moved into a shared page)
   * is sent them, though they did not change.
   */
  private carry(record: SyncRecord): void {
    const under = this.subtree(record.type, record.id);
    under.delete(`${record.type}:${record.id}`);
    for (const key of under) this.reseq.run(Number((this.bump.get() as { value: number }).value), key);
  }

  /** The keys (`type:id`) of a record and of everything under it, at any depth. */
  subtree(type: string, id: string): Set<string> {
    return new Set((this.subtreeOf.all(`${type}:${id}`) as unknown as { key: string }[]).map(row => row.key));
  }

  /** A new sequence with no record behind it (a member's own values on a shared record changed): devices pulling past it see what it marks. */
  nextSeq(): number {
    return Number((this.bump.get() as { value: number }).value);
  }

  /** Records of `keys` stored after `since`, in order, at most `limit`. */
  sinceAmong(since: number, keys: ReadonlySet<string>, limit: number): StoredRecord[] {
    if (keys.size === 0) return [];
    return (this.amongAfter.all(since, JSON.stringify([...keys]), limit) as unknown as Row[]).map(fromRow);
  }

  get(type: string, id: string): StoredRecord | undefined {
    const row = this.getOne.get(type, id) as Row | undefined;
    return row ? fromRow(row) : undefined;
  }

  /** The last sequence handed out; 0 for an empty server. */
  maxSeq(): number {
    return Number((this.current.get() as { value: number }).value);
  }

  /** Stores `record` under the next sequence. Call inside a transaction. */
  put(record: SyncRecord): number {
    const seq = Number((this.bump.get() as { value: number }).value);
    const known = this.getOne.get(record.type, record.id) !== undefined;
    this.upsert.run(record.type, record.id, JSON.stringify(record.fields), JSON.stringify(record.clocks), seq);
    if (this.noteParent(record) && known) this.carry(record);
    return seq;
  }

  /** Records stored after `since`, in order, at most `limit`; only those of `types` when given. */
  since(since: number, limit: number, types?: readonly string[]): StoredRecord[] {
    const rows = types ? this.afterOfTypes.all(since, JSON.stringify(types), limit) : this.after.all(since, limit);
    return (rows as unknown as Row[]).map(fromRow);
  }

  ofType(type: string): StoredRecord[] {
    return (this.byType.all(type) as unknown as Row[]).map(fromRow);
  }

  /** Every record, in the order they were stored: one synchronous read, so no write lands in between. */
  all(): StoredRecord[] {
    return (this.everything.all() as unknown as Row[]).map(fromRow);
  }

  /** Nothing but what every device seeds (Carnet's « Non classé »): a new server, or one about to be restored. */
  holdsNothing(): boolean {
    const seeded = new Set(seededRecords().map(record => `${record.type}:${record.id}`));
    const live = this.someLive.all(seeded.size + 1) as unknown as { type: string; id: string }[];
    return live.every(record => seeded.has(`${record.type}:${record.id}`));
  }
}
