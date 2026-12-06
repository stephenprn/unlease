/**
 * The sync run with the app closed (index.js, `syncTask`; `backgroundSyncTask`): what waits goes,
 * what other devices wrote comes, and a reminder this phone armed before reminders were Tasks' is
 * taken back.
 */
import { backgroundSyncTask } from '@shared/app/sync/backgroundTask';

import { bootstrap } from './bootstrap';
import { retireReminders } from './retireReminders';

export const runSyncTask = backgroundSyncTask(bootstrap, retireReminders);
