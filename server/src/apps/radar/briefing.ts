/**
 * One Radar search: the request (the subject, from when, the last briefing so nothing is told twice,
 * the web searched in every language), and the briefing read from Claude's answer. Its sources are
 * kept only when the searches brought them back (an address Claude made up never reaches a device),
 * and its points only when they rest on a source kept.
 */
import type { BetaContentBlock, MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import type { Locale } from '@unlease/core/i18n';
import { instantToWall } from '@unlease/calendar/services/time';
import { BRIEFING_LIMITS, type Briefing, type BriefingDate, type BriefingPoint, type BriefingSource } from '@unlease/radar/models/briefing';
import { SUBJECT_LIMITS } from '@unlease/radar/models/subject';
import type { Effort } from '../../config';
import { FALLBACK_BETA, LANGUAGE_NAMES, ModelError, MODULE_MAX_TOKENS, supportsServerFallback, webFetchTool, webSearchTool, type ClaudeClient } from '../../claude/client';
import type { CallUsage } from '../../claude/usage';
import { RADAR_PROMPT } from './prompt';

/** Searches one briefing may run: several languages and kinds of places. */
export const RADAR_SEARCHES = 8;
/** Pages it may fetch whole, when a result does not show what it says. */
export const RADAR_FETCHES = 2;

export interface RadarSearch {
  readonly title: string;
  readonly lang: Locale;
  /** From when news counts: the last search; null for a first one. */
  readonly since: number | null;
  readonly previous: Pick<Briefing, 'headline' | 'points' | 'sources'> | null;
  readonly now: number;
  /** The person's zone (`Europe/Paris`); '' the server's. */
  readonly timeZone: string;
  /** The subject has no emoji yet: Claude picks one with the search. */
  readonly pickEmoji: boolean;
}

/** What a briefing says, before it is a record. */
export interface Found {
  readonly news: boolean;
  readonly important: boolean;
  readonly headline: string;
  readonly points: readonly BriefingPoint[];
  readonly sources: readonly BriefingSource[];
  readonly dates: readonly BriefingDate[];
  /** The subject's emoji, when one was asked and the answer holds one. */
  readonly emoji: string | null;
}

const wall = (instant: number, zone: string): string => instantToWall(instant, zone).replace('T', ' ');

export function buildRadarRequest(search: RadarSearch, model: string, effort: Effort): MessageCreateParamsNonStreaming {
  const zone = search.timeZone;
  const lines = [
    `Language: ${LANGUAGE_NAMES[search.lang]}.`,
    `Now: ${wall(search.now, zone)}${zone ? ` (${zone})` : ''}.`,
    `<subject>${search.title}</subject>`,
    search.since === null ? 'Since: two weeks ago (first search).' : `Since: ${wall(search.since, zone)}.`,
  ];
  if (search.previous) {
    const previous = {
      headline: search.previous.headline,
      points: search.previous.points.map(point => point.text),
      sources: search.previous.sources.map(source => source.url),
    };
    lines.push(`<previous>\n${JSON.stringify(previous)}\n</previous>`);
  }
  if (search.pickEmoji) lines.push('Emoji: pick one.');
  return {
    model,
    max_tokens: MODULE_MAX_TOKENS,
    system: [{ type: 'text', text: RADAR_PROMPT, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: [{ type: 'text', text: lines.join('\n') }] }],
    output_config: { effort },
    tools: [webSearchTool(model, RADAR_SEARCHES), webFetchTool(model, RADAR_FETCHES)],
    ...(supportsServerFallback(model) ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const } : {}),
  };
}

/** Claude's words after its last search or fetch: a cited answer comes split into several text blocks. */
function closingText(content: readonly BetaContentBlock[]): string {
  let start = 0;
  content.forEach((block, index) => {
    if (block.type !== 'text' && block.type !== 'thinking' && block.type !== 'redacted_thinking') start = index + 1;
  });
  return content
    .slice(start)
    .map(block => (block.type === 'text' ? block.text : ''))
    .join('');
}

const allText = (content: readonly BetaContentBlock[]): string => content.map(block => (block.type === 'text' ? block.text : '')).join('');

/** The JSON object in a text, fenced or bare, whatever words come around it. */
export function jsonObject(text: string): Record<string, unknown> | null {
  const open = text.indexOf('{');
  const close = text.lastIndexOf('}');
  if (open < 0 || close <= open) return null;
  try {
    const value: unknown = JSON.parse(text.slice(open, close + 1));
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** An address as compared: no fragment, no trailing slash, the host in lower case. */
export function sameAddress(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return `${parsed.protocol}//${parsed.host.toLowerCase()}${parsed.pathname.replace(/\/+$/, '')}${parsed.search}`;
  } catch {
    return url.trim();
  }
}

/** Every address the turn's searches and fetches brought back: what a source may be. */
export function foundAddresses(content: readonly BetaContentBlock[]): Set<string> {
  const found = new Set<string>();
  for (const block of content) {
    if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) for (const result of block.content) found.add(sameAddress(result.url));
    if (block.type === 'web_fetch_tool_result' && block.content.type === 'web_fetch_result') found.add(sameAddress(block.content.url));
    if (block.type === 'text') for (const citation of block.citations ?? []) if (citation.type === 'web_search_result_location') found.add(sameAddress(citation.url));
  }
  return found;
}

/** Emoji that say nothing of a subject: news itself, a search. */
const BLAND_EMOJI = new Set(['📰', '🗞️', '🗞', '🔍', '🔎']);
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** One emoji, as a subject's: a single grapheme that draws as a picture (a flag's pair, a keycap and a sequence included), never a bland one. */
export function readEmoji(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const emoji = value.trim();
  if (!emoji || emoji.length > SUBJECT_LIMITS.emoji || BLAND_EMOJI.has(emoji)) return null;
  if ([...segmenter.segment(emoji)].length !== 1) return null;
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|\u20e3/u.test(emoji) ? emoji : null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const words = (value: unknown, max: number): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * The briefing in Claude's answer. Sources not among `found` are left out (when the turn brought any
 * back: the filtering search may show none); points renumbered onto those kept, and dropped when
 * none is left under them. Null when the answer cannot be read.
 */
export function readFound(answer: Record<string, unknown>, found: ReadonlySet<string>, today: string): Found | null {
  const emoji = readEmoji(answer.emoji);
  if (answer.news === false) return { news: false, important: false, headline: '', points: [], sources: [], dates: [], emoji };
  const headline = words(answer.headline, BRIEFING_LIMITS.headline);
  if (!headline || !Array.isArray(answer.points)) return null;
  const sources: BriefingSource[] = [];
  const moved = new Map<number, number>();
  const seen = new Set<string>();
  (Array.isArray(answer.sources) ? answer.sources : []).forEach((entry, at) => {
    if (!isRecord(entry) || sources.length >= BRIEFING_LIMITS.sources) return;
    const url = words(entry.url, BRIEFING_LIMITS.url);
    if (!/^https?:\/\/\S+$/i.test(url)) return;
    const key = sameAddress(url);
    if (found.size > 0 && !found.has(key)) return;
    if (seen.has(key)) {
      moved.set(at, sources.findIndex(source => sameAddress(source.url) === key));
      return;
    }
    seen.add(key);
    const lang = typeof entry.lang === 'string' && /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(entry.lang) ? entry.lang : null;
    const day = typeof entry.day === 'string' && DAY.test(entry.day) ? entry.day : null;
    moved.set(at, sources.length);
    sources.push({ url, title: words(entry.title, BRIEFING_LIMITS.sourceTitle) || url, site: words(entry.site, BRIEFING_LIMITS.site), lang, day });
  });
  const points: BriefingPoint[] = [];
  for (const entry of answer.points) {
    if (!isRecord(entry) || points.length >= BRIEFING_LIMITS.points) continue;
    const text = words(entry.text, BRIEFING_LIMITS.point);
    const cited = [...new Set((Array.isArray(entry.sources) ? entry.sources : []).map(at => (Number.isInteger(at) ? moved.get(at as number) : undefined)).filter((at): at is number => at !== undefined))];
    if (text && cited.length > 0) points.push({ text, sources: cited });
  }
  if (points.length === 0) return null;
  const dates: BriefingDate[] = [];
  for (const entry of Array.isArray(answer.dates) ? answer.dates : []) {
    if (!isRecord(entry) || dates.length >= BRIEFING_LIMITS.dates) continue;
    const day = typeof entry.day === 'string' && DAY.test(entry.day) ? entry.day : '';
    const title = words(entry.title, BRIEFING_LIMITS.dateTitle);
    // Only dates to come.
    if (day && title && day >= today) dates.push({ day, time: typeof entry.time === 'string' && HOUR.test(entry.time) ? entry.time : null, title });
  }
  return { news: true, important: answer.important === true, headline, points, sources, dates, emoji };
}

export interface Searched {
  readonly found: Found;
  readonly usage: CallUsage;
}

/** One search asked of Claude: what it found, or a `ModelError` with what it cost. */
export async function searchSubject(client: ClaudeClient, search: RadarSearch, signal: AbortSignal): Promise<Searched> {
  const { message, usage, content } = await client.within(buildRadarRequest(search, client.model, client.effort), signal);
  if (message.stop_reason === 'refusal') throw new ModelError('Search refused by Claude', usage);
  if (message.stop_reason === 'max_tokens') throw new ModelError('Incomplete answer from Claude', usage);
  if (message.stop_reason === 'pause_turn') throw new ModelError('Search too long', usage);
  const answer = jsonObject(closingText(content)) ?? jsonObject(allText(content));
  const found = answer ? readFound(answer, foundAddresses(content), instantToWall(search.now, search.timeZone).slice(0, 10)) : null;
  if (!found) throw new ModelError('Unreadable answer from Claude', usage);
  return { found, usage };
}
