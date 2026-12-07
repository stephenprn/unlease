/**
 * A task typed in one line (Todoist's quick add): its day and time at the end (« Appeler le garage
 * demain 9h », « Payer le loyer le 1/12 »), a rhythm (« Sortir les poubelles tous les lundis »,
 * « Lessive tous les 7 jours », « every day »), « * » or « ! » for a star, and « #courses » for its
 * list (anywhere in the line, the list found by its name's start), in French or English.
 * What it found is taken out of the title and shown under the field before it is saved.
 */
import { isoDayOf, readTypedDate } from '@unlease/core/services/dates';
import { foldText } from '@unlease/core/services/search';
import { cleanTitle, type Day, type Repeat } from '../models/task';

export interface QuickTask {
  readonly title: string;
  readonly due: Day | null;
  readonly time: string | null;
  readonly repeat: Repeat | null;
  readonly starred: boolean;
  /** The list named after « # », as typed (`findList` finds it), or null. */
  readonly list: string | null;
}

const WEEKDAY_WORDS: readonly (readonly string[])[] = [
  ['dimanche', 'dimanches', 'sunday', 'sundays'],
  ['lundi', 'lundis', 'monday', 'mondays'],
  ['mardi', 'mardis', 'tuesday', 'tuesdays'],
  ['mercredi', 'mercredis', 'wednesday', 'wednesdays'],
  ['jeudi', 'jeudis', 'thursday', 'thursdays'],
  ['vendredi', 'vendredis', 'friday', 'fridays'],
  ['samedi', 'samedis', 'saturday', 'saturdays'],
];

const UNITS: readonly (readonly [Repeat['unit'], readonly string[]])[] = [
  ['day', ['jour', 'jours', 'day', 'days']],
  ['week', ['semaine', 'semaines', 'week', 'weeks']],
  ['month', ['mois', 'month', 'months']],
  ['year', ['an', 'ans', 'annee', 'annees', 'year', 'years']],
];

const unitOf = (word: string): Repeat['unit'] | null => UNITS.find(([, words]) => words.includes(word))?.[0] ?? null;

/** A rhythm at the end of the words, and how many words it took. */
function readRepeat(words: readonly string[]): { readonly repeat: Repeat; readonly taken: number } | null {
  const folded = words.map(word => foldText(word));
  const n = folded.length;
  const last = folded[n - 1] ?? '';
  // « daily », « weekly », « monthly », « quotidien ».
  const adverbs: Readonly<Record<string, Repeat['unit']>> = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year', quotidien: 'day', hebdo: 'week', mensuel: 'month' };
  if (adverbs[last]) return { repeat: { mode: 'schedule', every: 1, unit: adverbs[last]!, days: [] }, taken: 1 };
  // « tous les N jours », « toutes les 2 semaines », « every 3 days », (« après » / « after »: after done).
  for (let start = Math.max(0, n - 5); start < n; start += 1) {
    const phrase = folded.slice(start);
    const lead = phrase[0] === 'every' || phrase[0] === 'chaque' ? 1 : (phrase[0] === 'tous' || phrase[0] === 'toutes') && (phrase[1] === 'les' || phrase[1] === 'le') ? 2 : 0;
    if (lead === 0) continue;
    let rest = phrase.slice(lead);
    let every = 1;
    if (/^\d{1,3}$/.test(rest[0] ?? '')) {
      every = Math.max(1, Number(rest[0]));
      rest = rest.slice(1);
    } else if (rest[0] === 'other') {
      every = 2;
      rest = rest.slice(1);
    }
    const unit = unitOf(rest[0] ?? '');
    const weekday = WEEKDAY_WORDS.findIndex(names => names.includes(rest[0] ?? ''));
    const after = rest[1] === 'apres' || rest[1] === 'after';
    if (unit && (rest.length === 1 || after)) return { repeat: { mode: after ? 'after' : 'schedule', every, unit, days: [] }, taken: phrase.length };
    if (weekday >= 0 && rest.length === 1) return { repeat: { mode: 'schedule', every, unit: 'week', days: [weekday] }, taken: phrase.length };
  }
  return null;
}

/** What one typed line says, at `now`: its title and what was found at its end. */
export function readQuickTask(typed: string, now: number): QuickTask {
  let words = typed.trim().split(/\s+/).filter(Boolean);
  let list: string | null = null;
  const tag = words.findIndex(word => /^#\S/.test(word));
  if (tag >= 0) {
    list = words[tag]!.slice(1);
    words = words.filter((_, index) => index !== tag);
  }
  let starred = false;
  if (words[words.length - 1] === '*' || words[words.length - 1] === '!') {
    starred = true;
    words = words.slice(0, -1);
  }
  let repeat: Repeat | null = null;
  const rhythm = readRepeat(words);
  if (rhythm && rhythm.taken < words.length) {
    repeat = rhythm.repeat;
    words = words.slice(0, words.length - rhythm.taken);
  }
  let due: Day | null = null;
  let time: string | null = null;
  // The longest run of words at the end that reads as a day, keeping a word of title.
  for (let take = Math.min(5, words.length - 1); take >= 1; take -= 1) {
    const tail = words.slice(words.length - take).join(' ');
    const read = readTypedDate(tail, now);
    if (!read) continue;
    due = read.date;
    time = read.time;
    words = words.slice(0, words.length - take);
    // « … le 1/12 », « … pour demain », « … on Monday ».
    while (words.length > 1 && ['le', 'pour', 'on', 'by', 'for', 'a', 'à', 'at'].includes(foldText(words[words.length - 1]!))) words = words.slice(0, -1);
    break;
  }
  // A time alone (« 18h », « à 9h30 », « 7pm »): today, or tomorrow once it has gone by.
  if (!due && words.length > 1) {
    const clock = /^(\d{1,2})(?:([h:])(\d{2})?)?\s*(am|pm)?$/i.exec(words[words.length - 1]!);
    if (clock && (clock[2] || clock[4])) {
      let hours = Number(clock[1]);
      const minutes = clock[3] ? Number(clock[3]) : 0;
      if (clock[4]) hours = (hours % 12) + (clock[4].toLowerCase() === 'pm' ? 12 : 0);
      if (hours <= 23 && minutes <= 59) {
        time = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
        const at = new Date(now);
        const passed = at.getHours() * 60 + at.getMinutes() >= hours * 60 + minutes;
        due = isoDayOf(passed ? now + 86_400_000 : now);
        words = words.slice(0, -1);
        while (words.length > 1 && ['a', 'à', 'at', 'vers'].includes(foldText(words[words.length - 1]!))) words = words.slice(0, -1);
      }
    }
  }
  // A rhythm on a weekday starts on its next one.
  if (repeat && repeat.mode === 'schedule' && !due && repeat.unit === 'week' && repeat.days.length === 1) {
    const today = new Date(now);
    const ahead = (repeat.days[0]! - today.getDay() + 7) % 7;
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead, 12);
    due = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  }
  // A calendar's rhythm needs a day to count from: today's.
  if (repeat && repeat.mode === 'schedule' && !due) due = isoDayOf(now);
  return { title: cleanTitle(words.join(' ')), due, time, repeat, starred, list };
}
