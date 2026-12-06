/**
 * Days as Tasks counts them: floating calendar days (`2026-12-06`), the person's own wherever they
 * are, as Google Tasks keeps a task's date. Arithmetic is done on the day's numbers (in UTC, where
 * every day is 24 hours long), never on the device's clock; only « today » and a time that rings
 * are the device's.
 */
import { isoDayOf } from '@unlease/core/services/dates';
import type { Day } from '../models/task';

const MS_DAY = 86_400_000;

const pad = (value: number): string => String(value).padStart(2, '0');

const parts = (day: Day): [number, number, number] => {
  const [year, month, date] = day.split('-').map(Number);
  return [year!, month!, date!];
};

const utc = (day: Day): number => {
  const [year, month, date] = parts(day);
  return Date.UTC(year, month - 1, date);
};

const fromUtc = (at: number): Day => {
  const date = new Date(at);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
};

/** The device's calendar day at `now`. */
export const todayOf = (now: number): Day => isoDayOf(now);

/** `count` days after `day` (before it when negative). */
export const addDays = (day: Day, count: number): Day => fromUtc(utc(day) + count * MS_DAY);

/** Days from `from` to `to`: 1 when `to` is the next day. */
export const daysBetween = (from: Day, to: Day): number => Math.round((utc(to) - utc(from)) / MS_DAY);

/** Its weekday, 0 Sunday to 6 Saturday. */
export const weekdayOf = (day: Day): number => new Date(utc(day)).getUTCDay();

const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** `count` months after `day`, on the same date or the month's last when it has none (31 January, 28 February). */
export function addMonths(day: Day, count: number): Day {
  const [year, month, date] = parts(day);
  const index = year * 12 + (month - 1) + count;
  const toYear = Math.floor(index / 12);
  const toMonth = (index % 12) + 1;
  return `${toYear}-${pad(toMonth)}-${pad(Math.min(date, daysInMonth(toYear, toMonth)))}`;
}

/** The Monday of `day`'s week (weeks start on Monday). */
export const weekStart = (day: Day): Day => addDays(day, -((weekdayOf(day) + 6) % 7));

/** Midnight of `day` on this device, then `time` (`08:30`) that day: the moment a time rings. */
export function momentOf(day: Day, time: string): number {
  const [year, month, date] = parts(day);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(year, month - 1, date, hours ?? 0, minutes ?? 0, 0, 0).getTime();
}
