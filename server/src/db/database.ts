/**
 * The one SQLite file. `node:sqlite` is synchronous, and every caller runs a
 * transaction start to finish without awaiting, so a single connection is
 * enough and no two requests ever interleave inside one.
 */
import { DatabaseSync } from 'node:sqlite';

export type Database = DatabaseSync;

/** Append-only: each entry upgrades `PRAGMA user_version` by one. */
const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE meta (
    key TEXT PRIMARY KEY,
    value ANY NOT NULL
  ) STRICT;
  INSERT INTO meta (key, value) VALUES ('seq', 0);

  CREATE TABLE records (
    type TEXT NOT NULL,
    id TEXT NOT NULL,
    fields TEXT NOT NULL,
    clocks TEXT NOT NULL,
    seq INTEGER NOT NULL UNIQUE,
    PRIMARY KEY (type, id)
  ) STRICT;

  CREATE TABLE blobs (
    id TEXT PRIMARY KEY,
    mime TEXT NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    bytes INTEGER NOT NULL,
    display_mime TEXT NOT NULL,
    display_bytes INTEGER NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('upload', 'link')),
    created_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE analyses (
    id INTEGER PRIMARY KEY,
    link_id TEXT NOT NULL,
    url TEXT NOT NULL,
    model TEXT,
    input_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    cache_read_tokens INTEGER NOT NULL DEFAULT 0,
    cache_write_tokens INTEGER NOT NULL DEFAULT 0,
    cost_usd REAL NOT NULL DEFAULT 0,
    ok INTEGER NOT NULL,
    cached INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    duration_ms INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    result TEXT
  ) STRICT;
  CREATE INDEX analyses_by_url ON analyses (url, created_at);
  CREATE INDEX analyses_by_time ON analyses (created_at);
  `,
  // Link-reading settings set from the apps: the Claude key, the model, the monthly budget.
  `
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value ANY NOT NULL
  ) STRICT;
  `,
  // Claude sorting saved links: billed to the month like a reading, but no link is read.
  `
  ALTER TABLE analyses ADD COLUMN task TEXT NOT NULL DEFAULT 'read' CHECK (task IN ('read', 'sort'));
  `,
  // Backups to S3 (each run, and each file already sent), and the files a drive holds for the server.
  `
  CREATE TABLE backup_runs (
    id INTEGER PRIMARY KEY,
    started_at INTEGER NOT NULL,
    finished_at INTEGER,
    ok INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    snapshot TEXT,
    bytes INTEGER NOT NULL DEFAULT 0,
    files_sent INTEGER NOT NULL DEFAULT 0,
    trigger TEXT NOT NULL CHECK (trigger IN ('schedule', 'manual'))
  ) STRICT;

  CREATE TABLE backup_files (
    blob_id TEXT PRIMARY KEY,
    key TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE drive_files (
    blob_id TEXT PRIMARY KEY,
    path TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('stored', 'delete', 'lost')),
    updated_at INTEGER NOT NULL
  ) STRICT;
  `,
  // The snapshots this server made: only those are ever deleted from S3 (never another server's).
  // And when the collector first found a blob unused: its grace counts from then, not from the upload.
  `
  CREATE TABLE backup_snapshots (
    name TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL
  ) STRICT;
  ALTER TABLE blobs ADD COLUMN unused_since INTEGER;
  `,
  // Claude looking for a link's promo codes: billed to the month, its answer kept a few hours. SQLite widens a CHECK only by copying the table.
  `
  CREATE TABLE analyses_next (
    id INTEGER PRIMARY KEY,
    link_id TEXT NOT NULL,
    url TEXT NOT NULL,
    model TEXT,
    input_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    cache_read_tokens INTEGER NOT NULL DEFAULT 0,
    cache_write_tokens INTEGER NOT NULL DEFAULT 0,
    cost_usd REAL NOT NULL DEFAULT 0,
    ok INTEGER NOT NULL,
    cached INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    duration_ms INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    result TEXT,
    task TEXT NOT NULL DEFAULT 'read' CHECK (task IN ('read', 'sort', 'coupons'))
  ) STRICT;
  INSERT INTO analyses_next (id, link_id, url, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, ok, cached, error, duration_ms, created_at, result, task)
    SELECT id, link_id, url, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, ok, cached, error, duration_ms, created_at, result, task FROM analyses;
  DROP TABLE analyses;
  ALTER TABLE analyses_next RENAME TO analyses;
  CREATE INDEX analyses_by_url ON analyses (url, created_at);
  CREATE INDEX analyses_by_time ON analyses (created_at);
  `,
  // The link modules (other shops, second-hand, ingredients): the code names the tasks now, so a new module needs no copy of the table.
  `
  CREATE TABLE analyses_next (
    id INTEGER PRIMARY KEY,
    link_id TEXT NOT NULL,
    url TEXT NOT NULL,
    model TEXT,
    input_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    cache_read_tokens INTEGER NOT NULL DEFAULT 0,
    cache_write_tokens INTEGER NOT NULL DEFAULT 0,
    cost_usd REAL NOT NULL DEFAULT 0,
    ok INTEGER NOT NULL,
    cached INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    duration_ms INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    result TEXT,
    task TEXT NOT NULL DEFAULT 'read'
  ) STRICT;
  INSERT INTO analyses_next (id, link_id, url, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, ok, cached, error, duration_ms, created_at, result, task)
    SELECT id, link_id, url, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, ok, cached, error, duration_ms, created_at, result, task FROM analyses;
  DROP TABLE analyses;
  ALTER TABLE analyses_next RENAME TO analyses;
  CREATE INDEX analyses_by_url ON analyses (url, created_at);
  CREATE INDEX analyses_by_time ON analyses (created_at);
  `,
  // Where the server's recent versions of typed text came from (MergeLineage), kept across a restart:
  // a device whose answer was lost resends from an older base, and merging from it would repeat its words.
  `
  CREATE TABLE lineage (
    id INTEGER PRIMARY KEY,
    key TEXT NOT NULL,
    clock TEXT NOT NULL,
    versions TEXT NOT NULL,
    chars INTEGER NOT NULL,
    UNIQUE (key, clock)
  ) STRICT;
  `,
  // Pages' version history (`apps/pages/versions.ts`): each page's past versions, and the pages edited since their last one.
  `
  CREATE TABLE page_versions (
    id INTEGER PRIMARY KEY,
    page_id TEXT NOT NULL,
    at INTEGER NOT NULL,
    key TEXT NOT NULL,
    blocks TEXT NOT NULL,
    count INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX page_versions_by_page ON page_versions (page_id, at);
  CREATE TABLE page_versions_pending (
    page_id TEXT PRIMARY KEY,
    changed_at INTEGER NOT NULL
  ) STRICT;
  `,
  // The server's people (`accounts/store.ts`), in the platform's file only: each one's records live in
  // their own (`world`: '' for this file, the founding account's), and the devices they signed in on.
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
    password TEXT,
    must_change INTEGER NOT NULL DEFAULT 0,
    disabled INTEGER NOT NULL DEFAULT 0,
    world TEXT NOT NULL,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    device TEXT NOT NULL,
    app TEXT NOT NULL,
    temporary INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX sessions_by_user ON sessions (user_id);
  `,
  // Sharing (`sharing/`). In every world: what each record belongs to (`parents`, from its type's
  // `parent`), so everything under a shared record is found at once. In the platform's file: the
  // shares, their members, what each member keeps to themselves on a shared record (`share_views`),
  // and what each member's devices were sent of each share (`share_sent`), so what leaves a share
  // (moved out of it, or the share left) is taken off their devices.
  `
  CREATE TABLE parents (
    key TEXT PRIMARY KEY,
    parent TEXT NOT NULL
  ) STRICT;
  CREATE INDEX parents_by_parent ON parents (parent);
  CREATE TABLE shares (
    id TEXT PRIMARY KEY,
    owner TEXT NOT NULL,
    root_type TEXT NOT NULL,
    root_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE (owner, root_type, root_id)
  ) STRICT;
  CREATE TABLE share_members (
    share_id TEXT NOT NULL REFERENCES shares (id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
    added_at INTEGER NOT NULL,
    PRIMARY KEY (share_id, user_id)
  ) STRICT;
  CREATE INDEX share_members_by_user ON share_members (user_id);
  CREATE TABLE share_views (
    share_id TEXT NOT NULL REFERENCES shares (id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    fields TEXT NOT NULL,
    clocks TEXT NOT NULL,
    seq INTEGER NOT NULL,
    PRIMARY KEY (share_id, user_id)
  ) STRICT;
  CREATE TABLE share_sent (
    share_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    key TEXT NOT NULL,
    gone_seq INTEGER,
    gone_at INTEGER,
    PRIMARY KEY (share_id, user_id, key)
  ) STRICT;
  CREATE TABLE share_left (
    share_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    left_at INTEGER NOT NULL,
    PRIMARY KEY (share_id, user_id)
  ) STRICT;
  `,
  // What a person was sent through any share, by record: an edit of it arriving after it left is dropped.
  `
  CREATE INDEX share_sent_by_key ON share_sent (user_id, key);
  `,
  // Whose each photo and file is (who sent it, or whose link it was kept for): read by them, and by
  // the people a share puts it in front of. Null: from before accounts, the first account's.
  `
  ALTER TABLE blobs ADD COLUMN owner TEXT;
  `,
  // Whose call to Claude each one was (the person whose link, question or subject it served), so
  // each sees what theirs cost and an admin who spent what. Null: from before accounts.
  `
  ALTER TABLE analyses ADD COLUMN user TEXT;
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export function openDatabase(file: string): Database {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  // FULL: a commit is on disk before the device is told it is stored and stops resending it.
  db.exec('PRAGMA synchronous = FULL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  return db;
}

/** Runs `fn` in one write transaction. `fn` must be synchronous: nothing may await inside. */
export function transaction<T>(db: Database, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // SQLite already rolled back (a constraint or I/O error ends the transaction itself).
    }
    throw error;
  }
}

function migrate(db: Database): void {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number };
  const current = row.user_version;
  if (current > MIGRATIONS.length) {
    throw new Error(`database schema ${current} is newer than this server knows (${MIGRATIONS.length}); upgrade the server`);
  }
  for (let version = current; version < MIGRATIONS.length; version += 1) {
    transaction(db, () => {
      db.exec(MIGRATIONS[version]!);
      db.exec(`PRAGMA user_version = ${version + 1}`);
    });
  }
}

export function readMeta(db: Database, key: string): unknown {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: unknown } | undefined;
  return row?.value;
}

export function writeMeta(db: Database, key: string, value: string | number): void {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, value);
}
