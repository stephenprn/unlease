/** The sync run with the app closed (index.js, `syncTask`): what waits goes, what the server found comes, and its news is armed to ring at its hour. */
import { backgroundSyncTask } from '@shared/app/sync/backgroundTask';

import { bootstrap } from './bootstrap';
import { reconcileNotices } from './notices';

export const runSyncTask = backgroundSyncTask(bootstrap, async () => {
  await reconcileNotices();
});
