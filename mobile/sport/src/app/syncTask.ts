/** The sync run with the app closed (index.js, `syncTask`): what waits goes, what the server holds comes; a session ended elsewhere stops this phone's engine. */
import { backgroundSyncTask } from '@shared/app/sync/backgroundTask';

import { bootstrap } from './bootstrap';
import { syncEngine } from './engine';

export const runSyncTask = backgroundSyncTask(bootstrap, async () => {
  syncEngine();
});
