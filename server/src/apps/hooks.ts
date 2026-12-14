/** What the platform asks of every app at once (`ServerApp`): their files, their Markdown, their lines in `LISEZMOI.md`. */
import { isRecordType } from '@unlease/core/sync/schema';
import type { UserRow } from '../accounts/store';
import type { MarkdownFile } from '../backup/markdown';
import type { RecordStore, StoredRecord } from '../sync/records';
import type { SyncService } from '../sync/service';
import type { AppCounts, FilesOptions, ServerApp } from './types';

/** Blob id -> its path in the drive or an archive, every app's together. */
export function filesOf(apps: readonly ServerApp[], records: readonly StoredRecord[], options: FilesOptions): Map<string, string> {
  const files = new Map<string, string>();
  for (const app of apps) for (const [id, path] of app.files?.(records, options) ?? []) files.set(id, path);
  return files;
}

/** Every string a value holds, its lists and objects walked. */
function* stringsIn(value: unknown): Iterable<string> {
  if (typeof value === 'string') yield value;
  else if (Array.isArray(value)) for (const item of value) yield* stringsIn(item);
  else if (value !== null && typeof value === 'object') for (const item of Object.values(value)) yield* stringsIn(item);
}

/**
 * Every file the apps' records point at: the live ones', and a tombstoned one's when `keep` says so.
 * A record of a type no app here declares (stored by another release of the server, which ran an app
 * this one does not) is kept as it is, and so are its files: no app can say which of its words name
 * one, so each of them counts. The collector and the backups then never remove what this server
 * cannot read.
 */
export function filesInUse(apps: readonly ServerApp[], records: readonly StoredRecord[], keep: (record: StoredRecord) => boolean = () => false, recordsOnly = false): Set<string> {
  const ids = new Set<string>();
  for (const app of apps) for (const id of app.filesInUse?.(records, keep, recordsOnly) ?? []) ids.add(id);
  for (const record of records) {
    if (isRecordType(record.type)) continue;
    const live = record.fields.deletedAt === null || record.fields.deletedAt === undefined;
    if (!live && !keep(record)) continue;
    for (const text of stringsIn(record.fields)) ids.add(text);
  }
  return ids;
}

export function markdownOf(apps: readonly ServerApp[], records: readonly StoredRecord[], options: FilesOptions): MarkdownFile[] {
  return apps.flatMap(app => app.markdown?.(records, options) ?? []);
}

export function readmeLines(apps: readonly ServerApp[]): string[] {
  return apps.flatMap(app => (app.readme ? [app.readme] : []));
}

/** What the apps count for the Administration, on or off (their data is there either way). */
export function countsOf(apps: readonly ServerApp[]): Required<AppCounts> {
  const total = { notes: 0, pages: 0, contacts: 0, events: 0, alarms: 0 };
  for (const app of apps) {
    const counts = app.counts?.() ?? {};
    total.notes += counts.notes ?? 0;
    total.pages += counts.pages ?? 0;
    total.contacts += counts.contacts ?? 0;
    total.events += counts.events ?? 0;
    total.alarms += counts.alarms ?? 0;
  }
  return total;
}

/**
 * A person's part of what the server holds: their records, the apps working on them, and the folder
 * their files and Markdown go in, in the drive and in an archive (`worlds/worlds.ts`).
 */
export interface Holding {
  readonly user: UserRow;
  /** '' for the founding account (at the root, as before accounts); `Personnes/<username>` for the others. */
  readonly folder: string;
  readonly apps: readonly ServerApp[];
  readonly records: RecordStore;
  readonly sync: SyncService;
}

const under = (folder: string, path: string): string => (folder ? `${folder}/${path}` : path);

/** Blob id -> its path, every person's under their folder (a file two people's records name goes where the first names it). */
export function filesOfHoldings(holdings: readonly Holding[], options: FilesOptions, read: (holding: Holding) => readonly StoredRecord[] = holding => holding.records.all()): Map<string, string> {
  const files = new Map<string, string>();
  for (const holding of holdings) {
    for (const [id, path] of filesOf(holding.apps, read(holding), options)) if (!files.has(id)) files.set(id, under(holding.folder, path));
  }
  return files;
}

/** Every person's Markdown, each under their folder. */
export function markdownOfHoldings(holdings: readonly Holding[], options: FilesOptions, read: (holding: Holding) => readonly StoredRecord[] = holding => holding.records.all()): MarkdownFile[] {
  return holdings.flatMap(holding => markdownOf(holding.apps, read(holding), options).map(file => ({ ...file, path: under(holding.folder, file.path) })));
}

/** What every person's apps count, together. */
export function countsOfHoldings(holdings: readonly Holding[]): Required<AppCounts> {
  const total = { notes: 0, pages: 0, contacts: 0, events: 0, alarms: 0 };
  for (const holding of holdings) {
    const counts = countsOf(holding.apps);
    for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += counts[key];
  }
  return total;
}
