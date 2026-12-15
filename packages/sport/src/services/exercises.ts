/**
 * The exercises a person can pick: the catalogue's, with what they keep of each laid over it (their
 * rest, the machine's setting, hidden or not), and their own. Found by name in either language,
 * accents or not, and grouped by muscle for the picker.
 */
import { inEnglish, inFrench, t } from '@unlease/core/i18n';
import { foldText, queryTerms, scoreTerms } from '@unlease/core/services/search';
import { catalogueExercise, equipmentOf, EXERCISES, MUSCLE_NAMES, MUSCLES, type Muscle } from '../data/catalogue';
import type { Exercise, ExerciseRecord } from '../models/exercise';

/** The person's records, read once into what the screens look up. */
export interface ExerciseBook {
  /** Every exercise by its id (catalogue id or own record's), hidden ones too. */
  readonly byId: ReadonlyMap<string, Exercise>;
  /** In the picker's order: by muscle, then by name; hidden ones left out. */
  readonly shown: readonly Exercise[];
}

const live = (record: ExerciseRecord): boolean => record.deletedAt === null;

export function exerciseBook(records: readonly ExerciseRecord[]): ExerciseBook {
  const byBase = new Map<string, ExerciseRecord>();
  const own: ExerciseRecord[] = [];
  for (const record of records) {
    if (!live(record)) continue;
    if (record.base) byBase.set(record.base, record);
    else own.push(record);
  }
  const all: Exercise[] = [];
  for (const entry of EXERCISES) {
    const kept = byBase.get(entry.id);
    all.push({
      id: entry.id,
      name: t(entry.name),
      muscle: entry.muscle,
      equipment: entry.equipment,
      track: entry.track,
      rest: kept?.rest ?? null,
      setting: kept?.setting ?? '',
      hidden: kept?.hidden ?? false,
      custom: false,
    });
  }
  for (const record of own) {
    all.push({
      id: record.id,
      name: record.name.trim() || t('Untitled exercise'),
      muscle: record.muscle,
      equipment: record.equipment ? [record.equipment] : [],
      track: record.track,
      rest: record.rest,
      setting: record.setting,
      hidden: record.hidden,
      custom: true,
    });
  }
  const order = new Map(MUSCLES.map((muscle, index) => [muscle, index]));
  const byId = new Map(all.map(exercise => [exercise.id, exercise]));
  const shown = all.filter(exercise => !exercise.hidden).sort((a, b) => order.get(a.muscle)! - order.get(b.muscle)! || a.name.localeCompare(b.name));
  return { byId, shown };
}

/**
 * An exercise by the id a session or a routine stores. One this book does not know (one's own
 * exercise deleted since, a newer client's catalogue) still shows, named so.
 */
export function exerciseOf(book: ExerciseBook, id: string): Exercise {
  const found = book.byId.get(id);
  if (found) return found;
  const entry = catalogueExercise(id);
  if (entry) return { id, name: t(entry.name), muscle: entry.muscle, equipment: entry.equipment, track: entry.track, rest: null, setting: '', hidden: false, custom: false };
  return { id, name: t('Exercise deleted'), muscle: 'full', equipment: [], track: 'weight', rest: null, setting: '', hidden: false, custom: true };
}

/** Its main machine or weight, named (« Presse à cuisses »), or null for the body alone. */
export function equipmentName(exercise: Exercise): string | null {
  const first = exercise.equipment[0];
  const item = first ? equipmentOf(first) : undefined;
  const name = item ? t(item.name) : null;
  // A machine named as its one exercise (« Butterfly ») is not said twice.
  return name && name.toLocaleLowerCase() !== exercise.name.toLocaleLowerCase() ? name : null;
}

/** What a search reads of an exercise: its name in both languages, its muscle's and its equipment's. */
function searchText(exercise: Exercise): string {
  const entry = catalogueExercise(exercise.id);
  const names = entry && !exercise.custom ? [inFrench(entry.name), inEnglish(entry.name)] : [exercise.name];
  const gear = exercise.equipment.map(id => equipmentOf(id)).flatMap(item => (item ? [inFrench(item.name), inEnglish(item.name)] : []));
  return foldText([...names, ...gear].join(' '));
}

/** The exercises shown whose name, machine or muscle hold every word typed; the name's hits first. */
export function searchExercises(book: ExerciseBook, query: string): Exercise[] {
  const terms = queryTerms(query);
  if (terms.length === 0) return [...book.shown];
  const hits: { exercise: Exercise; score: number }[] = [];
  for (const exercise of book.shown) {
    const muscle = MUSCLE_NAMES[exercise.muscle];
    const score = scoreTerms(foldText(exercise.name), `${searchText(exercise)} ${foldText(`${inFrench(muscle)} ${inEnglish(muscle)}`)}`, terms);
    if (score !== null) hits.push({ exercise, score });
  }
  return hits.sort((a, b) => b.score - a.score || a.exercise.name.localeCompare(b.exercise.name)).map(hit => hit.exercise);
}

export interface MuscleGroup {
  readonly muscle: Muscle;
  readonly name: string;
  readonly exercises: readonly Exercise[];
}

/** The picker's groups, the muscles in the catalogue's order, the empty ones left out. */
export function byMuscle(exercises: readonly Exercise[]): MuscleGroup[] {
  const groups = new Map<Muscle, Exercise[]>();
  for (const exercise of exercises) {
    const list = groups.get(exercise.muscle) ?? [];
    list.push(exercise);
    groups.set(exercise.muscle, list);
  }
  return MUSCLES.filter(muscle => groups.has(muscle)).map(muscle => ({ muscle, name: t(MUSCLE_NAMES[muscle]), exercises: groups.get(muscle)! }));
}

/** The exercises done most of late first: what the picker offers before anything is typed. */
export function recentExercises(book: ExerciseBook, sessions: readonly { readonly startedAt: number; readonly exercises: readonly { readonly exercise: string }[] }[], count = 8): Exercise[] {
  const seen = new Map<string, number>();
  for (const session of sessions) for (const entry of session.exercises) seen.set(entry.exercise, Math.max(seen.get(entry.exercise) ?? 0, session.startedAt));
  return [...seen.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => book.byId.get(id))
    .filter((exercise): exercise is Exercise => exercise !== undefined && !exercise.hidden)
    .slice(0, count);
}
