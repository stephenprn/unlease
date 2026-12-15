/**
 * Progress as charts draw it, the same on both clients: an exercise's best of each session over time
 * (its heaviest working set, its estimated one-rep max, its best set's volume, its reps, a hold's or
 * a run's length, a distance), an activity's distance and pace, and the weeks' sessions and time.
 * Points are in time order; the chart lays them out (`chartLayout`), so both clients draw one
 * picture.
 */
import { tx } from '@unlease/core/i18n';
import type { Track } from '../data/catalogue';
import { isLive, type Session, type SessionSet } from '../models/session';
import { addDays, dayOf, weekStart, type Day } from './days';
import { oneRepMax } from './records';

/** What an exercise's chart follows. */
export const SERIES_KINDS = ['weight', 'oneRm', 'volume', 'reps', 'seconds', 'distance'] as const;
export type SeriesKind = (typeof SERIES_KINDS)[number];

/** What a chart shows, named short enough for three side by side on a phone. */
export const SERIES_NAMES: Readonly<Record<SeriesKind, string>> = {
  weight: tx('Weight'),
  oneRm: tx('Estimated 1RM'),
  volume: tx('Volume'),
  reps: tx('Most reps'),
  seconds: tx('Time [length]'),
  distance: tx('Distance'),
};

/** The charts an exercise offers, the first shown first. */
export const TRACK_SERIES: Readonly<Record<Track, readonly SeriesKind[]>> = {
  weight: ['weight', 'oneRm', 'volume'],
  reps: ['reps', 'volume'],
  assisted: ['reps'],
  time: ['seconds'],
  cardio: ['distance', 'seconds'],
};

export interface Point {
  readonly at: number;
  readonly value: number;
  readonly sessionId: string;
}

/** What a set is worth on a chart of `kind`; null when it says nothing of it (help on an assisted machine is no weight). */
function setValue(kind: SeriesKind, track: Track, set: SessionSet): number | null {
  const weight = track === 'assisted' ? null : set.weight;
  switch (kind) {
    case 'weight':
      return weight;
    case 'oneRm':
      return weight !== null && set.reps !== null ? oneRepMax(weight, set.reps) : null;
    case 'volume':
      return weight !== null && set.reps !== null ? weight * set.reps : null;
    case 'reps':
      return set.reps;
    case 'seconds':
      return set.seconds;
    default:
      return set.distance;
  }
}

/** An exercise's best of each session for `kind` (volume: the session's whole), oldest first; warm-ups left out. */
export function exerciseSeries(sessions: readonly Session[], exercise: string, track: Track, kind: SeriesKind): Point[] {
  const points: Point[] = [];
  for (const session of sessions) {
    if (!isLive(session)) continue;
    let value: number | null = null;
    for (const entry of session.exercises) {
      if (entry.exercise !== exercise) continue;
      for (const set of entry.sets) {
        if (!set.done || set.kind === 'warmup') continue;
        const v = setValue(kind, track, set);
        if (v === null || v <= 0) continue;
        value = kind === 'volume' ? (value ?? 0) + v : Math.max(value ?? 0, v);
      }
    }
    if (value !== null) points.push({ at: session.startedAt, value, sessionId: session.id });
  }
  return points.sort((a, b) => a.at - b.at);
}

/** An activity's sessions: their distance, or their time when they count none. */
export function activitySeries(sessions: readonly Session[], activity: string, kind: 'distance' | 'seconds'): Point[] {
  return sessions
    .filter(session => isLive(session) && session.activity === activity && session.endedAt !== null)
    .map(session => ({ at: session.startedAt, value: kind === 'distance' ? (session.metrics.distance ?? 0) : Math.round((session.endedAt! - session.startedAt) / 1000), sessionId: session.id }))
    .filter(point => point.value > 0)
    .sort((a, b) => a.at - b.at);
}

export interface WeekTotal {
  /** Its Monday. */
  readonly week: Day;
  readonly sessions: number;
  readonly seconds: number;
}

/** The last `count` weeks up to `now`'s, oldest first, each with its sessions over and their time; empty weeks kept. */
export function weeklyTotals(sessions: readonly Session[], now: number, count: number): WeekTotal[] {
  const last = weekStart(dayOf(now));
  const weeks = Array.from({ length: count }, (_, index) => addDays(last, -7 * (count - 1 - index)));
  const totals = new Map(weeks.map(week => [week, { sessions: 0, seconds: 0 }]));
  for (const session of sessions) {
    if (!isLive(session) || session.endedAt === null) continue;
    const total = totals.get(weekStart(dayOf(session.startedAt)));
    if (!total) continue;
    total.sessions += 1;
    total.seconds += Math.max(0, Math.round((session.endedAt - session.startedAt) / 1000));
  }
  return weeks.map(week => ({ week, ...totals.get(week)! }));
}

/** The span a chart shows: its last months, or everything. */
export const CHART_SPANS = ['3m', '1y', 'all'] as const;
export type ChartSpan = (typeof CHART_SPANS)[number];

export const CHART_SPAN_NAMES: Readonly<Record<ChartSpan, string>> = { '3m': tx('3 months'), '1y': tx('1 year'), all: tx('All') };

/** The points within the span ending at `now`. */
export function withinSpan(points: readonly Point[], span: ChartSpan, now: number): Point[] {
  if (span === 'all') return [...points];
  const days = span === '3m' ? 91 : 365;
  const from = now - days * 86_400_000;
  return points.filter(point => point.at >= from);
}

export interface ChartLayout {
  /** Each point's place in the frame, 0 to 1 from the left and from the bottom. */
  readonly points: readonly { readonly x: number; readonly y: number; readonly point: Point }[];
  /** The values at the frame's bottom and top: round steps around what is drawn. */
  readonly low: number;
  readonly high: number;
  /** The gridlines' values, from the bottom. */
  readonly ticks: readonly number[];
}

/** A step a reader counts in: 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(range: number, steps: number): number {
  const raw = range / Math.max(1, steps);
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  const nice = unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10;
  return nice * power;
}

/**
 * Where a chart's points fall, by time across and value up, with three or four gridlines at round
 * values. A single point sits in the middle; a flat line in the frame's middle third.
 */
export function chartLayout(points: readonly Point[]): ChartLayout {
  if (points.length === 0) return { points: [], low: 0, high: 1, ticks: [] };
  const values = points.map(point => point.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    const pad = Math.max(1, Math.abs(min) * 0.1);
    min -= pad;
    max += pad;
  }
  const step = niceStep(max - min, 3);
  const low = Math.max(0, Math.floor(min / step) * step);
  const high = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let value = low; value <= high + step / 1000; value += step) ticks.push(Math.round(value * 1000) / 1000);
  const first = points[0]!.at;
  const last = points[points.length - 1]!.at;
  const span = last - first;
  return {
    low,
    high,
    ticks,
    points: points.map(point => ({ x: span > 0 ? (point.at - first) / span : 0.5, y: high > low ? (point.value - low) / (high - low) : 0.5, point })),
  };
}
