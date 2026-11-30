/**
 * A briefing (`briefing`): what one search found new on a subject, written by the server alone. Its
 * gist in one sentence, a few points each resting on its sources, the sources themselves (read in
 * any language, named as they are), and the dates to come it mentions, which the person may add to
 * Agenda. A search that finds nothing new writes no briefing: the subject's `checkedAt` says it looked.
 */
import type { Locale } from '@unlease/core/i18n';

export interface BriefingPoint {
  readonly text: string;
  /** The places in `sources` it rests on. */
  readonly sources: readonly number[];
}

export interface BriefingSource {
  readonly url: string;
  /** The page's title, as it is, in its own language. */
  readonly title: string;
  /** Who published it, as people name them: « L'Équipe », « r/GrapheneOS », « X · @GrapheneOS ». */
  readonly site: string;
  /** The language it is written in (`it`, `ja`, `pt-BR`), when known: a source in another language than the briefing's says so. */
  readonly lang: string | null;
  /** The day it was published (`2026-11-29`), when the page says. */
  readonly day: string | null;
}

/** A date to come the news names: a release, a match, a launch. */
export interface BriefingDate {
  /** `2026-12-08`. */
  readonly day: string;
  /** `14:30`, when the news gives one; null: all day. */
  readonly time: string | null;
  /** What happens: « Billetterie, deuxième phase ». */
  readonly title: string;
}

export interface Briefing {
  readonly id: string;
  readonly subjectId: string;
  /** When the search ran. */
  readonly at: number;
  /** From when it looked for news: the search before it; null for a subject's first. */
  readonly since: number | null;
  readonly lang: Locale;
  /** The news in one sentence. */
  readonly headline: string;
  readonly points: readonly BriefingPoint[];
  readonly sources: readonly BriefingSource[];
  readonly dates: readonly BriefingDate[];
  /** Big news for whoever follows the subject (a release, a result, a change of plan), not a rumour or a detail. */
  readonly important: boolean;
  readonly deletedAt: number | null;
}

export const BRIEFING_LIMITS = {
  headline: 400,
  point: 500,
  points: 6,
  sources: 12,
  sourceTitle: 300,
  site: 80,
  url: 2000,
  dates: 6,
  dateTitle: 160,
  /** How many briefings a subject keeps: older ones are tombstoned by the server. */
  kept: 30,
} as const;

/** The JSON a briefing's lists may hold, bounded (`smallJson`). */
export const BRIEFING_JSON_LIMITS = {
  points: 6_000,
  sources: 12_000,
  dates: 2_000,
} as const;
