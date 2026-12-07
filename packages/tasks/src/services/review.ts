/**
 * Deciding what becomes of a day's open tasks: at the evening's review (« Faire le point »), or the
 * next morning for what was left over. Each open task gets one of: done after all, another day
 * (tomorrow, today for yesterday's, or a day picked: counted as put off), back to its list (its date
 * taken off when the date is what held it in the day), or let
 * go (to the bin, with « Annuler »). Making a specific plan for what is unfinished is what lets it
 * go out of mind (Masicampo and Baumeister, 2011), so every choice names a place for the task. The
 * day is written down with what was decided, and closed at its review.
 */
import type { DayEntry, TaskDay } from '../models/day';
import type { Day, Task } from '../models/task';
import { addDays } from './days';
import { dayChange, dayEntries, outcomeOf, type DayChange } from './history';
import { complete, outOfDay, putOff, type TaskChange } from './plan';

export type ReviewChoice =
  | { readonly task: string; readonly kind: 'moved'; readonly to: Day }
  | { readonly task: string; readonly kind: 'list' }
  | { readonly task: string; readonly kind: 'dropped' }
  | { readonly task: string; readonly kind: 'done' };

/**
 * The changes of `choices` about `day`'s tasks, decided on `today` at `now`, and `day` written down
 * with them (closed when `close`, with the word left on it when there is one).
 */
export function reviewChanges(
  day: Day,
  today: Day,
  tasks: readonly Task[],
  kept: TaskDay | undefined,
  choices: readonly ReviewChoice[],
  options: { readonly now: number; readonly close: boolean; readonly note?: string; readonly dayOf: (at: number) => Day },
): (TaskChange | DayChange)[] {
  const byId = new Map(tasks.map(task => [task.id, task]));
  const out: (TaskChange | DayChange)[] = [];
  const decided: DayEntry[] = [];
  for (const choice of choices) {
    const task = byId.get(choice.task);
    if (!task) continue;
    const children = tasks.filter(each => each.parentId === task.id && each.deletedAt === null && each.trashedAt === null);
    switch (choice.kind) {
      case 'moved':
        out.push(putOff(task, choice.to, today));
        decided.push(outcomeOf(task, choice.to, today, choice.to === addDays(day, 1) ? 'tomorrow' : 'moved'));
        break;
      case 'list':
        out.push(outOfDay(task, today));
        decided.push(outcomeOf(task, null, today, 'list'));
        break;
      case 'dropped':
        out.push({ type: 'task', id: task.id, patch: { trashedAt: options.now } });
        for (const child of children) out.push({ type: 'task', id: child.id, patch: { trashedAt: options.now } });
        decided.push(outcomeOf(task, null, today, 'dropped'));
        break;
      case 'done':
        out.push(...complete(task, children, day, options.now));
        decided.push(outcomeOf(task, null, today, 'done'));
        break;
    }
  }
  const entries = dayEntries(day, tasks, kept?.entries ?? [], decided, options.dayOf);
  out.push(dayChange(day, entries, options.close ? options.now : null, options.note));
  return out;
}
