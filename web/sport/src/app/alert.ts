/**
 * A rest's end said in the page, step by step as Sport's settings plan it (`services/rest`'s
 * `alertPlan`, the phone's engine the same): the screen flashes, growing (`flash`, read by the rest
 * panel each frame); the phone vibrates harder and harder where the browser can (`navigator.vibrate`:
 * Android's browsers, never a computer's); a sound swells, made here with Web Audio (no file): a soft
 * chime, a short beep or a bell, a pulse each 600 ms, each louder than the one before. A browser
 * cannot choose the headphones or the speaker: it plays where the device plays.
 */
import { alertAt, alertPlan, type AlertPlan } from '@unlease/sport/services/rest';
import type { RestSound, SportSettings } from '@unlease/sport/models/settings';

const PULSE_MS = 600;

let context: AudioContext | null = null;

/** The page's sound, made once a press allowed it (browsers keep audio silent until then). */
export function unlockSound(): void {
  try {
    if (!context && typeof AudioContext !== 'undefined') context = new AudioContext();
    if (context && context.state === 'suspended') void context.resume();
  } catch {
    context = null;
  }
}

/** One pulse of `sound` at `strength` (0 to 1). */
export function playPulse(sound: RestSound, strength: number): void {
  unlockSound();
  const audio = context;
  if (!audio) return;
  const at = audio.currentTime;
  const gain = audio.createGain();
  gain.connect(audio.destination);
  const peak = 0.06 + 0.5 * strength;
  const tones: readonly { readonly freq: number; readonly type: OscillatorType; readonly length: number; readonly share: number }[] =
    sound === 'beep'
      ? [{ freq: 1046, type: 'square', length: 0.16, share: 0.5 }]
      : sound === 'bell'
        ? [
            { freq: 660, type: 'sine', length: 1.1, share: 1 },
            { freq: 1320, type: 'sine', length: 0.6, share: 0.35 },
            { freq: 1980, type: 'sine', length: 0.35, share: 0.15 },
          ]
        : [
            { freq: 880, type: 'sine', length: 0.5, share: 1 },
            { freq: 1318.5, type: 'sine', length: 0.5, share: 0.6 },
          ];
  tones.forEach((tone, index) => {
    const osc = audio.createOscillator();
    const env = audio.createGain();
    osc.type = tone.type;
    osc.frequency.value = tone.freq;
    const start = at + (sound === 'chime' ? index * 0.12 : 0);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * tone.share), start + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, start + tone.length);
    osc.connect(env);
    env.connect(gain);
    osc.start(start);
    osc.stop(start + tone.length + 0.05);
  });
}

/** Vibrates for this pulse, harder as it goes (longer, where a browser cannot set the strength). */
function buzz(strength: number): void {
  try {
    if (typeof navigator.vibrate === 'function') navigator.vibrate(Math.round(80 + 320 * strength));
  } catch {
    // No vibrator: nothing.
  }
}

export interface AlertRun {
  /** Stops it now (the person moved on). */
  readonly stop: () => void;
}

/**
 * Says a rest's end from `endedAt` (it may have ended a little while ago: the steps pick up where
 * they are). `onFlash` hears the flash's strength each frame (0 once over).
 */
export function runAlert(endedAt: number, settings: Pick<SportSettings, 'flashFor' | 'vibrateFor' | 'soundFor' | 'sound'>, onFlash: (strength: number) => void): AlertRun {
  const plan: AlertPlan = alertPlan(settings);
  let frame = 0;
  let lastPulse = -Infinity;
  let stopped = false;
  const tick = (): void => {
    if (stopped) return;
    const elapsed = (Date.now() - endedAt) / 1000;
    const now = alertAt(plan, elapsed);
    onFlash(now.flash);
    if (elapsed >= plan.length) {
      onFlash(0);
      return;
    }
    if (performance.now() - lastPulse >= PULSE_MS) {
      lastPulse = performance.now();
      if (now.vibrate > 0) buzz(now.vibrate);
      if (now.sound > 0) playPulse(settings.sound, now.sound);
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return {
    stop: () => {
      stopped = true;
      cancelAnimationFrame(frame);
      onFlash(0);
      try {
        if (typeof navigator.vibrate === 'function') navigator.vibrate(0);
      } catch {
        // Nothing to stop.
      }
    },
  };
}
