/**
 * Radar's tidying, hourly: a subject in the bin past its week is tombstoned with its briefings
 * (records are never removed, or an offline device would bring them back), and a subject keeps its
 * last `BRIEFING_LIMITS.kept` briefings, older ones tombstoned.
 */
import { BRIEFING_LIMITS } from '@unlease/radar/models/briefing';
import { TRASH_RETENTION_DAYS } from '@unlease/radar/models/subject';
import { briefingFromRecord, subjectFromRecord } from '@unlease/radar/sync/entities';
import { BRIEFING_TYPE, SUBJECT_TYPE } from '@unlease/radar/sync/types';
import type { RecordStore } from '../../sync/records';
import type { ServerEdit, SyncService } from '../../sync/service';

const DAY = 86_400_000;

export function tidyRadar(records: RecordStore, sync: SyncService, now: number): number {
  const cutoff = now - TRASH_RETENTION_DAYS * DAY;
  const subjects = records.ofType(SUBJECT_TYPE).map(subjectFromRecord);
  const expired = subjects.filter(subject => subject.deletedAt === null && subject.trashedAt !== null && subject.trashedAt < cutoff).map(subject => subject.id);
  const gone = new Set([...expired, ...subjects.filter(subject => subject.deletedAt !== null).map(subject => subject.id)]);
  const tombstone: ServerEdit['patch'] = current => (typeof current.fields.deletedAt === 'number' ? null : { deletedAt: now });
  const edits: ServerEdit[] = expired.map(id => ({ type: SUBJECT_TYPE, id, patch: tombstone }));
  const kept = new Map<string, number>();
  const briefings = records
    .ofType(BRIEFING_TYPE)
    .map(briefingFromRecord)
    .filter(briefing => briefing.deletedAt === null)
    .sort((a, b) => b.at - a.at);
  for (const briefing of briefings) {
    const count = (kept.get(briefing.subjectId) ?? 0) + 1;
    kept.set(briefing.subjectId, count);
    if (gone.has(briefing.subjectId) || count > BRIEFING_LIMITS.kept) edits.push({ type: BRIEFING_TYPE, id: briefing.id, patch: tombstone });
  }
  return edits.length > 0 ? sync.apply(edits).length : 0;
}
