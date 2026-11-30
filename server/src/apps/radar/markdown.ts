/**
 * Radar in a backup, as people read it: `Radar/Radar.md`, each subject followed with how often it is
 * searched, then its latest briefing (its gist, its points, its sources as links). Nothing when Radar
 * holds nothing. In French, as the server's own words in an archive are.
 */
import { getLocale, setLocale } from '@unlease/core/i18n';
import { APP_NAME } from '@unlease/radar/brand';
import { addRadarFrench } from '@unlease/radar/i18n';
import { RATE_NAMES } from '@unlease/radar/services/words';
import { sourceName } from '@unlease/radar/services/sources';
import { briefingFromRecord, subjectFromRecord } from '@unlease/radar/sync/entities';
import { BRIEFING_TYPE, SUBJECT_TYPE } from '@unlease/radar/sync/types';
import { escapeLabel, localTime, type MarkdownFile } from '../../backup/markdown';
import type { StoredRecord } from '../../sync/records';

export const FOLDER = APP_NAME;

let frenchAdded = false;

export function radarMarkdown(all: readonly StoredRecord[]): MarkdownFile[] {
  const subjects = all.filter(record => record.type === SUBJECT_TYPE).map(subjectFromRecord).filter(subject => subject.deletedAt === null && subject.trashedAt === null);
  if (subjects.length === 0) return [];
  if (!frenchAdded) {
    addRadarFrench();
    frenchAdded = true;
  }
  const briefings = all.filter(record => record.type === BRIEFING_TYPE).map(briefingFromRecord).filter(briefing => briefing.deletedAt === null);
  const before = getLocale();
  setLocale('fr');
  try {
    const lines = [`# ${FOLDER}`, ''];
    for (const subject of [...subjects].sort((a, b) => a.title.localeCompare(b.title, 'fr'))) {
      lines.push(`## ${escapeLabel(subject.title)}`, '');
      lines.push(`- Recherche : ${RATE_NAMES[subject.every]}${subject.paused ? ' (en pause)' : ''}${subject.endsOn ? `, jusqu’au ${subject.endsOn}` : ''}`);
      const latest = briefings.filter(briefing => briefing.subjectId === subject.id).sort((a, b) => b.at - a.at)[0];
      if (!latest) {
        lines.push('');
        continue;
      }
      lines.push(`- Dernières nouvelles : ${localTime(latest.at)}`, '');
      lines.push(`**${escapeLabel(latest.headline)}**`, '');
      for (const point of latest.points) lines.push(`- ${escapeLabel(point.text)}`);
      if (latest.sources.length > 0) {
        lines.push('', 'Sources :', '');
        for (const source of latest.sources) lines.push(`- [${escapeLabel(sourceName(source))} · ${escapeLabel(source.title)}](<${source.url}>)`);
      }
      lines.push('');
    }
    return [{ path: `${FOLDER}/${FOLDER}.md`, text: lines.join('\n') }];
  } finally {
    setLocale(before);
  }
}
