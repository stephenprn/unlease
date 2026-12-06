/** Device-local, never synced: the reminders this phone armed for notes, before reminders were Tasks' (`retireReminders` takes them back). */
import { run, selectAll } from '@shared/data/db/database';

export function loadScheduledReminders(): Map<string, number> {
  return new Map(
    selectAll<{ note_id: string; at: number }>('SELECT note_id, at FROM scheduled_reminders').map(row => [
      row.note_id,
      Number(row.at),
    ]),
  );
}

export function removeScheduledReminder(noteId: string): void {
  run('DELETE FROM scheduled_reminders WHERE note_id = ?', [noteId]);
}
