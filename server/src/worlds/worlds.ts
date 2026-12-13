/**
 * Every person's world (`world.ts`), opened at start for every account and on first use for an
 * account made since (by an admin, or by `unlease users add` in a shell while the server runs).
 * What works across people goes through here: the files every world's records point at, the
 * backups and the drive, each person's part under a folder of their own (`folderOf`), the founding
 * account's where the server before accounts kept it.
 */
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type { AccountStore, UserRow } from '../accounts/store';
import { log } from '../log';
import type { Holding } from '../apps/hooks';
import { World, type PlatformParts } from './world';

/** Where a person's files and Markdown go in the drive and in an archive. */
export function folderOf(user: Pick<UserRow, 'world' | 'username'>): string {
  return user.world === '' ? '' : `Personnes/${user.username}`;
}

export class Worlds {
  private readonly opened = new Map<string, World>();
  private running = false;
  private readonly listeners = new Set<(world: World) => void>();

  constructor(
    private readonly accounts: AccountStore,
    readonly parts: PlatformParts,
  ) {}

  /** A person's world, opened (and started, once the server runs) on first use. */
  of(user: Pick<UserRow, 'id' | 'world'>): World {
    const open = this.opened.get(user.id);
    if (open) return open;
    const world = new World(user, this.parts);
    this.opened.set(user.id, world);
    if (this.running) world.start(this.parts.chores !== false);
    for (const listener of this.listeners) listener(world);
    return world;
  }

  /** The founding account's world: the platform's own file. */
  founding(): World {
    const user = this.accounts.founding() ?? this.accounts.ensureFounding();
    return this.of(user);
  }

  /** An account took another id (the first account's, at a restore onto a new server): its world follows. */
  rename(from: string, to: string): void {
    const world = this.opened.get(from);
    if (!world) return;
    this.opened.delete(from);
    world.userId = to;
    this.opened.set(to, world);
    this.parts.blobs.reassign(from, to);
  }

  /** An opened world, if it is. */
  opening(userId: string): World | undefined {
    return this.opened.get(userId);
  }

  /** Every account's world, each opened. */
  all(): World[] {
    return this.accounts.all().map(user => this.of(user));
  }

  /** Every person's part, the founding account's first. */
  holdings(): Holding[] {
    return this.accounts
      .all()
      .sort((a, b) => (a.world === '' ? -1 : b.world === '' ? 1 : a.createdAt - b.createdAt))
      .map(user => {
        const world = this.of(user);
        return { user, folder: folderOf(user), apps: world.suite.apps, records: world.records, sync: world.sync };
      });
  }

  /** Hears of each world as it opens (the platform's background work follows each one). */
  onOpen(listener: (world: World) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Every account's world open and running: at start, once the server listens. */
  start(): void {
    this.running = true;
    for (const world of this.all()) world.start(this.parts.chores !== false);
  }

  /** At shutdown: every world's long polls answered and work stopped, then their files closed. */
  async stop(): Promise<void> {
    this.running = false;
    const worlds = [...this.opened.values()];
    await Promise.all(worlds.map(world => world.stop()));
    for (const world of worlds) world.close();
  }

  /**
   * A person's records gone with their account: their world stopped and its folder removed (never
   * the founding account's, whose world is the platform's file: that account is never deleted).
   * Their files go with the collector's next pass, once no world names them.
   */
  async erase(user: Pick<UserRow, 'id' | 'world'>): Promise<void> {
    const world = this.opened.get(user.id);
    if (world) {
      await world.stop();
      world.close();
      this.opened.delete(user.id);
    }
    if (user.world === '') throw new Error('the founding account’s world is the platform’s file');
    try {
      rmSync(join(this.parts.dataDir, user.world), { recursive: true, force: true });
    } catch (error) {
      log.error('could not remove a deleted account’s data', { error });
    }
  }
}
