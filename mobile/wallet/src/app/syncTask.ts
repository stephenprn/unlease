/** The sync run with the app closed (index.js, `syncTask`): what waits goes, what other devices wrote comes, all sealed; then the reminders armed. */
import { backgroundSyncTask } from '@shared/app/sync/backgroundTask';

import { bootstrap } from './bootstrap';
import { reconcileInBackground } from './notices';

export const runSyncTask = backgroundSyncTask(bootstrap, reconcileInBackground);
