/**
 * « Effacer des données » in Radar (`core/services/erase`): the subjects (their briefings with them),
 * and the briefings alone (the subjects kept, searched again from now on).
 */
import { t } from '@unlease/core/i18n';
import { tombstones, type EraseChange, type ErasePart } from '@unlease/core/services/erase';
import { plural } from '@unlease/core/services/format';
import type { Briefing } from '../models/briefing';
import type { Subject } from '../models/subject';
import { BRIEFING_TYPE, SUBJECT_TYPE } from '../sync/types';

export const RADAR_ERASE_PARTS = ['subjects', 'briefings'] as const;

const liveSubjects = (subjects: readonly Subject[]): Subject[] => subjects.filter(subject => subject.deletedAt === null);
const liveBriefings = (briefings: readonly Briefing[]): Briefing[] => briefings.filter(briefing => briefing.deletedAt === null);

export function eraseParts(subjects: readonly Subject[], briefings: readonly Briefing[]): ErasePart[] {
  const subjectCount = liveSubjects(subjects).length;
  const briefingCount = liveBriefings(briefings).length;
  return [
    { id: 'subjects', title: t('Subjects'), detail: subjectCount === 0 ? t('No subjects') : t('{subjects}, with their summaries', { subjects: plural(subjectCount, 'subject') }), count: subjectCount, glyph: 'newspaper' },
    { id: 'briefings', title: t('Summaries only'), detail: briefingCount === 0 ? t('No summaries') : t('{summaries}; the subjects stay', { summaries: plural(briefingCount, 'summary', 'summaries') }), count: briefingCount, glyph: 'list' },
  ];
}

export function eraseChanges(subjects: readonly Subject[], briefings: readonly Briefing[], chosen: ReadonlySet<string>, now: number): EraseChange[] {
  const changes: EraseChange[] = [];
  const goneSubjects = chosen.has('subjects') ? liveSubjects(subjects).map(subject => subject.id) : [];
  if (goneSubjects.length > 0) changes.push(...tombstones(SUBJECT_TYPE, goneSubjects, now));
  const gone = new Set(goneSubjects);
  const goneBriefings = liveBriefings(briefings).filter(briefing => chosen.has('briefings') || gone.has(briefing.subjectId));
  if (goneBriefings.length > 0) changes.push(...tombstones(BRIEFING_TYPE, goneBriefings.map(briefing => briefing.id), now));
  return changes;
}
