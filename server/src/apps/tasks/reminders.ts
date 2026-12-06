/**
 * Carnet's reminders become tasks: Carnet's notes no longer ring, Tasks does. Once Tasks runs, every
 * note with a reminder (to come, or missed this last week) gets a task in the first list, on the
 * reminder's day and at its time in the person's zone, pointing back at its note; the note's
 * reminder is cleared in the same change, so it moves once. An older Carnet that still sets a
 * reminder has it moved the same way as soon as its push lands. A reminder missed longer ago is left
 * as it was: nothing shows it any more.
 */
import { createId } from '@unlease/core/services/ids';
import { positionBetween } from '@unlease/core/services/fractionalIndex';
import { instantToWall } from '@unlease/calendar/services/time';
import { noteFromRecord } from '@unlease/notes/sync/entities';
import { bodyText } from '@unlease/notes/services/noteBody';
import { isLockedNote } from '@unlease/notes/services/lock';
import { DEFAULT_LIST_ID } from '@unlease/tasks/models/task';
import { taskFromReminder } from '@unlease/tasks/services/fromNote';
import { taskFields, taskFromRecord } from '@unlease/tasks/sync/entities';
import { TASK_TYPE } from '@unlease/tasks/sync/types';
import type { RecordStore } from '../../sync/records';
import type { ServerEdit, SyncService } from '../../sync/service';
import { log } from '../../log';

const WEEK = 7 * 86_400_000;

/**
 * The person's zone, as the records tell it: Radar's settings, else the zone most of their own events
 * are written in, else the server's.
 */
export function personZone(records: RecordStore): string {
  const radar = records.get('radarSettings', 'radar')?.fields.timeZone;
  if (typeof radar === 'string' && radar) return radar;
  const counts = new Map<string, number>();
  for (const record of records.ofType('calendarEvent')) {
    const zone = record.fields.timeZone;
    if (typeof zone !== 'string' || !zone || record.fields.feedId || typeof record.fields.deletedAt === 'number') continue;
    counts.set(zone, (counts.get(zone) ?? 0) + 1);
  }
  const best = [...counts].sort((a, b) => b[1] - a[1])[0];
  if (best) return best[0];
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    return '';
  }
}

/** Moves every reminder still worth it into a task; how many moved. */
export function moveReminders(records: RecordStore, sync: SyncService, now: number): number {
  const notes = records
    .ofType('note')
    .map(noteFromRecord)
    .filter(note => note.reminderAt !== null && note.deletedAt === null && note.trashedAt === null && note.reminderAt >= now - WEEK);
  if (notes.length === 0) return 0;
  const zone = personZone(records);
  const first = records
    .ofType(TASK_TYPE)
    .map(taskFromRecord)
    .filter(task => task.listId === DEFAULT_LIST_ID && task.parentId === null && task.deletedAt === null)
    .sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0))[0];
  let above = first?.position ?? null;
  const edits: ServerEdit[] = [];
  for (const note of notes.sort((a, b) => b.reminderAt! - a.reminderAt!)) {
    const wall = instantToWall(note.reminderAt!, zone);
    const position = positionBetween(null, above);
    above = position;
    // A protected note's words stay behind the lock: its task only points at it.
    const fields = taskFromReminder({ id: note.id, title: isLockedNote(note) ? '' : note.title, words: isLockedNote(note) ? '' : bodyText(note) }, wall.slice(0, 10), wall.slice(11, 16), position, now);
    const written = taskFields(fields);
    edits.push({ type: TASK_TYPE, id: createId(now), create: true, patch: () => written });
    const at = note.reminderAt;
    edits.push({ type: 'note', id: note.id, patch: current => (current.fields.reminderAt === at ? { reminderAt: null } : null) });
  }
  sync.apply(edits);
  log.info('reminders moved to tasks', { count: notes.length });
  return notes.length;
}
