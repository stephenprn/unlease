/**
 * A person's calendar shared with other people of the server (`calendarShare`, `models/events.ts`),
 * as both clients show and write it: the owner's side (who they share with, how much, where each
 * invitation stands) and the other person's (the invitations waiting for an answer, the calendars
 * accepted, an event known only as « Occupé »). The server does the rest (`server/src/sharing/calendars.ts`):
 * it lays the invitation in the other person's Agenda and, once accepted, keeps their copy of the
 * owner's events.
 *
 * Every change is a plain record write, so it works offline: the owner writes their `calendarShare`
 * (never its `state`, the server's); the other person sets `accepted` on the calendar laid for them,
 * or deletes it (declined, or no longer wanted).
 */
import { localized, t, tx } from '@unlease/core/i18n';
import { plural } from '@unlease/core/services/format';
import { createId } from '@unlease/core/services/ids';
import type { StatusLine } from '@unlease/core/services/admin';
import type { Person } from '@unlease/core/sync/accounts';

import { isInvitation, personOfFeed, type CalendarEvent, type CalendarFeed, type CalendarShare, type ShareDetail, type ShareState } from '../models/events';
import { shareFields } from '../sync/entities';

/** A record's fields to set, as the clients' `writeLocal` takes them. */
export interface ShareChange {
  readonly type: 'calendarShare' | 'calendarFeed';
  readonly id: string;
  readonly patch: Record<string, unknown>;
}

/** How much is shared, as a choice names it and as a line says it. */
export const SHARE_DETAIL_NAMES: Record<ShareDetail, string> = localized({ details: tx('Every detail'), busy: tx('Only when busy') });
export const SHARE_DETAIL_HELP: Record<ShareDetail, string> = localized({
  details: tx('Titles, places, descriptions: everything but your reminders, labels, files and the people of an event.'),
  busy: tx('When you are busy, never with what: each event shows as “Busy”.'),
});

/** Where an invitation stands, in a word. */
export const SHARE_STATE_NAMES: Record<ShareState, string> = localized({ pending: tx('Waiting for an answer'), accepted: tx('Accepted'), declined: tx('Declined') });

/** « Partager mon agenda »'s « i ». */
export const CALENDAR_SHARING_INFO = tx(
  'Invite people of this server to see your calendar: your own events, never the calendars you subscribe to. They see it once they accept, in their Agenda, and can never change it. You choose how much each one sees, and stop whenever you want.',
);

// ---- the owner's side ----

/** The people one's calendar is shared with (or offered to), the oldest invitation first. */
export function liveShares(shares: Iterable<CalendarShare>): CalendarShare[] {
  return [...shares].filter(share => share.deletedAt === null).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
}

/** The people of the server one's calendar can still be offered to: not oneself, nor someone it is already offered to (one who declined can be asked again). */
export function peopleToInvite(people: readonly Person[], shares: Iterable<CalendarShare>, me: string | null): Person[] {
  const taken = new Set(liveShares(shares).filter(share => share.state !== 'declined').map(share => share.personId));
  return people.filter(person => person.id !== me && !taken.has(person.id));
}

/**
 * Inviting `person`: a new invitation. One they declined (or one left over for them) goes in the
 * same batch, so a person only ever has one, and asking again is a fresh invitation they can answer.
 */
export function inviteChanges(person: Person, detail: ShareDetail, shares: Iterable<CalendarShare>, now: number): ShareChange[] {
  const old = liveShares(shares).filter(share => share.personId === person.id);
  return [
    ...old.map((share): ShareChange => ({ type: 'calendarShare', id: share.id, patch: { deletedAt: now } })),
    { type: 'calendarShare', id: createId(now), patch: { ...shareFields({ personId: person.id, personName: person.name, personColor: person.color, detail, createdAt: now, deletedAt: null }) } },
  ];
}

/** How much one person sees, changed. */
export const detailChange = (share: CalendarShare, detail: ShareDetail): ShareChange => ({ type: 'calendarShare', id: share.id, patch: { detail } });

/** No longer shared with that person: their copy goes from all their devices. */
export const revokeChange = (share: CalendarShare, now: number): ShareChange => ({ type: 'calendarShare', id: share.id, patch: { deletedAt: now } });

/** A share's line under the person's name: « Tous les détails · En attente de réponse ». */
export function shareLine(share: CalendarShare): string {
  return `${SHARE_DETAIL_NAMES[share.detail]} · ${SHARE_STATE_NAMES[share.state]}`;
}

/** « Partager mon agenda » in one line, on Réglages' row. */
export function sharingLine(shares: Iterable<CalendarShare>): StatusLine {
  const live = liveShares(shares).filter(share => share.state !== 'declined');
  if (live.length === 0) return { tone: 'off', title: t('Shared with no one'), meta: '' };
  const names = live.slice(0, 3).map(share => share.personName).join(', ') + (live.length > 3 ? '…' : '');
  const waiting = live.filter(share => share.state === 'pending').length;
  return { tone: 'ok', title: t('Shared with {names}', { names }), meta: waiting > 0 ? plural(waiting, 'invitation waiting', 'invitations waiting') : '' };
}

// ---- the other person's side ----

/** The invitations waiting for this person's answer, the oldest first. */
export function invitations(feeds: Iterable<CalendarFeed>): CalendarFeed[] {
  return [...feeds].filter(isInvitation).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
}

/** Whether a calendar is one of the calendars a navigation lists: every live one but an invitation not answered. */
export const isListedFeed = (feed: CalendarFeed): boolean => feed.deletedAt === null && !isInvitation(feed);

/** Whether a calendar is another person's, accepted. */
export const isPersonFeed = (feed: CalendarFeed): boolean => feed.kind === 'person' && feed.accepted && feed.deletedAt === null;

/** Yes to an invitation: the server copies the owner's events in. */
export const acceptChange = (feed: CalendarFeed): ShareChange => ({ type: 'calendarFeed', id: feed.id, patch: { accepted: true, hidden: false } });

/** No to an invitation, or a person's calendar no longer wanted: it goes, and its owner is told. */
export const declineChange = (feed: CalendarFeed, now: number): ShareChange => ({ type: 'calendarFeed', id: feed.id, patch: { deletedAt: now } });

/** What an invitation offers, in a sentence: « Léa vous propose de voir son agenda, avec tous les détails. » */
export function invitationWords(feed: CalendarFeed): string {
  return feed.detail === 'busy' ? t('{name} offers to show you when they are busy.', { name: feed.name }) : t('{name} offers to show you their calendar.', { name: feed.name });
}

/** A person's calendar in a line, under its name: what its owner lets this person see. */
export function personFeedLine(feed: CalendarFeed): string {
  return feed.detail === 'busy' ? t('Shared by {name} · only when busy', { name: feed.name }) : t('Shared by {name}', { name: feed.name });
}

/** The face of a person's calendar: its owner as the calendar names them, in the colour this person gave it. */
export function personOfCalendar(feed: CalendarFeed): Person | null {
  const id = personOfFeed(feed);
  return id ? { id, name: feed.name, color: feed.color } : null;
}

/**
 * The events as the views name them: one of a calendar shared « only when busy » has no title, and
 * reads « Occupé » (`word`, the client's translation) instead of « Sans titre ».
 */
export function busyTitled<E extends Pick<CalendarEvent, 'feedId' | 'title'>>(events: readonly E[], feeds: Readonly<Record<string, CalendarFeed>>, word: string): readonly E[] {
  const busy = new Set(Object.values(feeds).filter(feed => feed.kind === 'person' && feed.detail === 'busy').map(feed => feed.id));
  if (busy.size === 0) return events;
  return events.map(event => (event.feedId !== null && busy.has(event.feedId) && !event.title.trim() ? { ...event, title: word } : event));
}

/** One event the same way (a page opened by its id). */
export function busyTitledOne<E extends Pick<CalendarEvent, 'feedId' | 'title'>>(event: E, feeds: Readonly<Record<string, CalendarFeed>>, word: string): E {
  const feed = event.feedId !== null ? feeds[event.feedId] : undefined;
  return feed && feed.kind === 'person' && feed.detail === 'busy' && !event.title.trim() ? { ...event, title: word } : event;
}

/** A library's events the same way, by id; the same map while no calendar is shared « only when busy ». */
export function busyTitledMap<E extends Pick<CalendarEvent, 'feedId' | 'title'>>(events: Readonly<Record<string, E>>, feeds: Readonly<Record<string, CalendarFeed>>, word: string): Readonly<Record<string, E>> {
  const busy = new Set(Object.values(feeds).filter(feed => feed.kind === 'person' && feed.detail === 'busy').map(feed => feed.id));
  if (busy.size === 0) return events;
  const out: Record<string, E> = {};
  for (const [id, event] of Object.entries(events)) out[id] = event.feedId !== null && busy.has(event.feedId) && !event.title.trim() ? { ...event, title: word } : event;
  return out;
}
