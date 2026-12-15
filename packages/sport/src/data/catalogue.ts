/**
 * What a gym holds, written once for every device: the muscle groups, the machines and the free
 * weights, the exercises done with them and the activities done elsewhere (a run, a swim, a class).
 * Chosen from what commercial gyms carry (Technogym, Matrix, Life Fitness, Hammer Strength) and what
 * Strong, Hevy and Jefit list first, named as French gyms name them (« presse à cuisses », « poulie
 * haute »). Ids are stored in sessions and routines: append only, never renamed. A person's own
 * exercises are records (`sportExercise`), found beside these.
 */
import { tx } from '@unlease/core/i18n';
import type { LineColor } from '@unlease/design/colors';
import type { CollectionEmblem } from '@unlease/design/emblems';
import type { SportEmblem } from '@unlease/design/sportEmblems';

/** An emblem a routine, an activity or a muscle group wears: the suite's cut-outs or Sport's own. */
export type SportArt = SportEmblem | CollectionEmblem;

export const MUSCLES = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'core', 'glutes', 'quads', 'hamstrings', 'calves', 'full', 'cardio'] as const;
export type Muscle = (typeof MUSCLES)[number];

export const MUSCLE_NAMES: Readonly<Record<Muscle, string>> = {
  chest: tx('Chest'),
  back: tx('Back [muscle]'),
  shoulders: tx('Shoulders'),
  biceps: tx('Biceps'),
  triceps: tx('Triceps'),
  forearms: tx('Forearms'),
  core: tx('Abs and core'),
  glutes: tx('Glutes'),
  quads: tx('Quadriceps'),
  hamstrings: tx('Hamstrings'),
  calves: tx('Calves'),
  full: tx('Full body'),
  cardio: tx('Cardio [muscle]'),
};

/**
 * How an exercise is counted, set by set:
 * - `weight`: a load lifted so many times (the bench press, the leg press);
 * - `reps`: the body's own weight so many times, maybe with a load added (pull-ups, dips);
 * - `assisted`: a machine taking off part of the body's weight (assisted pull-ups): less is better;
 * - `time`: a position held (the plank), maybe with a load;
 * - `cardio`: a time on a machine or a track, with its distance and its level when there are some.
 */
export const TRACKS = ['weight', 'reps', 'assisted', 'time', 'cardio'] as const;
export type Track = (typeof TRACKS)[number];

export const EQUIPMENT_KINDS = ['cardio', 'machine', 'cable', 'free', 'bodyweight', 'accessory'] as const;
export type EquipmentKind = (typeof EQUIPMENT_KINDS)[number];

export const EQUIPMENT_KIND_NAMES: Readonly<Record<EquipmentKind, string>> = {
  cardio: tx('Cardio machines'),
  machine: tx('Machines'),
  cable: tx('Cables'),
  free: tx('Free weights'),
  bodyweight: tx('Bodyweight'),
  accessory: tx('Accessories'),
};

export interface Equipment {
  readonly id: string;
  readonly name: string;
  readonly kind: EquipmentKind;
}

const gear = (id: string, name: string, kind: EquipmentKind): Equipment => ({ id, name, kind });

/** Machines and weights, by kind, as a gym lays them out. */
export const EQUIPMENT: readonly Equipment[] = [
  gear('treadmill', tx('Treadmill'), 'cardio'),
  gear('elliptical', tx('Elliptical'), 'cardio'),
  gear('upright-bike', tx('Exercise bike'), 'cardio'),
  gear('recumbent-bike', tx('Recumbent bike'), 'cardio'),
  gear('spin-bike', tx('Indoor cycling bike'), 'cardio'),
  gear('air-bike', tx('Air bike'), 'cardio'),
  gear('rower', tx('Rowing machine'), 'cardio'),
  gear('stair-climber', tx('Stair climber'), 'cardio'),
  gear('stepper', tx('Stepper'), 'cardio'),
  gear('ski-erg', tx('Ski erg'), 'cardio'),
  gear('leg-press', tx('Leg press'), 'machine'),
  gear('hack-squat', tx('Hack squat machine'), 'machine'),
  gear('smith-machine', tx('Smith machine'), 'machine'),
  gear('leg-extension', tx('Leg extension machine'), 'machine'),
  gear('leg-curl', tx('Leg curl machine'), 'machine'),
  gear('hip-abductor', tx('Hip abduction machine'), 'machine'),
  gear('hip-adductor', tx('Hip adduction machine'), 'machine'),
  gear('hip-thrust-machine', tx('Hip thrust machine'), 'machine'),
  gear('glute-machine', tx('Glute machine'), 'machine'),
  gear('calf-machine', tx('Calf raise machine'), 'machine'),
  gear('chest-press', tx('Chest press machine'), 'machine'),
  gear('pec-deck', tx('Pec deck'), 'machine'),
  gear('shoulder-press', tx('Shoulder press machine'), 'machine'),
  gear('lateral-raise-machine', tx('Lateral raise machine'), 'machine'),
  gear('lat-pulldown', tx('Lat pulldown machine'), 'machine'),
  gear('seated-row', tx('Seated row machine'), 'machine'),
  gear('t-bar-row', tx('T-bar row machine'), 'machine'),
  gear('biceps-machine', tx('Biceps curl machine'), 'machine'),
  gear('triceps-machine', tx('Seated dip machine'), 'machine'),
  gear('ab-machine', tx('Ab crunch machine'), 'machine'),
  gear('torso-rotation', tx('Rotary torso machine'), 'machine'),
  gear('assisted-pullup', tx('Assisted pull-up machine'), 'machine'),
  gear('cable-crossover', tx('Cable crossover'), 'cable'),
  gear('cable-station', tx('Adjustable pulley'), 'cable'),
  gear('barbell', tx('Barbell'), 'free'),
  gear('ez-bar', tx('EZ bar'), 'free'),
  gear('dumbbells', tx('Dumbbells'), 'free'),
  gear('kettlebell', tx('Kettlebell'), 'free'),
  gear('power-rack', tx('Squat rack'), 'free'),
  gear('bench', tx('Bench'), 'free'),
  gear('pull-up-bar', tx('Pull-up bar'), 'bodyweight'),
  gear('dip-station', tx('Dip bars'), 'bodyweight'),
  gear('captains-chair', tx('Knee raise station'), 'bodyweight'),
  gear('back-extension-bench', tx('Back extension bench'), 'bodyweight'),
  gear('mat', tx('Mat'), 'accessory'),
  gear('resistance-band', tx('Resistance band'), 'accessory'),
  gear('suspension-trainer', tx('Suspension straps'), 'accessory'),
  gear('medicine-ball', tx('Medicine ball'), 'accessory'),
  gear('plyo-box', tx('Plyo box'), 'accessory'),
  gear('jump-rope', tx('Jump rope'), 'accessory'),
  gear('battle-rope', tx('Battle rope'), 'accessory'),
];

/** An exercise as the catalogue writes it; `services/exercises` lays a person's own choices over it. */
export interface CatalogueExercise {
  readonly id: string;
  readonly name: string;
  readonly muscle: Muscle;
  /** What it is done on or with, the first the main one; none for the body alone. */
  readonly equipment: readonly string[];
  readonly track: Track;
}

const move = (id: string, name: string, muscle: Muscle, equipment: readonly string[], track: Track): CatalogueExercise => ({ id, name, muscle, equipment, track });

export const EXERCISES: readonly CatalogueExercise[] = [
  // Chest
  move('bench-press', tx('Bench press'), 'chest', ['barbell', 'bench'], 'weight'),
  move('incline-bench-press', tx('Incline bench press'), 'chest', ['barbell', 'bench'], 'weight'),
  move('db-bench-press', tx('Dumbbell bench press'), 'chest', ['dumbbells', 'bench'], 'weight'),
  move('incline-db-press', tx('Incline dumbbell press'), 'chest', ['dumbbells', 'bench'], 'weight'),
  move('machine-chest-press', tx('Machine chest press'), 'chest', ['chest-press'], 'weight'),
  move('smith-bench-press', tx('Smith machine bench press'), 'chest', ['smith-machine', 'bench'], 'weight'),
  move('pec-deck-fly', tx('Pec deck fly'), 'chest', ['pec-deck'], 'weight'),
  move('db-fly', tx('Dumbbell fly'), 'chest', ['dumbbells', 'bench'], 'weight'),
  move('cable-crossover', tx('Cable crossover fly'), 'chest', ['cable-crossover'], 'weight'),
  move('push-up', tx('Push-up'), 'chest', [], 'reps'),
  // Back
  move('pull-up', tx('Pull-up'), 'back', ['pull-up-bar'], 'reps'),
  move('chin-up', tx('Chin-up'), 'back', ['pull-up-bar'], 'reps'),
  move('assisted-pull-up', tx('Assisted pull-up'), 'back', ['assisted-pullup'], 'assisted'),
  move('lat-pulldown', tx('Lat pulldown'), 'back', ['lat-pulldown'], 'weight'),
  move('seated-cable-row', tx('Seated cable row'), 'back', ['seated-row'], 'weight'),
  move('machine-row', tx('Machine row'), 'back', ['seated-row'], 'weight'),
  move('barbell-row', tx('Bent-over barbell row'), 'back', ['barbell'], 'weight'),
  move('db-row', tx('One-arm dumbbell row'), 'back', ['dumbbells', 'bench'], 'weight'),
  move('t-bar-row', tx('T-bar row'), 'back', ['t-bar-row'], 'weight'),
  move('straight-arm-pulldown', tx('Straight-arm pulldown'), 'back', ['cable-station'], 'weight'),
  move('deadlift', tx('Deadlift'), 'back', ['barbell'], 'weight'),
  move('back-extension', tx('Back extension'), 'back', ['back-extension-bench'], 'reps'),
  move('shrug', tx('Shrug'), 'back', ['dumbbells'], 'weight'),
  // Shoulders
  move('overhead-press', tx('Overhead press'), 'shoulders', ['barbell'], 'weight'),
  move('db-shoulder-press', tx('Dumbbell shoulder press'), 'shoulders', ['dumbbells', 'bench'], 'weight'),
  move('machine-shoulder-press', tx('Machine shoulder press'), 'shoulders', ['shoulder-press'], 'weight'),
  move('lateral-raise', tx('Lateral raise'), 'shoulders', ['dumbbells'], 'weight'),
  move('cable-lateral-raise', tx('Cable lateral raise'), 'shoulders', ['cable-station'], 'weight'),
  move('machine-lateral-raise', tx('Machine lateral raise'), 'shoulders', ['lateral-raise-machine'], 'weight'),
  move('front-raise', tx('Front raise'), 'shoulders', ['dumbbells'], 'weight'),
  move('rear-delt-fly', tx('Rear delt fly'), 'shoulders', ['dumbbells'], 'weight'),
  move('reverse-pec-deck', tx('Reverse pec deck'), 'shoulders', ['pec-deck'], 'weight'),
  move('face-pull', tx('Face pull'), 'shoulders', ['cable-station'], 'weight'),
  move('upright-row', tx('Upright row'), 'shoulders', ['barbell'], 'weight'),
  // Biceps
  move('barbell-curl', tx('Barbell curl'), 'biceps', ['barbell'], 'weight'),
  move('ez-curl', tx('EZ-bar curl'), 'biceps', ['ez-bar'], 'weight'),
  move('db-curl', tx('Dumbbell curl'), 'biceps', ['dumbbells'], 'weight'),
  move('hammer-curl', tx('Hammer curl'), 'biceps', ['dumbbells'], 'weight'),
  move('preacher-curl', tx('Preacher curl'), 'biceps', ['ez-bar', 'bench'], 'weight'),
  move('concentration-curl', tx('Concentration curl'), 'biceps', ['dumbbells'], 'weight'),
  move('cable-curl', tx('Cable curl'), 'biceps', ['cable-station'], 'weight'),
  move('machine-curl', tx('Machine curl'), 'biceps', ['biceps-machine'], 'weight'),
  // Triceps
  move('triceps-pushdown', tx('Triceps pushdown'), 'triceps', ['cable-station'], 'weight'),
  move('overhead-triceps-ext', tx('Overhead triceps extension'), 'triceps', ['dumbbells'], 'weight'),
  move('skull-crusher', tx('Skull crusher'), 'triceps', ['ez-bar', 'bench'], 'weight'),
  move('close-grip-bench', tx('Close-grip bench press'), 'triceps', ['barbell', 'bench'], 'weight'),
  move('triceps-kickback', tx('Dumbbell kickback'), 'triceps', ['dumbbells'], 'weight'),
  move('dip', tx('Dip'), 'triceps', ['dip-station'], 'reps'),
  move('assisted-dip', tx('Assisted dip'), 'triceps', ['assisted-pullup'], 'assisted'),
  move('bench-dip', tx('Bench dip'), 'triceps', ['bench'], 'reps'),
  move('machine-dip', tx('Machine dip'), 'triceps', ['triceps-machine'], 'weight'),
  // Forearms
  move('wrist-curl', tx('Wrist curl'), 'forearms', ['dumbbells'], 'weight'),
  // Abs and core
  move('plank', tx('Plank'), 'core', ['mat'], 'time'),
  move('side-plank', tx('Side plank'), 'core', ['mat'], 'time'),
  move('crunch', tx('Crunch'), 'core', ['mat'], 'reps'),
  move('machine-crunch', tx('Machine crunch'), 'core', ['ab-machine'], 'weight'),
  move('cable-crunch', tx('Cable crunch'), 'core', ['cable-station'], 'weight'),
  move('hanging-leg-raise', tx('Hanging leg raise'), 'core', ['pull-up-bar'], 'reps'),
  move('captains-chair-raise', tx('Knee raise'), 'core', ['captains-chair'], 'reps'),
  move('russian-twist', tx('Russian twist'), 'core', ['mat'], 'reps'),
  move('torso-rotation', tx('Machine torso rotation'), 'core', ['torso-rotation'], 'weight'),
  move('mountain-climber', tx('Mountain climbers'), 'core', [], 'time'),
  // Glutes
  move('hip-thrust', tx('Hip thrust'), 'glutes', ['barbell', 'bench'], 'weight'),
  move('machine-hip-thrust', tx('Machine hip thrust'), 'glutes', ['hip-thrust-machine'], 'weight'),
  move('glute-bridge', tx('Glute bridge'), 'glutes', ['mat'], 'reps'),
  move('hip-abduction', tx('Hip abduction'), 'glutes', ['hip-abductor'], 'weight'),
  move('cable-kickback', tx('Cable glute kickback'), 'glutes', ['cable-station'], 'weight'),
  move('machine-kickback', tx('Machine glute kickback'), 'glutes', ['glute-machine'], 'weight'),
  // Quadriceps
  move('squat', tx('Back squat'), 'quads', ['barbell', 'power-rack'], 'weight'),
  move('front-squat', tx('Front squat'), 'quads', ['barbell', 'power-rack'], 'weight'),
  move('smith-squat', tx('Smith machine squat'), 'quads', ['smith-machine'], 'weight'),
  move('goblet-squat', tx('Goblet squat'), 'quads', ['kettlebell'], 'weight'),
  move('bodyweight-squat', tx('Bodyweight squat'), 'quads', [], 'reps'),
  move('leg-press', tx('Leg press'), 'quads', ['leg-press'], 'weight'),
  move('hack-squat', tx('Hack squat'), 'quads', ['hack-squat'], 'weight'),
  move('leg-extension', tx('Leg extension'), 'quads', ['leg-extension'], 'weight'),
  move('lunge', tx('Lunge'), 'quads', ['dumbbells'], 'weight'),
  move('bulgarian-split-squat', tx('Bulgarian split squat'), 'quads', ['dumbbells', 'bench'], 'weight'),
  move('step-up', tx('Step-up'), 'quads', ['dumbbells', 'plyo-box'], 'weight'),
  move('hip-adduction', tx('Hip adduction'), 'quads', ['hip-adductor'], 'weight'),
  move('wall-sit', tx('Wall sit'), 'quads', [], 'time'),
  // Hamstrings
  move('romanian-deadlift', tx('Romanian deadlift'), 'hamstrings', ['barbell'], 'weight'),
  move('lying-leg-curl', tx('Lying leg curl'), 'hamstrings', ['leg-curl'], 'weight'),
  move('seated-leg-curl', tx('Seated leg curl'), 'hamstrings', ['leg-curl'], 'weight'),
  // Calves
  move('standing-calf-raise', tx('Standing calf raise'), 'calves', ['calf-machine'], 'weight'),
  move('seated-calf-raise', tx('Seated calf raise'), 'calves', ['calf-machine'], 'weight'),
  move('leg-press-calf-raise', tx('Leg press calf raise'), 'calves', ['leg-press'], 'weight'),
  // Full body
  move('kettlebell-swing', tx('Kettlebell swing'), 'full', ['kettlebell'], 'weight'),
  move('burpee', tx('Burpee'), 'full', [], 'reps'),
  move('box-jump', tx('Box jump'), 'full', ['plyo-box'], 'reps'),
  move('battle-rope-waves', tx('Battle rope waves'), 'full', ['battle-rope'], 'time'),
  // Cardio, inside a gym session
  move('treadmill-run', tx('Treadmill run'), 'cardio', ['treadmill'], 'cardio'),
  move('incline-walk', tx('Incline walk'), 'cardio', ['treadmill'], 'cardio'),
  move('elliptical', tx('Elliptical [exercise]'), 'cardio', ['elliptical'], 'cardio'),
  move('stationary-bike', tx('Exercise bike [exercise]'), 'cardio', ['upright-bike'], 'cardio'),
  move('recumbent-bike', tx('Recumbent bike [exercise]'), 'cardio', ['recumbent-bike'], 'cardio'),
  move('rowing', tx('Rowing'), 'cardio', ['rower'], 'cardio'),
  move('stair-climb', tx('Stair climber [exercise]'), 'cardio', ['stair-climber'], 'cardio'),
  move('stepper', tx('Stepper [exercise]'), 'cardio', ['stepper'], 'cardio'),
  move('air-bike', tx('Air bike [exercise]'), 'cardio', ['air-bike'], 'cardio'),
  move('ski-erg', tx('Ski erg [exercise]'), 'cardio', ['ski-erg'], 'cardio'),
  move('jump-rope', tx('Jumping rope'), 'cardio', ['jump-rope'], 'time'),
];

/**
 * What a session done outside the weight room counts, beside its time: a distance (a run, a swim),
 * a climb (a hike), laps (a pool), rounds (boxing, a WOD). `weights` is the gym's own: its exercises.
 */
export const METRICS = ['distance', 'elevation', 'laps', 'rounds'] as const;
export type Metric = (typeof METRICS)[number];

export interface Activity {
  readonly id: string;
  readonly name: string;
  readonly art: SportArt;
  /** Its stone's pigment, so a run and a swim tell apart in the history. */
  readonly color: LineColor;
  /** What its form asks once it is over, beside its time. */
  readonly metrics: readonly Metric[];
}

const sport = (id: string, name: string, art: SportArt, color: LineColor, metrics: readonly Metric[] = []): Activity => ({ id, name, art, color, metrics });

/** The weight room: a session of exercises and their sets. */
export const WEIGHTS = 'weights';

/** What a session can be, the weight room first; the rest by how often a gym-goer does them. */
export const ACTIVITIES: readonly Activity[] = [
  sport(WEIGHTS, tx('Weight training'), 'haltere', 'orange'),
  sport('running', tx('Running'), 'chaussure', 'blue', ['distance', 'elevation']),
  sport('cycling', tx('Cycling'), 'velo', 'yellow', ['distance', 'elevation']),
  sport('indoor-cycling', tx('Indoor cycling class'), 'velo', 'ochre'),
  sport('swimming', tx('Swimming'), 'vague', 'sky', ['distance', 'laps']),
  sport('walking', tx('Walking'), 'feuille', 'green', ['distance']),
  sport('hiking', tx('Hiking'), 'montagne', 'olive', ['distance', 'elevation']),
  sport('hiit', tx('HIIT'), 'flamme', 'red', ['rounds']),
  sport('cross-training', tx('Cross training'), 'kettlebell', 'magenta', ['rounds']),
  sport('barbell-class', tx('Barbell class'), 'disque', 'brown'),
  sport('abs-glutes-class', tx('Abs and glutes class'), 'biceps', 'pink'),
  sport('yoga', tx('Yoga'), 'lotus', 'lilac'),
  sport('pilates', tx('Pilates'), 'galet', 'violet'),
  sport('stretching', tx('Stretching'), 'trefle', 'green'),
  sport('dance', tx('Dance fitness'), 'etoile', 'pink'),
  sport('climbing', tx('Climbing'), 'montagne', 'brown'),
  sport('boxing', tx('Boxing'), 'gant', 'red', ['rounds']),
  sport('racket', tx('Racket sports'), 'raquette', 'yellow'),
  sport('team', tx('Team sports'), 'ballon', 'blue'),
  sport('other', tx('Other activity'), 'soleil', 'grey'),
];

const ACTIVITY_BY_ID = new Map(ACTIVITIES.map(activity => [activity.id, activity]));
const EXERCISE_BY_ID = new Map(EXERCISES.map(exercise => [exercise.id, exercise]));
const EQUIPMENT_BY_ID = new Map(EQUIPMENT.map(item => [item.id, item]));

/** An activity this build knows; another (a newer client's) reads as « Autre activité ». */
export const activityOf = (id: string): Activity => ACTIVITY_BY_ID.get(id) ?? ACTIVITY_BY_ID.get('other')!;
export const isActivity = (value: unknown): value is string => typeof value === 'string' && ACTIVITY_BY_ID.has(value);
export const catalogueExercise = (id: string): CatalogueExercise | undefined => EXERCISE_BY_ID.get(id);
export const equipmentOf = (id: string): Equipment | undefined => EQUIPMENT_BY_ID.get(id);
export const isMuscle = (value: unknown): value is Muscle => typeof value === 'string' && (MUSCLES as readonly string[]).includes(value);
export const isTrack = (value: unknown): value is Track => typeof value === 'string' && (TRACKS as readonly string[]).includes(value);

