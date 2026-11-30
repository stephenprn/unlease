/**
 * Searching Radar, on the device: a subject's words, and those of its briefings (headline, points,
 * sources' names and titles). A hit names the subject and, when the words are in one of its
 * briefings, the newest such briefing.
 */
import { foldText, queryTerms, scoreTerms } from '@unlease/core/services/search';
import type { Briefing } from '../models/briefing';
import type { Subject } from '../models/subject';
import { sourceName } from './sources';

export interface RadarHit {
  readonly subject: Subject;
  /** The newest briefing holding the words; null when the subject's own words hold them. */
  readonly briefing: Briefing | null;
  readonly score: number;
}

export function briefingText(briefing: Briefing): string {
  return foldText([briefing.headline, ...briefing.points.map(point => point.text), ...briefing.sources.flatMap(source => [sourceName(source), source.title]), ...briefing.dates.map(date => date.title)].join('\n'));
}

/** The live subjects holding every word typed, best first. */
export function searchRadar(subjects: readonly Subject[], briefings: readonly Briefing[], query: string): RadarHit[] {
  const terms = queryTerms(query);
  if (terms.length === 0) return [];
  const hits: RadarHit[] = [];
  for (const subject of subjects) {
    if (subject.deletedAt !== null || subject.trashedAt !== null) continue;
    const title = foldText(subject.title);
    const own = scoreTerms(title, '', terms);
    if (own !== null) {
      hits.push({ subject, briefing: null, score: own + 1 });
      continue;
    }
    const found = briefings
      .filter(briefing => briefing.subjectId === subject.id && briefing.deletedAt === null)
      .sort((a, b) => b.at - a.at)
      .find(briefing => scoreTerms(title, briefingText(briefing), terms) !== null);
    if (found) hits.push({ subject, briefing: found, score: scoreTerms(title, briefingText(found), terms) ?? 0 });
  }
  return hits.sort((a, b) => b.score - a.score || (b.briefing?.at ?? 0) - (a.briefing?.at ?? 0));
}
