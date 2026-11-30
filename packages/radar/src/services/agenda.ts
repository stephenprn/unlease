/**
 * A date to come a briefing names, as Agenda's new event (`/agenda/new?…` on the web, the phone's
 * `unlease-agenda://new?…`): its form opens filled (the day, the hour when the news gives one, the
 * source as its link, the subject in its notes), and nothing is written before the person saves.
 */
import { addDays, addMinutes } from '@unlease/calendar/services/time';
import type { BriefingDate, BriefingSource } from '../models/briefing';

/** An event with an hour lasts one by default; Agenda's form lets the person change it. */
const TIMED_MINUTES = 60;

export function agendaPairs(date: BriefingDate, subjectTitle: string, source: BriefingSource | null, timeZone: string): [string, string][] {
  const start = date.time ? `${date.day}T${date.time}` : date.day;
  const end = date.time ? addMinutes(start, TIMED_MINUTES) : addDays(date.day, 1);
  const pairs: [string, string][] = [
    ['title', date.title],
    ['start', start],
    ['end', end],
  ];
  if (date.time && timeZone) pairs.push(['tz', timeZone]);
  if (source) pairs.push(['url', source.url]);
  pairs.push(['notes', subjectTitle]);
  return pairs;
}

/** The query of Agenda's new event, encoded. */
export function agendaQuery(date: BriefingDate, subjectTitle: string, source: BriefingSource | null, timeZone: string): string {
  return agendaPairs(date, subjectTitle, source, timeZone)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
}
