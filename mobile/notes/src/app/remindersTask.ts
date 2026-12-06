/**
 * The headless task the native side starts (RemindersRefresh, mobile/shared), which an older build
 * asked Android to run every hour while a note had a reminder: reminders are Tasks' now, so it takes
 * back what this phone armed for notes and stops itself (`retireReminders`).
 */
import { bootstrap } from './bootstrap';
import { retireReminders } from './retireReminders';

export async function runRemindersTask(): Promise<void> {
  if (!bootstrap().ok) return;
  await retireReminders();
}
