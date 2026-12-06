/** What a task's row says under its title, the same on every screen (the web's twin). */
import { t } from '@unlease/core/i18n';
import { dateShown } from '@unlease/core/services/dates';
import { dateRun } from '@unlease/core/services/richText';
import type { Day, Task } from '@unlease/tasks/models/task';
import { lastDoneWords } from '@unlease/tasks/services/repeat';
import { deferralWords, dueChip } from '@unlease/tasks/services/words';

export interface RowMeta {
  /** Its day, as a chip says it; late in the accent's ink. */
  readonly due: { readonly text: string; readonly late: boolean } | null;
  /** The rest, joined with « · »: its list, when it was last done, how often it was put off. */
  readonly rest: string;
}

export function rowMeta(task: Task, today: Day, now: number, listName: string | null): RowMeta {
  const chip = dueChip(task, today, now);
  const rest: string[] = [];
  if (listName) rest.push(listName);
  if (task.repeat) rest.push(lastDoneWords(task, today));
  if (task.deferrals > 0 && !task.done) rest.push(deferralWords(task.deferrals));
  if (task.notes.trim()) rest.push(t('Details'));
  return { due: chip ? { text: chip.text, late: chip.late } : null, rest: rest.join(' · ') };
}

/** A day by name, near today: « Aujourd’hui », « Demain », « mer. 12 novembre ». */
export const dayName = (day: Day, now: number): string => {
  const run = dateRun(day);
  return run ? dateShown(run, now) : day;
};
