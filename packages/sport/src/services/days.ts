/**
 * Days as Sport counts them: a session falls on the device's calendar day it started on
 * (`2026-12-15`); weeks start on Monday. Arithmetic is done on the day's numbers (in UTC, where every
 * day is 24 hours long), never on the device's clock.
 */
import { isoDayOf } from '@unlease/core/services/dates';

export type Day = string;

const MS_DAY = 86_400_000;
const pad = (value: number): string => String(value).padStart(2, '0');

const utc = (day: Day): number => {
  const [year, month, date] = day.split('-').map(Number);
  return Date.UTC(year!, month! - 1, date!);
};

const fromUtc = (at: number): Day => {
  const date = new Date(at);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
};

/** The device's calendar day at `at`. */
export const dayOf = (at: number): Day => isoDayOf(at);

export const addDays = (day: Day, count: number): Day => fromUtc(utc(day) + count * MS_DAY);

export const daysBetween = (from: Day, to: Day): number => Math.round((utc(to) - utc(from)) / MS_DAY);

/** 0 Sunday to 6 Saturday. */
export const weekdayOf = (day: Day): number => new Date(utc(day)).getUTCDay();

/** The Monday of `day`'s week. */
export const weekStart = (day: Day): Day => addDays(day, -((weekdayOf(day) + 6) % 7));

/** Midnight of `day` on this device. */
export function dayStartAt(day: Day): number {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year!, month! - 1, date!, 0, 0, 0, 0).getTime();
}
