/**
 * Sport's tidying, hourly: a session or a routine in the bin past its week is tombstoned (records
 * are never removed, or an offline device would bring them back).
 */
import { ROUTINE_TYPE } from '@unlease/sport/models/routine';
import { SESSION_TYPE } from '@unlease/sport/models/session';
import type { RecordStore } from '../../sync/records';
import type { ServerEdit, SyncService } from '../../sync/service';

const DAY = 86_400_000;
/** How long a session or a routine stays in the bin, as every app's bin. */
export const TRASH_RETENTION_DAYS = 7;

export function tidySport(records: RecordStore, sync: SyncService, now: number): number {
  const cutoff = now - TRASH_RETENTION_DAYS * DAY;
  const tombstone: ServerEdit['patch'] = current => (typeof current.fields.deletedAt === 'number' ? null : { deletedAt: now });
  const edits: ServerEdit[] = [];
  for (const type of [SESSION_TYPE, ROUTINE_TYPE]) {
    for (const record of records.ofType(type)) {
      const { trashedAt, deletedAt } = record.fields;
      if (deletedAt === null && typeof trashedAt === 'number' && trashedAt < cutoff) edits.push({ type, id: record.id, patch: tombstone });
    }
  }
  return edits.length > 0 ? sync.apply(edits).length : 0;
}
