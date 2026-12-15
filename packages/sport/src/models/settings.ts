/**
 * Sport's settings for every device (`sportSettings`, one record, id `sport`): the unit weights are
 * read in, the rest between sets, and how the end of a rest is said. Written by the first device
 * that changes them, read with their defaults before; two devices writing at once merge field by
 * field.
 *
 * The end of a rest rises in steps, each lasting its own seconds (0 leaves it out): the screen
 * flashes, growing; then the phone vibrates, harder and harder; then a sound swells, in the
 * headphones, on the speaker or both. Each step keeps going under the next, and the whole stops at
 * the end of the last one, or as soon as the person moves on.
 */
export const SPORT_SETTINGS_TYPE = 'sportSettings';
export const SPORT_SETTINGS_ID = 'sport';

export const UNITS = ['kg', 'lb'] as const;
export type WeightUnit = (typeof UNITS)[number];

/** Where the rest's sound plays: in the headphones only (silent without), on the phone's speaker only, or both. */
export const SOUND_OUTPUTS = ['headphones', 'speaker', 'both'] as const;
export type SoundOutput = (typeof SOUND_OUTPUTS)[number];

/** The rest's sounds, made on the device (no file): a soft chime, a short beep, a bell. */
export const REST_SOUNDS = ['chime', 'beep', 'bell'] as const;
export type RestSound = (typeof REST_SOUNDS)[number];

export interface SportSettings {
  readonly unit: WeightUnit;
  /** Seconds between sets, for an exercise without its own. */
  readonly rest: number;
  /** A set ticked done starts the rest. */
  readonly autoRest: boolean;
  /** The steps of a rest's end, in seconds each; 0 leaves one out. */
  readonly flashFor: number;
  readonly vibrateFor: number;
  readonly soundFor: number;
  readonly output: SoundOutput;
  readonly sound: RestSound;
}

export const SPORT_SETTINGS_DEFAULTS: SportSettings = {
  unit: 'kg',
  rest: 90,
  autoRest: true,
  flashFor: 3,
  vibrateFor: 3,
  soundFor: 3,
  output: 'headphones',
  sound: 'chime',
};

/** A rest, in seconds: from 15 to 10 minutes. */
export const REST_RANGE = { min: 15, max: 600 } as const;
/** A step of a rest's end, in seconds. */
export const STEP_RANGE = { min: 0, max: 30 } as const;
/** The rests offered first, as Jefit and Hevy offer them. */
export const REST_CHOICES = [30, 45, 60, 90, 120, 150, 180, 240, 300] as const;
/** A rest's step lengths offered. */
export const STEP_CHOICES = [0, 1, 2, 3, 5, 8, 10, 15] as const;
