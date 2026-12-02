/**
 * From the root: the reminders re-armed a moment after the items, the vault's open tiers, this phone's
 * choice or the language change, and a pressed notification opening its item. The first reminder
 * planned here asks Android for notifications, while the app is in front.
 */
import { useEffect, useRef } from 'react';

import { selectLocale, useSettingsStore } from '@shared/app/store/settingsStore';
import { initialItem, onForegroundPress } from '@platform/notifications';

import { reconcileNotices, remindHere, wantedNotices } from '../notices';
import { useLibraryStore } from '../store/libraryStore';
import { usePrefsStore } from '../store/prefs';

const RECONCILE_AFTER_MS = 600;
const ASKED = { done: false };

export function useNotices(open: (itemId: string) => void): void {
  const items = useLibraryStore(s => s.items);
  const ringing = usePrefsStore(s => s.remindHere);
  const locale = useSettingsStore(selectLocale);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      // A first reminder planned: Android asked once, while the person sees the app.
      if (ringing && !ASKED.done && wantedNotices(Date.now()).size > 0) {
        ASKED.done = true;
        void remindHere(true).then(() => reconcileNotices());
      } else void reconcileNotices();
    }, RECONCILE_AFTER_MS);
    return () => clearTimeout(timer.current);
  }, [items, ringing, locale]);

  useEffect(() => {
    initialItem()
      .then(id => id && setTimeout(() => open(id), 400))
      .catch(() => undefined);
    return onForegroundPress(open);
  }, [open]);
}
