/**
 * What Radar says of a subject and its briefings, on both clients: how often it is searched, when it
 * last was and will be, what a search costs, and why one failed.
 */
import { localized, t, tx } from '@unlease/core/i18n';
import { formatIsoDay, formatUsd } from '@unlease/core/services/format';
import { CLAUDE_COST_PER_WEB_SEARCH, type ClaudeModel } from '@unlease/core/sync/settings';
import type { RefreshRate, Subject } from '../models/subject';
import { SEARCHES_PER_MONTH } from './schedule';

/** How often, as a choice reads. */
export const RATE_NAMES: Readonly<Record<RefreshRate, string>> = localized({
  '6h': tx('Every 6 hours'),
  '12h': tx('Twice a day'),
  day: tx('Every day'),
  '2days': tx('Every other day'),
  week: tx('Every week'),
  manual: tx('Only when I ask'),
});

/** The choices in their order, the default first after the more frequent ones. */
export const RATE_CHOICES: readonly RefreshRate[] = ['6h', '12h', 'day', '2days', 'week', 'manual'];

/**
 * What one search costs, in US dollars, a guess rounded up: up to six web searches ($0.01 each), what
 * they bring back to read (about 40 000 tokens) and a short briefing written.
 */
export const COST_PER_SEARCH: Readonly<Record<ClaudeModel, number>> = {
  'claude-opus-5-5': CLAUDE_COST_PER_WEB_SEARCH['claude-opus-5-5'] * 1.3,
  'claude-sonnet-5-5': CLAUDE_COST_PER_WEB_SEARCH['claude-sonnet-5-5'] * 1.3,
  'claude-haiku-5-5': CLAUDE_COST_PER_WEB_SEARCH['claude-haiku-5-5'] * 1.3,
};

/** About what a subject costs a month at this rate: « About $4.70 a month », or what one search costs when it is searched on demand. */
export function costLine(rate: RefreshRate, model: ClaudeModel): string {
  const once = COST_PER_SEARCH[model];
  if (rate === 'manual') return t('About {cost} per search', { cost: formatUsd(once) });
  return t('About {cost} a month', { cost: formatUsd(once * SEARCHES_PER_MONTH[rate]) });
}

/** The server's reasons a search failed (English keys, `server/src/apps/radar`), as the apps show them. */
export function searchError(error: string): string {
  return t(error);
}

/** What the subject's line says of how it is followed: « Chaque jour · à 08:00 », « En pause », « Terminé le 19 juil. ». */
export function followWords(subject: Pick<Subject, 'every' | 'paused' | 'notify' | 'endsOn'>, hour: string, over: boolean): string {
  if (over && subject.endsOn) return t('Followed until {day}', { day: formatIsoDay(subject.endsOn) });
  if (subject.paused) return t('Paused');
  const parts = [RATE_NAMES[subject.every]];
  if (subject.notify && subject.every !== 'manual') parts.push(t('notified at {hour}', { hour }));
  if (subject.endsOn) parts.push(t('until {day}', { day: formatIsoDay(subject.endsOn) }));
  return parts.join(' · ');
}
