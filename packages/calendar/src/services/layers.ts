/**
 * What the calendar shows of the other apps, each a layer one can hide (`CalendarPrefs`): the
 * contacts' birthdays (Contacts), the tasks with a day (Tasks, as Google Calendar shows Google
 * Tasks'), the sessions of sport (Sport, off until Réglages turns it on). Pages' dates come from Pages' package (`pages/services/pageDates`), which sits above
 * this one.
 */
import type { Contact } from '@unlease/contacts/models/contacts';
import { readBirthday } from '@unlease/contacts/services/birthdays';
import { contactName } from '@unlease/contacts/services/names';
import { isOpen, type Task } from '@unlease/tasks/models/task';
import type { Routine } from '@unlease/sport/models/routine';
import type { Session } from '@unlease/sport/models/session';
import { sessionsIn as sportSessionsIn } from '@unlease/sport/services/agenda';
import type { Day } from '../models/events';
import { daysInMonth, dayKey, instantToWall, wallToInstant } from './time';

export interface BirthdayItem {
  /** `birthday:<contact>:<day>`. */
  readonly key: string;
  readonly contactId: string;
  readonly name: string;
  readonly day: Day;
  /** The age turned that day, when the year is known. */
  readonly age: number | null;
}

/** Every birthday of the live contacts in [from, to); a 29 February falls on the 28th in other years. */
export function birthdaysIn(contacts: Iterable<Contact>, from: Day, to: Day): BirthdayItem[] {
  const out: BirthdayItem[] = [];
  const firstYear = Number(from.slice(0, 4));
  const lastYear = Number(to.slice(0, 4));
  for (const contact of contacts) {
    if (contact.deletedAt !== null || contact.trashedAt !== null || contact.mergedInto) continue;
    const birthday = readBirthday(contact.birthday);
    if (!birthday) continue;
    for (let year = firstYear; year <= lastYear; year += 1) {
      const day = dayKey(year, birthday.month, Math.min(birthday.day, daysInMonth(year, birthday.month)));
      if (day < from || day >= to) continue;
      const age = birthday.year !== null && year > birthday.year ? year - birthday.year : null;
      out.push({ key: `birthday:${contact.id}:${day}`, contactId: contact.id, name: contactName(contact), day, age });
    }
  }
  return out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.name.localeCompare(b.name)));
}

export interface TaskItem {
  /** `task:<task>`. */
  readonly key: string;
  readonly taskId: string;
  readonly title: string;
  readonly day: Day;
  /** `14:30`: its time that day, a moment; null for the day. */
  readonly time: string | null;
  /** That moment, on this device (a task's day and time float with the person); null for the day. */
  readonly at: number | null;
  readonly starred: boolean;
}

/**
 * Tasks' open tasks whose own day is in [from, to) (their next day for one that comes back on a
 * calendar's rhythm): neither done, in the bin, gone, nor a subtask (its parent stands for it).
 */
export function tasksIn(tasks: Iterable<Task>, from: Day, to: Day): TaskItem[] {
  const out: TaskItem[] = [];
  for (const task of tasks) {
    if (!isOpen(task) || task.parentId !== null || task.due === null || task.due < from || task.due >= to) continue;
    if (task.repeat && task.repeat.mode !== 'schedule') continue;
    const at = task.time ? wallToInstant(`${task.due}T${task.time}`, '') : null;
    out.push({ key: `task:${task.id}`, taskId: task.id, title: task.title.trim(), day: task.due, time: task.time, at, starred: task.starred });
  }
  return out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : (a.at ?? 0) - (b.at ?? 0) || a.title.localeCompare(b.title)));
}

export interface SessionItem {
  /** `sportSession:<session>`. */
  readonly key: string;
  readonly sessionId: string;
  readonly title: string;
  /** Its start and end as wall times on this device (`2026-12-15T18:30`); its end now while it runs. */
  readonly start: string;
  readonly end: string;
  readonly running: boolean;
}

/**
 * Sport's sessions touching the days [from, to), each from its start to its end (to now while it
 * runs), named as Sport's history names them. They happened where the phone was: their times are
 * read on this device's clock.
 */
export function sportIn(sessions: Iterable<Session>, routines: ReadonlyMap<string, Routine>, from: Day, to: Day, now: number): SessionItem[] {
  return sportSessionsIn(sessions, routines, wallToInstant(from, ''), wallToInstant(to, ''), now).map(item => ({
    key: item.key,
    sessionId: item.sessionId,
    title: item.title,
    start: instantToWall(item.start, '').slice(0, 16),
    end: instantToWall(item.end, '').slice(0, 16),
    running: item.running,
  }));
}
