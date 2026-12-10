/** What the platform asks of every app at once (`ServerApp`): their files, their Markdown, their lines in `LISEZMOI.md`. */
import { isRecordType } from '@unlease/core/sync/schema';
import type { MarkdownFile } from '../backup/markdown';
import type { StoredRecord } from '../sync/records';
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
export function filesInUse(apps: readonly ServerApp[], records: readonly StoredRecord[], keep: (record: StoredRecord) => boolean = () => false): Set<string> {
  const ids = new Set<string>();
  for (const app of apps) for (const id of app.filesInUse?.(records, keep) ?? []) ids.add(id);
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
