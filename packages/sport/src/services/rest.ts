/**
 * The rest between sets, the same on both clients and in the phone's engine (`mobile/sport`'s
 * `RestEngine.kt` mirrors `alertAt` number for number): a countdown from the set ticked, then its
 * end said in rising steps. Each step starts when the one before has run its seconds and keeps going
 * under the next; each rises from a quarter of its strength to the whole over its own seconds, so a
 * flash grows, a vibration hardens, a sound swells. The whole stops at the end of the last step, or
 * as soon as the person moves on. A step of 0 seconds is left out.
 *
 * A rest running is the device's own (`RestRun`), never a record: another device shows the session,
 * not its rest.
 */
import type { SportSettings } from '../models/settings';

export interface RestRun {
  readonly sessionId: string;
  /** The exercise and the set it follows. */
  readonly key: string;
  readonly index: number;
  readonly startedAt: number;
  readonly endsAt: number;
}

export const ALERT_STEPS = ['flash', 'vibrate', 'sound'] as const;
export type AlertStep = (typeof ALERT_STEPS)[number];

/** A step's strength as it starts: a quarter, rising to the whole. */
export const STEP_FLOOR = 0.25;

export interface AlertPlan {
  /** Each step's start and end, in seconds after the rest's end; absent: left out. */
  readonly steps: Partial<Record<AlertStep, { readonly from: number; readonly to: number }>>;
  /** Seconds from the rest's end to the alert's: the last step's end. */
  readonly length: number;
}

export function alertPlan(settings: Pick<SportSettings, 'flashFor' | 'vibrateFor' | 'soundFor'>): AlertPlan {
  const lengths: Record<AlertStep, number> = { flash: settings.flashFor, vibrate: settings.vibrateFor, sound: settings.soundFor };
  const steps: Partial<Record<AlertStep, { from: number; to: number }>> = {};
  let at = 0;
  for (const step of ALERT_STEPS) {
    const length = Math.max(0, lengths[step]);
    if (length === 0) continue;
    steps[step] = { from: at, to: at + length };
    at += length;
  }
  return { steps, length: at };
}

/**
 * Each step's strength `elapsed` seconds after the rest's end, 0 to 1: nothing before it starts, from
 * a quarter to the whole over its seconds, the whole after, nothing once the alert is over.
 */
export function alertAt(plan: AlertPlan, elapsed: number): Record<AlertStep, number> {
  const out: Record<AlertStep, number> = { flash: 0, vibrate: 0, sound: 0 };
  if (elapsed < 0 || elapsed >= plan.length) return out;
  for (const step of ALERT_STEPS) {
    const span = plan.steps[step];
    if (!span || elapsed < span.from) continue;
    const rise = Math.min(1, (elapsed - span.from) / (span.to - span.from));
    out[step] = STEP_FLOOR + (1 - STEP_FLOOR) * rise;
  }
  return out;
}

/** A rest started now, for `seconds`. */
export const startRest = (sessionId: string, key: string, index: number, seconds: number, now: number): RestRun => ({ sessionId, key, index, startedAt: now, endsAt: now + seconds * 1000 });

/** Seconds left, rounded up (« 0:01 » until it is over); negative once over: how long ago it ended. */
export const restLeft = (rest: RestRun, now: number): number => Math.ceil((rest.endsAt - now) / 1000);

/** A rest given more or less time (« +15 s », « −15 s »), never ending before now. */
export const shiftRest = (rest: RestRun, seconds: number, now: number): RestRun => ({ ...rest, endsAt: Math.max(now, rest.endsAt + seconds * 1000) });

/** How far through its rest, 0 to 1, for its ring. */
export const restProgress = (rest: RestRun, now: number): number => Math.min(1, Math.max(0, (now - rest.startedAt) / Math.max(1, rest.endsAt - rest.startedAt)));

/** What « −15 s » and « +15 s » change. */
export const REST_NUDGE = 15;
