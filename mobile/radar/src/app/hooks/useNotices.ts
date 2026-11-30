/**
 * From the root: the news re-armed a moment after the subjects, their briefings, this phone's choice
 * or the language change, and a pressed notification opening its subject. The first subject followed
 * here asks Android for notifications.
 */
import { useEffect, useRef } from 'react';

import { selectLocale, useSettingsStore } from '@shared/app/store/settingsStore';
import { initialSubject, onForegroundPress } from '@platform/notifications';

import { reconcileNotices, ringHere } from '../notices';
import { useLibraryStore } from '../store/libraryStore';
import { usePrefsStore } from '../store/prefs';

const RECONCILE_AFTER_MS = 600;
const ASKED = { done: false };

export function useNotices(open: (subjectId: string) => void): void {
  const subjects = useLibraryStore(s => s.subjects);
  const briefings = useLibraryStore(s => s.briefings);
  const settings = useLibraryStore(s => s.settings);
  const ringsHere = usePrefsStore(s => s.ringsHere);
  const locale = useSettingsStore(selectLocale);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void reconcileNotices(), RECONCILE_AFTER_MS);
    return () => clearTimeout(timer.current);
  }, [subjects, briefings, settings, ringsHere, locale]);

  // A first subject followed: Android asked once, while the person sees why.
  const following = Object.values(subjects).some(subject => subject.deletedAt === null && subject.trashedAt === null && subject.notify);
  useEffect(() => {
    if (!following || !ringsHere || ASKED.done) return;
    ASKED.done = true;
    void ringHere(true);
  }, [following, ringsHere]);

  useEffect(() => {
    initialSubject()
      .then(id => id && setTimeout(() => open(id), 400))
      .catch(() => undefined);
    return onForegroundPress(open);
  }, [open]);
}
