/**
 * Sport's sessions as Agenda shows them, when Réglages turns its « Sport » layer on (and the server
 * runs Sport): each session over, or running, as a block from its start to its end (to now while it
 * runs), named as the history names it. Agenda reads this; Sport never reads Agenda.
 */
import type { Routine } from '../models/routine';
import { isLive, type Session } from '../models/session';
import type { SportArt } from '../data/catalogue';
import { sessionLook } from './history';

export interface SessionItem {
  /** `sportSession:<id>`. */
  readonly key: string;
  readonly sessionId: string;
  readonly title: string;
  readonly art: SportArt;
  readonly start: number;
  /** Its end, or now while it runs (never before a minute after its start, so it can be drawn). */
  readonly end: number;
  readonly running: boolean;
}

/** The sessions overlapping [from, to), by their start. */
export function sessionsIn(sessions: Iterable<Session>, routines: ReadonlyMap<string, Routine>, from: number, to: number, now: number): SessionItem[] {
  const out: SessionItem[] = [];
  for (const session of sessions) {
    if (!isLive(session)) continue;
    const end = Math.max(session.endedAt ?? now, session.startedAt + 60_000);
    if (end <= from || session.startedAt >= to) continue;
    const look = sessionLook(session, routines);
    out.push({ key: `sportSession:${session.id}`, sessionId: session.id, title: look.title, art: look.art, start: session.startedAt, end, running: session.endedAt === null });
  }
  return out.sort((a, b) => a.start - b.start);
}
