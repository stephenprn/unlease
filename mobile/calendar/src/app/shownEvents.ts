/**
 * The library's events as a view, a page, a search or a widget names them (the web's `useEventsShown`):
 * an event of a calendar someone shares « only when busy » has no title, and reads « Occupé » instead
 * of « Sans titre ». The records are never changed: the word is laid over them where they are shown,
 * in the interface's language. And whether a series may be cut in two (`useSplits`).
 */
import { useMemo } from 'react';

import { getLocale, t } from '@unlease/core/i18n';
import type { CalendarEvent, CalendarFeed } from '@unlease/calendar/models/events';
import { busyTitledMap } from '@unlease/calendar/services/sharedCalendars';
import { useShareFor } from '@shared/app/sharing';

import { useLibraryStore } from './store/libraryStore';

type Events = Readonly<Record<string, CalendarEvent>>;
type Feeds = Readonly<Record<string, CalendarFeed>>;

/** The last map made: the same one while the events, the calendars and the language stay the same (the views' memos hold on its identity). */
let last: { readonly events: Events; readonly feeds: Feeds; readonly locale: string; readonly shown: Events } | null = null;

/** The events of a library's state, those known only as busy named « Occupé »; the same map while no calendar is shared that way. */
export function eventsShown(state: { readonly events: Events; readonly feeds: Feeds }): Events {
  const locale = getLocale();
  if (last && last.events === state.events && last.feeds === state.feeds && last.locale === locale) return last.shown;
  const shown = busyTitledMap(state.events, state.feeds, t('Busy'));
  last = { events: state.events, feeds: state.feeds, locale, shown };
  return shown;
}

/** A library's state with its events as shown (`eventsShown`); the same state while none is known only as busy. */
export function withShownEvents<S extends { readonly events: Events; readonly feeds: Feeds }>(state: S): S {
  const shown = eventsShown(state);
  return shown === state.events ? state : { ...state, events: shown };
}

/** `eventsShown` in a component, followed as the events and the calendars change. */
export function useEventsShown(): Events {
  const events = useLibraryStore(s => s.events);
  const feeds = useLibraryStore(s => s.feeds);
  return useMemo(() => eventsShown({ events, feeds }), [events, feeds]);
}

/**
 * Whether changing « this and the following » of a series may be offered (the web's `splits`), followed
 * as the shares change: it cuts the series in two, the second a new event. A shared series stays whole
 * (its second half would be shared with no one, and made by a member it would land in their own
 * calendar, out of everyone else's sight). A new event (no series yet) splits nothing.
 */
export function useSplits(seriesId: string | null): boolean {
  return useShareFor(seriesId ? { type: 'calendarEvent', id: seriesId } : null) === null;
}
