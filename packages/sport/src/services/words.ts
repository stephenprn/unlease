/**
 * What a set says in a row, the same on both clients: « 60 kg × 10 », « +10 kg × 8 » (a load added to
 * the body), « −25 kg × 8 » (help on an assisted machine), « 1:30 » (a hold), « 20:00 · 3,2 km ·
 * niveau 8 » (cardio). Weights in the person's unit.
 */
import { t } from '@unlease/core/i18n';
import type { Track } from '../data/catalogue';
import type { SetValues } from '../models/session';
import type { WeightUnit } from '../models/settings';
import { formatClockTime, formatDistance, weightFigure } from './units';

const NBSP = ' ';

export function setWords(set: SetValues, track: Track, unit: WeightUnit): string {
  const parts: string[] = [];
  const weight = set.weight !== null && set.weight > 0 ? `${track === 'assisted' ? '−' : track === 'reps' ? '+' : ''}${weightFigure(set.weight, unit)}${NBSP}${unit}` : null;
  if (track === 'cardio') {
    if (set.seconds !== null) parts.push(formatClockTime(set.seconds));
    if (set.distance !== null) parts.push(formatDistance(set.distance));
    if (set.level !== null) parts.push(t('level {level}', { level: set.level }));
  } else if (track === 'time') {
    if (set.seconds !== null) parts.push(formatClockTime(set.seconds));
    if (weight) parts.push(weight);
  } else {
    if (weight && set.reps !== null) return t('{weight} × {reps}', { weight, reps: set.reps });
    if (set.reps !== null) parts.push(t('{reps} reps', { reps: set.reps }));
    if (weight) parts.push(weight);
  }
  return parts.join(' · ') || '–';
}
