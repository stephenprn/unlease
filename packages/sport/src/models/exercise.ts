/**
 * One's own word on an exercise (`sportExercise`): an exercise of one's own (a machine the catalogue
 * does not know, « Presse à mollets de la salle »), or what one keeps of a catalogue's exercise: its
 * rest, how the machine is set (« Siège 4, dossier 2 »), whether it is hidden from the picker. A
 * catalogue exercise's record has an id derived from it (`exerciseRecordId`), so two devices keeping
 * a setting for it write one record.
 */
import { derivedId } from '@unlease/core/services/ids';
import type { Muscle, Track } from '../data/catalogue';

export const EXERCISE_TYPE = 'sportExercise';

export interface ExerciseRecord {
  readonly id: string;
  /** The catalogue's exercise it speaks of; null for one's own. */
  readonly base: string | null;
  /** One's own exercise's name ('' for a catalogue's: the catalogue names it). */
  readonly name: string;
  readonly muscle: Muscle;
  /** Its equipment's id in the catalogue, or null. */
  readonly equipment: string | null;
  readonly track: Track;
  /** Seconds between its sets; null: the settings'. */
  readonly rest: number | null;
  /** How the machine is set, shown as it is done. */
  readonly setting: string;
  readonly hidden: boolean;
  readonly createdAt: number;
  readonly deletedAt: number | null;
  readonly editedAt: number;
}

/**
 * An exercise as the screens show it: the catalogue's or one's own, with what one keeps of it.
 * Its `id` is what a session stores: the catalogue's id, or one's own record's.
 */
export interface Exercise {
  readonly id: string;
  /** Shown, in the interface's language. */
  readonly name: string;
  readonly muscle: Muscle;
  readonly equipment: readonly string[];
  readonly track: Track;
  readonly rest: number | null;
  readonly setting: string;
  readonly hidden: boolean;
  readonly custom: boolean;
}

export const EXERCISE_LIMITS = { name: 80, setting: 120 } as const;

/** The record keeping one's word on a catalogue exercise: the same id on every device. */
export const exerciseRecordId = (base: string): string => derivedId(`sportExercise:${base}`);
