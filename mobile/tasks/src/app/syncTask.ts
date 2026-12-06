/** The sync run with the app closed (index.js, `syncTask`): what waits goes, what the other devices did comes, and the notices are armed again. */
import { backgroundSyncTask } from '@shared/app/sync/backgroundTask';

import { bootstrap } from './bootstrap';
import { reconcileNotices } from './notices';
import { refreshWidgets } from './widgets';

export const runSyncTask = backgroundSyncTask(bootstrap, async () => {
  await reconcileNotices();
  refreshWidgets();
});
