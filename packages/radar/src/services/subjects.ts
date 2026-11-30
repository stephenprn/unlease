/**
 * Radar's subjects as the home lays them out: the chips' order (the subjects with something unread
 * first, newest news first, then the others by their latest news, then the paused and the finished),
 * and each subject's briefings, newest first.
 */
import type { Briefing } from '../models/briefing';
import type { RadarSettings } from '../models/settings';
import type { Subject } from '../models/subject';
import { isUnread, isOver } from './schedule';

export interface SubjectState {
  readonly subject: Subject;
  /** Newest first. */
  readonly briefings: readonly Briefing[];
  readonly unread: boolean;
  /** Not searched on its own any more: paused, or past its last day. */
  readonly resting: boolean;
}

/** Each live subject with its briefings, in the chips' order. */
export function subjectStates(subjects: readonly Subject[], briefings: readonly Briefing[], settings: RadarSettings, now: number): SubjectState[] {
  const bySubject = new Map<string, Briefing[]>();
  for (const briefing of briefings) {
    if (briefing.deletedAt !== null) continue;
    const list = bySubject.get(briefing.subjectId);
    if (list) list.push(briefing);
    else bySubject.set(briefing.subjectId, [briefing]);
  }
  const states = subjects
    .filter(subject => subject.deletedAt === null && subject.trashedAt === null)
    .map(subject => {
      const own = (bySubject.get(subject.id) ?? []).sort((a, b) => b.at - a.at);
      const latest = own[0];
      return {
        subject,
        briefings: own,
        unread: latest !== undefined && isUnread(subject, latest),
        resting: subject.paused || isOver(subject, now, settings.timeZone),
      };
    });
  const latestAt = (state: SubjectState): number => state.briefings[0]?.at ?? state.subject.createdAt;
  return states.sort((a, b) => Number(a.resting) - Number(b.resting) || Number(b.unread) - Number(a.unread) || latestAt(b) - latestAt(a) || a.subject.title.localeCompare(b.subject.title));
}

/** The subjects in the bin, the latest binned first. */
export function binnedSubjects(subjects: readonly Subject[]): Subject[] {
  return subjects.filter(subject => subject.deletedAt === null && subject.trashedAt !== null).sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0));
}

/** How many subjects hold something unread: the app's count. */
export function unreadCount(states: readonly SubjectState[]): number {
  return states.filter(state => state.unread).length;
}
