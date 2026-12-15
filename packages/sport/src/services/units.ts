/**
 * Numbers as Sport shows them: weights in the person's unit (kilograms are stored, pounds only
 * shown and typed), times as a chronometer reads them, distances in kilometres or metres, a pace.
 * Written by hand in the interface's language, as the suite's `format` is.
 */
import { t } from '@unlease/core/i18n';
import { formatNumber } from '@unlease/core/services/format';
import type { WeightUnit } from '../models/settings';

/** A pound in kilograms, exactly. */
export const KG_PER_LB = 0.45359237;

/** U+00A0 between a number and its unit. */
const NBSP = '\u00a0';

/** A weight typed in the person's unit, in kilograms. */
export const toKg = (value: number, unit: WeightUnit): number => (unit === 'kg' ? value : value * KG_PER_LB);

/** A stored weight in the person's unit, to the step they lift by (a typed 45 lb reads 45 again). */
export function fromKg(kg: number, unit: WeightUnit): number {
  if (unit === 'kg') return Math.round(kg * 1000) / 1000;
  return Math.round((kg / KG_PER_LB) * 10) / 10;
}

/** What « − » and « + » take off and add: the smallest plates, 1.25 kg a side or 2.5 lb a side. */
export const weightStep = (unit: WeightUnit): number => (unit === 'kg' ? 2.5 : 5);

/** « 22,5 kg », « 45 lb ». */
export const formatWeight = (kg: number, unit: WeightUnit): string => `${formatNumber(fromKg(kg, unit), 2)}${NBSP}${unit}`;

/** The weight alone, in the unit, for a field or a big figure: « 22,5 ». */
export const weightFigure = (kg: number, unit: WeightUnit): string => formatNumber(fromKg(kg, unit), 2);

/** A chronometer: « 4:05 », « 1:02:30 ». */
export function formatClockTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** A length of time in words, for a row: « 52 min », « 1 h 05 », « 45 s ». */
export function formatLength(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  if (whole < 60) return t('{seconds} s', { seconds: whole });
  const minutes = Math.round(whole / 60);
  if (minutes < 60) return t('{minutes} min', { minutes });
  const h = Math.floor(minutes / 60);
  return t('{hours} h {minutes}', { hours: h, minutes: String(minutes % 60).padStart(2, '0') });
}

/** « 5,2 km », « 800 m ». */
export function formatDistance(metres: number): string {
  if (metres < 1000) return `${formatNumber(Math.round(metres), 0)}${NBSP}m`;
  return `${formatNumber(metres / 1000, metres < 10_000 ? 2 : 1)}${NBSP}km`;
}

/** A pace per kilometre (running, walking): « 5:12 /km »; null without both a time and a distance. */
export function formatPace(seconds: number, metres: number): string | null {
  if (seconds <= 0 || metres <= 0) return null;
  return `${formatClockTime(seconds / (metres / 1000))}${NBSP}/km`;
}

/** A speed (cycling): « 24,5 km/h »; null without both. */
export function formatSpeed(seconds: number, metres: number): string | null {
  if (seconds <= 0 || metres <= 0) return null;
  return `${formatNumber(metres / 1000 / (seconds / 3600), 1)}${NBSP}km/h`;
}

/** A weight lifted in all (« 4,2 t », « 850 kg »), in the person's unit. */
export function formatVolume(kg: number, unit: WeightUnit): string {
  if (unit === 'kg' && kg >= 10_000) return `${formatNumber(kg / 1000, 1)}${NBSP}t`;
  return `${formatNumber(Math.round(fromKg(kg, unit)), 0)}${NBSP}${unit}`;
}

/**
 * A length of time typed (a plank, a run), as the steppers show it: « 1:30 » is minutes and seconds,
 * « 1:02:30 » hours too; « 1.30 », « 1,30 » and « 1 30 » read the same, since a phone's number pad has no
 * colon. A bare number counts `bare` seconds each (1 for a plank, 60 for a run). Null when it reads as
 * no length: each part after the first is two digits under 60.
 */
export function readDuration(text: string, bare = 1): number | null {
  const parts = text.trim().split(/\s*[:.,\s\u00a0\u202f]\s*/);
  if (parts.length > 3 || parts.some(part => !/^\d+$/.test(part))) return null;
  if (parts.length === 1) return Number(parts[0]) * bare;
  if (parts.slice(1).some(part => part.length !== 2 || Number(part) >= 60)) return null;
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

/** A number typed in a field (« 22,5 », « 22.5 »), or null when it is none. */
export function readTyped(text: string): number | null {
  const cleaned = text.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) && value >= 0 ? value : null;
}
