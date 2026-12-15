/**
 * What the views show for a range of days, from everything this phone holds: the events (their
 * occurrences, the calendars hidden or only offered left out, those known only as busy named « Occupé »), and the layers of the other apps the person keeps on
 * (`CalendarPrefs`): the contacts' birthdays, Tasks' dated tasks, the days written in pages. Pure,
 * so the views, the widgets and the tests read it the same way.
 */
import type { LineColor } from '@unlease/design/colors';
import type { CalendarPrefs } from '@unlease/calendar/models/prefs';
import { eventColor } from '@unlease/calendar/services/colors';
import { birthdaysIn, sportIn, tasksIn, type BirthdayItem, type SessionItem, type TaskItem } from '@unlease/calendar/services/layers';
import { routinesById } from '@unlease/sport/services/history';
import { selectServerRuns, useSettingsStore } from '@shared/app/store/settingsStore';
import { hiddenFeedIds, occurrencesIn, type Occurrence } from '@unlease/calendar/services/occurrences';
import { dayToInstant } from '@unlease/calendar/services/time';
import { pageDatesIn, type PageDate } from '@unlease/pages/services/pageDates';

import { eventsShown } from './shownEvents';
import { useCalendarUiStore } from './store/calendarUi';
import type { LibraryState } from './store/libraryStore';

/** One thing on a day: an occurrence, or a layer's item. */
export type AgendaItem =
  | { readonly kind: 'event'; readonly key: string; readonly occurrence: Occurrence; readonly color: LineColor | null }
  | { readonly kind: 'birthday'; readonly key: string; readonly birthday: BirthdayItem }
  | { readonly kind: 'task'; readonly key: string; readonly task: TaskItem }
  | { readonly kind: 'page'; readonly key: string; readonly page: PageDate }
  | { readonly kind: 'sport'; readonly key: string; readonly session: SessionItem };

/** The layers' colours: a birthday's, a task's, a page's (the web's too). */
export { LAYER_COLORS } from '@unlease/calendar/services/colors';

export interface Agenda {
  readonly occurrences: readonly Occurrence[];
  /** The layers' items, all of a day (birthdays, pages, a task without a time) or at a time (a task's, a page's). */
  readonly extras: readonly AgendaItem[];
}

export function agendaIn(state: LibraryState, prefs: CalendarPrefs, from: string, to: string, labelId: string | null = null): Agenda {
  const hidden = hiddenFeedIds(Object.values(state.feeds));
  // As the views name them: an event of a calendar shared « only when busy » reads « Occupé ».
  const occurrences = occurrencesIn(Object.values(eventsShown(state)), from, to, { hiddenFeeds: hidden, labelId });
  const extras: AgendaItem[] = [];
  if (labelId) return { occurrences, extras };
  if (prefs.birthdays) for (const birthday of birthdaysIn(Object.values(state.people.contacts), from, to)) extras.push({ kind: 'birthday', key: birthday.key, birthday });
  if (prefs.tasks) for (const task of tasksIn(Object.values(state.todo.tasks), from, to)) extras.push({ kind: 'task', key: task.key, task });
  if (prefs.pageDates) for (const page of pageDatesIn(state.blocks, from, to)) extras.push({ kind: 'page', key: page.key, page });
  // Sport's sessions, only while the server runs Sport.
  if (prefs.sport && selectServerRuns('sport')(useSettingsStore.getState()))
    for (const session of sportIn(Object.values(state.sport.sessions), routinesById(Object.values(state.sport.routines)), from, to, Date.now())) extras.push({ kind: 'sport', key: session.key, session });
  return { occurrences, extras };
}

/** An occurrence as an item, its colour read once: its own, a label's, a calendar's, else Réglages' colour for the person's own events. */
export function eventItem(state: LibraryState, occurrence: Occurrence, own: LineColor = useCalendarUiStore.getState().prefs.ownColor): AgendaItem {
  return { kind: 'event', key: occurrence.key, occurrence, color: eventColor(occurrence.event, state.calendarLabels, state.feeds, own) };
}

/** The day an item is on (its first day). */
export function itemDay(item: AgendaItem): string {
  switch (item.kind) {
    case 'event':
      return item.occurrence.firstDay;
    case 'birthday':
      return item.birthday.day;
    case 'task':
      return item.task.day;
    case 'page':
      return item.page.day;
    case 'sport':
      return item.session.start.slice(0, 10);
  }
}

/** Whether an item touches a day. */
export function itemOn(item: AgendaItem, day: string): boolean {
  return item.kind === 'event' ? item.occurrence.firstDay <= day && item.occurrence.lastDay >= day : itemDay(item) === day;
}

/** Where an item stands in a day's list: birthdays, a page's day, what takes the day or goes on from before, then what has a time (3). */
function rankOn(item: AgendaItem, day: string): number {
  if (item.kind === 'birthday') return 0;
  if ((item.kind === 'page' && item.page.time === null) || (item.kind === 'task' && item.task.time === null)) return 1;
  if (item.kind === 'event' && (item.occurrence.allDay || item.occurrence.firstDay < day)) return 2;
  return 3;
}

/** When an item starts on a day (ms): its start, a task's or a page's time; 0 for what takes the day. */
function startOn(item: AgendaItem, day: string): number {
  if (item.kind === 'event') return item.occurrence.startAt;
  if (item.kind === 'task') return item.task.at ?? 0;
  if (item.kind === 'sport') return dayToInstant(item.session.start.slice(0, 10)) + (Number(item.session.start.slice(11, 13)) * 60 + Number(item.session.start.slice(14, 16))) * 60_000;
  if (item.kind === 'page' && item.page.time) return dayToInstant(day) + (Number(item.page.time.slice(0, 2)) * 60 + Number(item.page.time.slice(3, 5))) * 60_000;
  return 0;
}

/** Every item of a day, in the order a list shows them: all day first (birthdays, then events), then by time. */
export function itemsOn(state: LibraryState, agenda: Agenda, day: string): AgendaItem[] {
  const all: AgendaItem[] = [...agenda.extras.filter(item => itemOn(item, day)), ...agenda.occurrences.filter(item => item.firstDay <= day && item.lastDay >= day).map(item => eventItem(state, item))];
  return all.sort((a, b) => rankOn(a, day) - rankOn(b, day) || startOn(a, day) - startOn(b, day) || a.key.localeCompare(b.key));
}

/**
 * Whether a day's item is over at `now`, as a list dims it: a day gone by is over whole; today, an
 * event that has ended and a page's moment passed. A note's reminder come is still to do (« Fait » in
 * Carnet clears it), and a birthday lasts its day.
 */
export function itemOver(item: AgendaItem, day: string, today: string, now: number): boolean {
  if (day < today) return true;
  if (day > today) return false;
  switch (item.kind) {
    case 'event':
      return item.occurrence.endAt <= now;
    case 'page':
      return item.page.time !== null && startOn(item, day) <= now;
    default:
      return false;
  }
}

/** Whether an event with a time is under way at `now`. */
export function itemUnderWay(item: AgendaItem, now: number): boolean {
  return item.kind === 'event' && !item.occurrence.allDay && item.occurrence.startAt <= now && now < item.occurrence.endAt;
}

/**
 * Where today's list draws the now line among its items (`itemsOn`): before the first with a time
 * that starts after now, else after the last; null on another day, or when nothing has a time (as
 * « Ma journée » draws it).
 */
export function nowLineAt(items: readonly AgendaItem[], day: string, today: string, now: number): number | null {
  if (day !== today) return null;
  const timed = items.map((item, index) => ({ item, index, start: timedStartOn(item, day) })).filter(({ start }) => start !== null);
  if (timed.length === 0) return null;
  return timed.find(({ start }) => start! > now)?.index ?? items.length;
}

/** When an item starts on a day as the now line counts it (ms); null for what takes the day (a birthday, a day's page, an event all day or begun before). */
export function timedStartOn(item: AgendaItem, day: string): number | null {
  return rankOn(item, day) === 3 ? startOn(item, day) : null;
}
