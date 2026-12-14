/** Sync only in the foreground: a long-poll held in the background keeps the radio awake. Leaving still sends what was just written. */
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useSettingsStore } from '../store/settingsStore';
import { endSyncLoop, pauseSync, startSync } from '../sync/syncManager';

export function useAppLifecycle(onForeground?: () => void): void {
  // The connection, not the person's name or colour: a sign-in, a sign-out or another server restarts the loop.
  const url = useSettingsStore(s => s.server?.url ?? null);
  const token = useSettingsStore(s => s.server?.token ?? null);

  useEffect(() => {
    if (AppState.currentState === 'active') startSync();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        startSync();
        onForeground?.();
      } else if (state === 'background') {
        pauseSync().catch(() => undefined);
      }
    });
    return () => {
      subscription.remove();
      // The loop alone: the last push of a pause may still be out as the screens go away, and it goes on.
      // A change of person or of server gives everything up by itself (`app/owner`, `stopSync`).
      endSyncLoop();
    };
    // Restart when the connection changes.
  }, [url, token, onForeground]);
}
