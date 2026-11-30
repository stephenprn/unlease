/**
 * A briefing's sources as the apps show them: who published each (its site, else the address's
 * host without « www. »), its language when it is not the briefing's, and those a point rests on.
 */
import type { Briefing, BriefingSource } from '../models/briefing';

/** The host of an address, « www. » left out; '' when it is none. */
export function hostOf(url: string): string {
  const match = /^https?:\/\/([^/?#:]+)/i.exec(url);
  return match ? match[1]!.toLowerCase().replace(/^www\./, '') : '';
}

/** Who published it, as shown: its site's name, else its host. */
export function sourceName(source: BriefingSource): string {
  return source.site || hostOf(source.url) || source.url;
}

/** Its language as a short tag when it differs from the briefing's (« IT », « JA »), else null. */
export function foreignTag(source: BriefingSource, briefing: Pick<Briefing, 'lang'>): string | null {
  if (!source.lang) return null;
  const base = source.lang.slice(0, 2).toLowerCase();
  return base === briefing.lang ? null : base.toUpperCase();
}

/** The sources in the order the briefing first cites them, then the rest. */
export function citedOrder(briefing: Briefing): number[] {
  const order: number[] = [];
  for (const point of briefing.points) for (const at of point.sources) if (!order.includes(at)) order.push(at);
  for (let at = 0; at < briefing.sources.length; at += 1) if (!order.includes(at)) order.push(at);
  return order;
}

/** How many languages its sources are in, when it says (the briefing's own counted). */
export function languageCount(briefing: Briefing): number {
  const langs = new Set(briefing.sources.map(source => source.lang?.slice(0, 2).toLowerCase()).filter((lang): lang is string => Boolean(lang)));
  return langs.size;
}
