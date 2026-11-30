/**
 * Days and hours as Radar's screens say them: a briefing's moment (« Aujourd'hui 07:40 », « Hier
 * 18:05 », « 12 nov. »), a date to come (« lun. 8 déc. · 14:30 »), the hours a subject rings at, and
 * an end day typed as people type a date (« 19/07/2026 »).
 */
import { t } from '@unlease/core/i18n';
import { dayDelta, formatClock, formatDay, formatIsoDay, weekdayNames } from '@unlease/core/services/format';

/** When a briefing was written: today's and yesterday's by their hour, the rest by their day. */
export function briefingWhen(at: number, now: number): string {
  const delta = dayDelta(at, now);
  if (delta === 0) return t('Today {time}', { time: formatClock(at) });
  if (delta === -1) return t('Yesterday {time}', { time: formatClock(at) });
  return formatDay(at, now);
}

/** A date to come: its weekday, its day, its time when it has one. */
export function comingDay(day: string, time: string | null): string {
  const date = new Date(`${day}T12:00:00`);
  const weekday = weekdayNames()[date.getDay()] ?? '';
  const shown = `${weekday.slice(0, 3)}. ${formatIsoDay(day).replace(/\s\d{4}$/, '')}`;
  return time ? `${shown} · ${time}` : shown;
}

/** Every half hour of the day: what the hour choices offer. */
export const HALF_HOURS: readonly string[] = Array.from({ length: 48 }, (_, index) => `${String(Math.floor(index / 2)).padStart(2, '0')}:${index % 2 === 0 ? '00' : '30'}`);

/** A typed end day (`19/07/2026`, month first where the region writes it so) as `2026-07-19`; null when it is no such day. */
export function readTypedDay(typed: string, monthFirst: boolean): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(typed.trim());
  if (!match) return null;
  const [day, month] = monthFirst ? [Number(match[2]), Number(match[1])] : [Number(match[1]), Number(match[2])];
  const year = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** A stored day (`2026-07-19`) as the end field shows it. */
export function typedDayOf(day: string, monthFirst: boolean): string {
  const [year, month, date] = day.split('-');
  return monthFirst ? `${month}/${date}/${year}` : `${date}/${month}/${year}`;
}
