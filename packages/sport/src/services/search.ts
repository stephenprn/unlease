/**
 * Sport's search: a session by its name, its note or the exercises it holds, a routine by its name
 * or its exercises, accents or not (the spotlight's documents, the history's search).
 */
import { foldText, queryTerms, scoreTerms } from '@unlease/core/services/search';
import { isLiveRoutine, type Routine } from '../models/routine';
import { isLive, type Session } from '../models/session';
import { exerciseOf, type ExerciseBook } from './exercises';
import { routineTitle } from './routines';
import { sessionTitle } from './session';

export interface SessionHit {
  readonly session: Session;
  readonly score: number;
}

export function searchSessions(sessions: readonly Session[], routines: ReadonlyMap<string, Routine>, book: ExerciseBook, query: string): SessionHit[] {
  const terms = queryTerms(query);
  if (terms.length === 0) return [];
  const hits: SessionHit[] = [];
  for (const session of sessions) {
    if (!isLive(session)) continue;
    const rest = [session.note, ...session.exercises.map(entry => `${exerciseOf(book, entry.exercise).name} ${entry.note}`)].join(' ');
    const score = scoreTerms(foldText(sessionTitle(session, routines)), foldText(rest), terms);
    if (score !== null) hits.push({ session, score });
  }
  return hits.sort((a, b) => b.score - a.score || b.session.startedAt - a.session.startedAt);
}

export interface RoutineHit {
  readonly routine: Routine;
  readonly score: number;
}

export function searchRoutines(routines: readonly Routine[], book: ExerciseBook, query: string): RoutineHit[] {
  const terms = queryTerms(query);
  if (terms.length === 0) return [];
  const hits: RoutineHit[] = [];
  for (const routine of routines) {
    if (!isLiveRoutine(routine)) continue;
    const score = scoreTerms(foldText(routineTitle(routine)), foldText(routine.exercises.map(entry => exerciseOf(book, entry.exercise).name).join(' ')), terms);
    if (score !== null) hits.push({ routine, score });
  }
  return hits.sort((a, b) => b.score - a.score);
}
