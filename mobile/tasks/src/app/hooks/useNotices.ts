/**
 * From the root: the notices re-armed a moment after the tasks, the days, the settings, this phone's
 * choice or the language change; a pressed notification opening what it is about, a task's buttons
 * answered while the app is open. Android is asked once, the first time something would ring.
 */
import { useEffect, useRef } from 'react';

import { selectLocale, useSettingsStore } from '@shared/app/store/settingsStore';
import { initialEvent, onForegroundEvent, type NoticeEvent } from '@platform/notifications';

import { answerNotice, reconcileNotices, ringHere } from '../notices';
import { useLibraryStore } from '../store/libraryStore';
import { usePrefsStore } from '../store/prefs';

const RECONCILE_AFTER_MS = 600;
const ASKED = { done: false };

export function useNotices(open: (event: NoticeEvent) => void): void {
  const tasks = useLibraryStore(s => s.tasks);
  const days = useLibraryStore(s => s.days);
  const settings = useLibraryStore(s => s.settings);
  const ringsHere = usePrefsStore(s => s.ringsHere);
  const locale = useSettingsStore(selectLocale);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void reconcileNotices(), RECONCILE_AFTER_MS);
    return () => clearTimeout(timer.current);
  }, [tasks, days, settings, ringsHere, locale]);

  // Something would ring here: Android asked once, while the person sees why.
  const timed = Object.values(tasks).some(task => task.deletedAt === null && task.trashedAt === null && !task.done && task.time !== null);
  const rings = timed || settings.planOn || settings.reviewOn;
  useEffect(() => {
    if (!rings || !ringsHere || ASKED.done) return;
    ASKED.done = true;
    void ringHere(true);
  }, [rings, ringsHere]);

  useEffect(() => {
    const handle = (event: NoticeEvent): void => {
      if (event.kind === 'done' || event.kind === 'tomorrow') void answerNotice(event);
      else open(event);
    };
    initialEvent()
      .then(event => event && setTimeout(() => handle(event), 400))
      .catch(() => undefined);
    return onForegroundEvent(handle);
  }, [open]);
}
