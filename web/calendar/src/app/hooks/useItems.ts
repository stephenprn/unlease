/**
 * What the views draw for a range of days: the occurrences of the events shown (one's own but the
 * labels unticked here, the calendars shown), and the layers of the other apps this browser shows
 * (contacts' birthdays, Tasks' dated tasks, the days written in pages), each as an occurrence of an
 * event made up for the view (its key says what it is: `birthday:…`, `task:…`, `page-date:…`),
 * so every view lays them out the same way.
 */
import { useMemo } from 'react';

import { t } from '@unlease/core/i18n';
import type { LineColor } from '@unlease/design/colors';
import { isOwn, type CalendarEvent } from '@unlease/calendar/models/events';
import { eventColor, LAYER_COLORS as LAYERS } from '@unlease/calendar/services/colors';
import { birthdayTitle } from '@unlease/calendar/services/eventText';
import { birthdaysIn, sportIn, tasksIn } from '@unlease/calendar/services/layers';
import { routinesById } from '@unlease/sport/services/history';
import { compareOccurrences, hiddenFeedIds, occurrencesIn, type Occurrence } from '@unlease/calendar/services/occurrences';
import { busyTitled, busyTitledMap } from '@unlease/calendar/services/sharedCalendars';
import { addDays, addMinutes, dayToInstant, isDay } from '@unlease/calendar/services/time';
import { pageDatesIn } from '@unlease/pages/services/pageDates';

import { useContactsStore } from '@contacts/app/store/library';
import { useCalendarStore } from '../store/library';
import { usePageBlocksStore } from '../store/pageBlocks';
import { useTasksLayerStore } from '../store/tasksLayer';
import { useSportLayerStore } from '../store/sportLayer';
import { serverRuns } from '@shared/app/apps';
import { useSettingsStore } from '@shared/app/store/settings';
import { usePrefsStore, type AgendaPrefs } from '../store/prefs';

export type ItemKind = 'event' | 'birthday' | 'task' | 'page' | 'sport';

/** What an occurrence's key says it is. */
export function kindOf(key: string): ItemKind {
  if (key.startsWith('birthday:')) return 'birthday';
  if (key.startsWith('task:')) return 'task';
  if (key.startsWith('page-date:')) return 'page';
  if (key.startsWith('sportSession:')) return 'sport';
  return 'event';
}

/** The colours of the layers, the phone's too (`calendar/services/colors`). */
export const LAYER_COLORS: Readonly<Record<Exclude<ItemKind, 'event'>, LineColor>> = LAYERS;

/** An event made up for a layer's item: shown, never stored. */
function made(key: string, title: string, start: string, end: string): CalendarEvent {
  return {
    id: key,
    title,
    description: '',
    place: '',
    start,
    end,
    timeZone: '',
    rrule: '',
    exdates: [],
    recurringId: null,
    originalStart: '',
    reminders: [],
    labelIds: [],
    contactIds: [],
    files: [],
    feedId: null,
    uid: '',
    url: '',
    color: null,
    dayOff: false,
    trashedAt: null,
    createdAt: 0,
    deletedAt: null,
    editedAt: 0,
  };
}

/** A layer's item as an occurrence: a whole day, or from a time for half an hour, or to its own end (`timedEnd`, a session). */
function layerOccurrence(key: string, title: string, start: string, end: string, timedEnd = false): Occurrence {
  const event = made(key, title, start, end);
  const allDay = isDay(start);
  const startAt = dayToInstant(start.slice(0, 10)) + (allDay ? 0 : (Number(start.slice(11, 13)) * 60 + Number(start.slice(14, 16))) * 60_000);
  const endAt = allDay ? dayToInstant(end) : timedEnd ? dayToInstant(end.slice(0, 10)) + (Number(end.slice(11, 13)) * 60 + Number(end.slice(14, 16))) * 60_000 : startAt + 30 * 60_000;
  return { key, event, seriesId: key, occurrence: start, repeats: false, allDay, start, end, startAt, endAt, firstDay: start.slice(0, 10), lastDay: allDay ? addDays(end, -1) : timedEnd ? end.slice(0, 10) : start.slice(0, 10) };
}

/** Whether one's own event is left out by what is unticked here. */
export function ownHidden(event: CalendarEvent, prefs: Pick<AgendaPrefs, 'hideOwn' | 'hiddenLabels'>, labels: Readonly<Record<string, { readonly deletedAt: number | null }>>): boolean {
  if (!isOwn(event)) return false;
  const worn = event.labelIds.filter(id => labels[id]?.deletedAt === null);
  if (worn.length === 0) return prefs.hideOwn;
  return worn.every(id => prefs.hiddenLabels.includes(id));
}

/** The occurrences (and layers' items) touching the days [from, to), sorted. */
type ItemsIn = (from: string, to: string) => Occurrence[];

/** What the items are read from, the same function while none of it changes: read only what decides them, not the stores whole. */
function useItemsIn(): ItemsIn {
  const events = useCalendarStore(s => s.events);
  const labels = useCalendarStore(s => s.labels);
  const feeds = useCalendarStore(s => s.feeds);
  const hideOwn = usePrefsStore(s => s.hideOwn);
  const hiddenLabels = usePrefsStore(s => s.hiddenLabels);
  const birthdays = usePrefsStore(s => s.birthdays);
  const showTasks = usePrefsStore(s => s.tasks);
  const pageDates = usePrefsStore(s => s.pageDates);
  // Sport's sessions, only while the server runs Sport.
  const sportOn = usePrefsStore(s => s.sport);
  const sportRuns = useSettingsStore(s => serverRuns('sport', s));
  const showSport = sportOn && sportRuns;
  const sessions = useSportLayerStore(s => s.sessions);
  const routines = useSportLayerStore(s => s.routines);
  const contacts = useContactsStore(s => s.contacts);
  const tasks = useTasksLayerStore(s => s.tasks);
  const blocks = usePageBlocksStore(s => s.blocks);
  return useMemo(() => {
    const hiddenFeeds = hiddenFeedIds(Object.values(feeds));
    // An event of a calendar shared « only when busy » has no title: « Occupé ».
    const list = busyTitled(Object.values(events), feeds, t('Busy'));
    const hidden = { hideOwn, hiddenLabels };
    return (from, to) => {
      const out = occurrencesIn(list, from, to, { hiddenFeeds }).filter(item => !ownHidden(item.event, hidden, labels));
      if (birthdays) {
        for (const birthday of birthdaysIn(Object.values(contacts), from, to)) out.push(layerOccurrence(birthday.key, birthdayTitle(birthday.name, birthday.age), birthday.day, addDays(birthday.day, 1)));
      }
      if (showTasks) {
        // A task without a time lies on its whole day; one with a time at its moment, as Google Calendar lays tasks.
        for (const task of tasksIn(Object.values(tasks), from, to)) {
          const start = task.time ? `${task.day}T${task.time}` : task.day;
          out.push(layerOccurrence(task.key, task.title || t('Untitled task'), start, task.time ? addMinutes(start, 30) : addDays(task.day, 1)));
        }
      }
      if (pageDates) {
        for (const date of pageDatesIn(blocks, from, to)) {
          const start = date.time ? `${date.day}T${date.time}` : date.day;
          out.push(layerOccurrence(date.key, date.title || t('Untitled'), start, date.time ? addMinutes(start, 30) : addDays(date.day, 1)));
        }
      }
      if (showSport) {
        for (const session of sportIn(Object.values(sessions), routinesById(Object.values(routines)), from, to, Date.now())) out.push(layerOccurrence(session.key, session.title, session.start, session.end, true));
      }
      return out.sort(compareOccurrences);
    };
  }, [events, labels, feeds, hideOwn, hiddenLabels, birthdays, showTasks, pageDates, showSport, contacts, tasks, blocks, sessions, routines]);
}

/** The occurrences (and layers' items) touching the days [from, to). */
export function useItems(from: string, to: string): readonly Occurrence[] {
  const itemsIn = useItemsIn();
  return useMemo(() => itemsIn(from, to), [itemsIn, from, to]);
}

/** How far ahead `useNextBusyDay` looks at first; each look after goes twice as far. */
const FIRST_LOOK = 30;

/**
 * The first day from `from` on, within `days`, that something touches (its first day: one begun
 * earlier and still going counts too); null when nothing does. Looked for a month ahead first, then
 * twice as far each time, so a busy calendar is not counted a year ahead to find tomorrow.
 */
export function useNextBusyDay(from: string, days: number): string | null {
  const itemsIn = useItemsIn();
  return useMemo(() => {
    const end = addDays(from, days);
    let start = from;
    for (let span = FIRST_LOOK; start < end; span *= 2) {
      const stop = addDays(start, span) < end ? addDays(start, span) : end;
      const found = itemsIn(start, stop);
      // Whatever touches a later stretch begins after all that touches this one: the first found is the first.
      if (found.length > 0) return found.reduce((first, item) => (item.firstDay < first ? item.firstDay : first), found[0]!.firstDay);
      start = stop;
    }
    return null;
  }, [itemsIn, from, days]);
}

/** The colour an occurrence is painted in: its own, a label's, a calendar's, a layer's, else Réglages' colour for your events. */
export function useColorOf(): (item: Occurrence) => LineColor {
  const { labels, feeds } = useCalendarStore();
  const own = usePrefsStore(s => s.ownColor);
  return useMemo(
    () => (item: Occurrence) => {
      const kind = kindOf(item.key);
      return kind === 'event' ? eventColor(item.event, labels, feeds, own) : LAYER_COLORS[kind];
    },
    [labels, feeds, own],
  );
}

/** The library's events as a page or a card names them: one of a calendar shared « only when busy » reads « Occupé ». */
export function useEventsShown(): Readonly<Record<string, CalendarEvent>> {
  const events = useCalendarStore(s => s.events);
  const feeds = useCalendarStore(s => s.feeds);
  return useMemo(() => busyTitledMap(events, feeds, t('Busy')), [events, feeds]);
}
