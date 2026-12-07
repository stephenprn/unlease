/** What a task's row says under its title, the same on every screen (the web's twin). */
import { dateShown } from '@unlease/core/services/dates';
import { dateRun } from '@unlease/core/services/richText';
import type { Day, Task } from '@unlease/tasks/models/task';
import { rowFacts, type RowFactsOptions } from '@unlease/tasks/services/words';

export interface RowMeta {
  /** Its day, as a chip says it; late in the accent's ink. */
  readonly due: { readonly text: string; readonly late: boolean } | null;
  /** The other fact, if any (`rowFacts`: never more than two in all). */
  readonly rest: string;
}

export function rowMeta(task: Task, today: Day, now: number, options: RowFactsOptions): RowMeta {
  const facts = rowFacts(task, today, now, options);
  const due = facts.find(fact => fact.kind === 'due');
  const rest = facts
    .filter(fact => fact.kind !== 'due')
    .map(fact => (fact.kind === 'notes' && fact.text.length > 40 ? `${fact.text.slice(0, 39)}…` : fact.text))
    .join(' · ');
  return { due: due ? { text: due.text, late: Boolean(due.late) } : null, rest };
}

/** A day by name, near today: « Aujourd’hui », « Demain », « mer. 12 novembre ». */
export const dayName = (day: Day, now: number): string => {
  const run = dateRun(day);
  return run ? dateShown(run, now) : day;
};
