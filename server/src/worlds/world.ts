/**
 * A person's world: their records in a database of their own, and everything that works on them
 * (the sync with its clock and its long polls, every app's part of the server with its background
 * work, the hourly chores). Each world is today's server for one person, so every app's code runs in
 * it unchanged and can never see another person's records: what people share goes from the owner's
 * world to the others' devices (`sharing/`), never into their worlds.
 *
 * What the people share is the platform's, made once and handed to every world: the settings, the
 * files (`BlobStore`, one store of every person's photos and files), Claude with its one monthly
 * budget, the fetcher. The founding account's world is the platform's own database file, as the
 * server before accounts was, so nothing moved on the upgrade.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createApps, PUSH_REPAIRS, PUSH_RULES, type AppDeps, type Suite } from '../apps/registry';
import { AppRunner } from '../apps/runner';
import type { BlobStore } from '../blobs/store';
import type { UsageStore } from '../claude/usage';
import { openDatabase, type Database } from '../db/database';
import { Housekeeping } from '../jobs/housekeeping';
import type { SettingsStore } from '../settings/store';
import { newestStoredClock, ServerClock, serverNodeId } from '../sync/clock';
import { ChangeNotifier } from '../sync/notifier';
import { RecordStore } from '../sync/records';
import { SyncService } from '../sync/service';

/** What every world is handed: the platform's shared parts, and how apps are made. */
export interface PlatformParts {
  /** The data directory; a world's database and daily copies go under it. */
  readonly dataDir: string;
  /** The platform's own database: the founding account's world. */
  readonly db: Database;
  readonly settings: SettingsStore;
  readonly blobs: BlobStore;
  readonly usage: UsageStore;
  /** The rest of what `createApps` takes: Claude, the fetcher, the stand-ins of tests. */
  readonly apps: Omit<AppDeps, 'db' | 'sync' | 'records' | 'blobs' | 'settings' | 'usage'>;
  /** A clock's node name for a world's server clock (tests fix it). */
  readonly nodeId?: (db: Database) => string;
  readonly now?: () => number;
  /** Whether the hourly chores run (main starts them; tests drive them). */
  readonly chores?: boolean;
}

export interface WorldOwner {
  readonly id: string;
  /** '' for the platform's own file; else a folder under the data directory. */
  readonly world: string;
}

export class World {
  /** Whose it is (`Worlds.rename` alone changes it: the first account's id, at a restore onto a new server). */
  userId: string;
  readonly db: Database;
  readonly records: RecordStore;
  readonly clock: ServerClock;
  readonly notifier: ChangeNotifier;
  readonly sync: SyncService;
  readonly suite: Suite;
  readonly runner: AppRunner;
  readonly housekeeping: Housekeeping;
  /** The settings as this person has them: the server's, and their own (their holidays, days worked, published calendar, Immich). */
  readonly settings: SettingsStore;
  /** The files, as this person's: what their uploads and their apps save is theirs. */
  readonly blobs: BlobStore;
  /** The folder its database and daily copies are in. */
  readonly dir: string;
  /** Whether this is the platform's file (the founding account's world). */
  readonly platform: boolean;
  private closed = false;

  constructor(owner: WorldOwner, parts: PlatformParts) {
    this.userId = owner.id;
    this.platform = owner.world === '';
    this.dir = this.platform ? parts.dataDir : join(parts.dataDir, owner.world);
    if (!this.platform) mkdirSync(this.dir, { recursive: true });
    this.db = this.platform ? parts.db : openDatabase(join(this.dir, 'records.sqlite'));
    this.records = new RecordStore(this.db);
    const now = parts.now;
    this.clock = new ServerClock((parts.nodeId ?? serverNodeId)(this.db), now);
    const newest = newestStoredClock(this.db);
    if (newest) this.clock.observe(newest);
    this.notifier = new ChangeNotifier();
    this.sync = new SyncService({ db: this.db, records: this.records, clock: this.clock, notifier: this.notifier, rules: PUSH_RULES, repairs: PUSH_REPAIRS, ...(now ? { now } : {}) });
    this.settings = parts.settings.forPerson(this.db);
    this.blobs = parts.blobs.forOwner(() => this.userId);
    this.suite = createApps({ ...parts.apps, db: this.db, sync: this.sync, records: this.records, blobs: this.blobs, settings: this.settings, usage: parts.usage.forUser(() => this.userId) });
    this.runner = new AppRunner(this.suite.apps, this.settings, this.sync);
    this.housekeeping = new Housekeeping({
      db: this.db,
      sync: this.sync,
      records: this.records,
      blobs: parts.blobs,
      apps: this.suite.apps,
      isOn: id => this.runner.isOn(id),
      dataDir: this.dir,
      // The files are every person's: the platform collects them, looking at every world.
      collectFiles: false,
      ...(now ? { now } : {}),
    });
  }

  /** Its sync's run, its apps' background work, its chores. */
  start(chores = true): void {
    this.sync.startRun();
    this.runner.start();
    if (chores) this.housekeeping.start();
  }

  /** Long polls answered, background work stopped; the database stays open until `close`. */
  async stop(): Promise<void> {
    this.housekeeping.stop();
    this.notifier.close();
    await this.runner.stop();
  }

  /** Its own database closed (never the platform's: main closes that one last). */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (!this.platform) this.db.close();
  }
}
