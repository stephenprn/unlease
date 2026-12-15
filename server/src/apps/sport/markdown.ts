/**
 * Sport in a backup, as people read it: `Sport/Sport.md`, its routines (each exercise with the sets
 * aimed at), then its sessions, the newest first (when, how long, each exercise's sets as done, the
 * activity's distance, the note). Nothing when Sport holds nothing. In French, as the server's own
 * words in an archive are; weights in kilograms, as stored.
 */
import { getLocale, setLocale } from '@unlease/core/i18n';
import { APP_NAME } from '@unlease/sport/brand';
import { addSportFrench } from '@unlease/sport/i18n';
import { exerciseBook, exerciseOf } from '@unlease/sport/services/exercises';
import { pastSessions, routinesById } from '@unlease/sport/services/history';
import { routineTitle } from '@unlease/sport/services/routines';
import { elapsedSeconds, sessionTitle } from '@unlease/sport/services/session';
import { formatClockTime, formatDistance, formatLength, formatWeight } from '@unlease/sport/services/units';
import { exerciseRecordFromRecord, routineFromRecord, sessionFromRecord } from '@unlease/sport/sync/entities';
import { EXERCISE_TYPE } from '@unlease/sport/models/exercise';
import { isLiveRoutine, ROUTINE_TYPE } from '@unlease/sport/models/routine';
import { SESSION_TYPE, type SessionSet } from '@unlease/sport/models/session';
import { escapeLabel, localTime, type MarkdownFile } from '../../backup/markdown';
import type { StoredRecord } from '../../sync/records';

export const FOLDER = APP_NAME;

let frenchAdded = false;

const KINDS: Readonly<Record<SessionSet['kind'], string>> = { work: '', warmup: ' (échauffement)', drop: ' (dégressive)', failure: ' (jusqu’à l’échec)' };

/** A set as a line says it: « 40 kg × 12 », « 1:30 », « 20:00 · 5,2 km · niveau 8 ». */
function setWords(set: Pick<SessionSet, 'weight' | 'reps' | 'seconds' | 'distance' | 'level' | 'kind'>): string {
  const parts: string[] = [];
  if (set.weight !== null && set.reps !== null) parts.push(`${formatWeight(set.weight, 'kg')} × ${set.reps}`);
  else if (set.reps !== null) parts.push(`${set.reps} rép.`);
  else if (set.weight !== null) parts.push(formatWeight(set.weight, 'kg'));
  if (set.seconds !== null) parts.push(formatClockTime(set.seconds));
  if (set.distance !== null) parts.push(formatDistance(set.distance));
  if (set.level !== null) parts.push(`niveau ${set.level}`);
  return `${parts.join(' · ') || '—'}${KINDS[set.kind]}`;
}

export function sportMarkdown(all: readonly StoredRecord[]): MarkdownFile[] {
  const sessions = pastSessions(all.filter(record => record.type === SESSION_TYPE).map(sessionFromRecord));
  const routines = all.filter(record => record.type === ROUTINE_TYPE).map(routineFromRecord).filter(isLiveRoutine);
  if (sessions.length === 0 && routines.length === 0) return [];
  if (!frenchAdded) {
    addSportFrench();
    frenchAdded = true;
  }
  const before = getLocale();
  setLocale('fr');
  try {
    const book = exerciseBook(all.filter(record => record.type === EXERCISE_TYPE).map(exerciseRecordFromRecord));
    const byId = routinesById(routines);
    const lines = [`# ${FOLDER}`, ''];
    if (routines.length > 0) {
      lines.push('## Séances types', '');
      for (const routine of [...routines].sort((a, b) => (a.position < b.position ? -1 : 1))) {
        lines.push(`### ${escapeLabel(routineTitle(routine))}`, '');
        for (const entry of routine.exercises) lines.push(`- ${escapeLabel(exerciseOf(book, entry.exercise).name)} : ${entry.sets.map(setWords).join(', ')}`);
        lines.push('');
      }
    }
    if (sessions.length > 0) {
      lines.push('## Séances', '');
      for (const session of sessions) {
        lines.push(`### ${localTime(session.startedAt)} · ${escapeLabel(sessionTitle(session, byId))}`, '', `Durée : ${formatLength(elapsedSeconds(session, session.startedAt))}`);
        if (session.metrics.distance) lines.push(`Distance : ${formatDistance(session.metrics.distance)}`);
        lines.push('');
        for (const entry of session.exercises) {
          lines.push(`- ${escapeLabel(exerciseOf(book, entry.exercise).name)}`);
          for (const set of entry.sets) lines.push(`  - ${setWords(set)}`);
          if (entry.note.trim()) lines.push(`  > ${entry.note.trim()}`);
        }
        if (session.note.trim()) lines.push('', `> ${session.note.trim().split('\n').join('\n> ')}`);
        lines.push('');
      }
    }
    return [{ path: `${FOLDER}/${FOLDER}.md`, text: lines.join('\n') }];
  } finally {
    setLocale(before);
  }
}
