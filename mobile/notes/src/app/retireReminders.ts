/**
 * Reminders are Tasks' now: a dated task rings from Tasks' app, and the server moves a note's
 * reminder into a task once Tasks runs. What this phone armed for notes before (`scheduled_reminders`)
 * is taken back, shown or still to come, so nothing rings twice, and the hourly run that kept them
 * armed stops. Seen to at start, after a sync with the app closed, and in `remindersTask` (which an
 * older build had asked Android to run every hour): each time it finds nothing once it is done.
 */
import { loadScheduledReminders, removeScheduledReminder } from '@data/repositories/reminderRepository';
import { disarm, forgetReminderChannel } from '@platform/notifications';
import { keepRemindersFresh } from '@shared/platform/reminders';

export async function retireReminders(): Promise<void> {
  for (const noteId of loadScheduledReminders().keys()) {
    await disarm(noteId).catch(() => undefined);
    removeScheduledReminder(noteId);
  }
  await forgetReminderChannel().catch(() => undefined);
  keepRemindersFresh(0);
}
