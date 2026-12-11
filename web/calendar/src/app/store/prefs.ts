/**
 * How the calendar looks in this browser (Réglages, never synced: `CalendarPrefs`), and what the
 * navigation hides here: one's own events, labels unticked. A subscribed calendar's « shown » is
 * its record's (`hidden`, synced), as Google keeps it. Every access is guarded: blocked storage only
 * means nothing is remembered.
 */
import { useMemo } from 'react';
import { create } from 'zustand';

import { CALENDAR_PREFS_DEFAULTS, readCalendarPrefs, type CalendarPrefs } from '@unlease/calendar/models/prefs';
import { isCalendarView, isPeriodView, shownWeekdays, type CalendarView, type PeriodView } from '@unlease/calendar/services/eventText';
import { readShownMemory, type ShownMemory } from '@unlease/calendar/services/shown';

import { getStorageName } from '@shared/app/env';
import { useWorkDays } from '@shared/app/store/serverSettings';
import { NARROW, useMedia } from '@shared/ui/useMedia';

export interface AgendaPrefs extends CalendarPrefs {
  /** One's own events left out of the views (« Mon agenda » unticked). */
  readonly hideOwn: boolean;
  /** Labels whose events are left out of the views. */
  readonly hiddenLabels: readonly string[];
  /** Browser notifications asked for, on this browser (its push subscription is the server's). */
  readonly notify: boolean;
  /** What showed before « Afficher uniquement celui-ci », for « Tout afficher » (`services/shown`). */
  readonly shownBefore: ShownMemory | null;
  /** The calendar's view chosen last (`view` may be « Ma journée »): where the navigation's « Agenda » leads. */
  readonly periodView: PeriodView;
  /** A view was chosen here (Réglages, the views' switcher): until then a phone-sized window opens on the schedule, as the phone does. */
  readonly viewChosen: boolean;
}

const DEFAULTS: AgendaPrefs = { ...CALENDAR_PREFS_DEFAULTS, hideOwn: false, hiddenLabels: [], notify: false, shownBefore: null, periodView: 'week', viewChosen: false };

export const usePrefsStore = create<AgendaPrefs>(() => DEFAULTS);

const storageKey = (): string => `${getStorageName()}.calendar`;

export function loadPrefs(): void {
  let stored: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey()) ?? '{}');
    if (typeof parsed === 'object' && parsed !== null) stored = parsed as Record<string, unknown>;
  } catch {
    // Unreadable or blocked: the defaults.
  }
  const prefs = readCalendarPrefs(stored);
  usePrefsStore.setState(
    {
      ...prefs,
      hideOwn: stored.hideOwn === true,
      hiddenLabels: Array.isArray(stored.hiddenLabels) ? stored.hiddenLabels.filter((id): id is string => typeof id === 'string').slice(0, 200) : [],
      notify: stored.notify === true,
      shownBefore: readShownMemory(stored.shownBefore),
      periodView: isCalendarView(stored.periodView) && isPeriodView(stored.periodView) ? stored.periodView : isPeriodView(prefs.view) ? prefs.view : DEFAULTS.periodView,
      // Kept before this was: a view other than the default was chosen.
      viewChosen: stored.viewChosen === true || (isCalendarView(stored.view) && stored.view !== CALENDAR_PREFS_DEFAULTS.view),
    },
    true,
  );
}

export function savePrefs(patch: Partial<AgendaPrefs>): void {
  usePrefsStore.setState('view' in patch ? { ...patch, viewChosen: true } : patch);
  try {
    localStorage.setItem(storageKey(), JSON.stringify(usePrefsStore.getState()));
  } catch {
    // Blocked storage: the choice holds for this visit only.
  }
}

/** A phone-sized window now (false where `matchMedia` is missing, as in tests). */
function narrowNow(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(NARROW).matches;
}

/** The view the calendar opens on: the one chosen, else the schedule on a phone-sized window (the phone's), the default elsewhere. */
export function openingView(prefs: Pick<AgendaPrefs, 'view' | 'viewChosen'> = usePrefsStore.getState(), narrow: boolean = narrowNow()): CalendarView {
  return !prefs.viewChosen && narrow ? 'schedule' : prefs.view;
}

/** The calendar's view the navigation's « Agenda » leads to: the schedule too while none was chosen on a phone-sized window. */
export function openingPeriodView(prefs: Pick<AgendaPrefs, 'periodView' | 'viewChosen'> = usePrefsStore.getState(), narrow: boolean = narrowNow()): PeriodView {
  return !prefs.viewChosen && narrow ? 'schedule' : prefs.periodView;
}

/** `openingView`, following the window and the choice. */
export function useOpeningView(): CalendarView {
  const narrow = useMedia(NARROW);
  const view = usePrefsStore(s => s.view);
  const chosen = usePrefsStore(s => s.viewChosen);
  return openingView({ view, viewChosen: chosen }, narrow);
}

/** The days of the week the week and the month show (« Jours travaillés seulement »: the server's working days); null for all seven. */
export function useShownWeekdays(): readonly number[] | null {
  const workingDaysOnly = usePrefsStore(s => s.hideWeekends);
  const workDays = useWorkDays();
  return useMemo(() => shownWeekdays(workingDaysOnly, workDays), [workingDaysOnly, workDays]);
}

/** A label shown or left out of the views. */
export function toggleLabelShown(id: string): void {
  const hidden = usePrefsStore.getState().hiddenLabels;
  savePrefs({ hiddenLabels: hidden.includes(id) ? hidden.filter(each => each !== id) : [...hidden, id] });
}

/** Test seam. */
export function resetPrefs(): void {
  usePrefsStore.setState(DEFAULTS, true);
}
