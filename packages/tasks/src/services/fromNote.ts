/**
 * A task made from something of another app: Carnet's notes no longer hold reminders, so a reminder
 * becomes a task of the first list, on its day and at its time, pointing back at its note (opened in
 * Carnet from the task); a note sent to Tasks (« Ajouter à Tasks ») opens the task's form filled in
 * with it, nothing saved before the person does. The server moves the reminders over once (and any
 * an older Carnet still writes), under its own clock.
 */
import { cleanTitle, DEFAULT_LIST_ID, TASK_FIELD_DEFAULTS, type Day, type Task } from '../models/task';

/** What a note's reminder becomes: its title (or its words' first line), its day and time, its note. */
export function taskFromReminder(note: { readonly id: string; readonly title: string; readonly words: string }, day: Day, time: string, position: string, now: number): Omit<Task, 'id' | 'editedAt'> {
  const title = cleanTitle(note.title) || cleanTitle(note.words.split('\n').find(line => line.trim()) ?? '');
  return {
    ...TASK_FIELD_DEFAULTS,
    doneDays: [],
    listId: DEFAULT_LIST_ID,
    title,
    position,
    due: day,
    time,
    refType: 'note',
    refId: note.id,
    createdAt: now,
    deletedAt: null,
  };
}

/** What a link into Tasks' form carries (`unlease-tasks://new?title=…&ref=note:<id>`, `/tasks/new?…`). */
export interface TaskPrefill {
  readonly title: string;
  readonly notes: string;
  readonly refType: string | null;
  readonly refId: string | null;
}

/** A query's values (`a=1&b=2`, with or without its « ? »): React Native's `URLSearchParams` cannot read one. */
function readQuery(query: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of query.replace(/^\?/, '').split('&')) {
    if (!part) continue;
    const at = part.indexOf('=');
    const decode = (value: string): string => {
      try {
        return decodeURIComponent(value.replace(/\+/g, ' '));
      } catch {
        return '';
      }
    };
    out.set(decode(at < 0 ? part : part.slice(0, at)), decode(at < 0 ? '' : part.slice(at + 1)));
  }
  return out;
}

/** The form's prefill read from a link's query, whatever it holds. */
export function readPrefill(query: string): TaskPrefill {
  const values = readQuery(query);
  const get = (key: string): string => values.get(key) ?? '';
  const ref = /^([a-z][a-zA-Z]{0,31}):([A-Za-z0-9_-]{1,64})$/.exec(get('ref'));
  return { title: cleanTitle(get('title')), notes: get('notes').slice(0, 10_000), refType: ref ? ref[1]! : null, refId: ref ? ref[2]! : null };
}

/** The query that opens Tasks' form with `prefill` (no « ? »). */
export function prefillQuery(prefill: Partial<TaskPrefill>): string {
  const parts: string[] = [];
  if (prefill.title) parts.push(`title=${encodeURIComponent(prefill.title)}`);
  if (prefill.notes) parts.push(`notes=${encodeURIComponent(prefill.notes)}`);
  if (prefill.refType && prefill.refId) parts.push(`ref=${encodeURIComponent(`${prefill.refType}:${prefill.refId}`)}`);
  return parts.join('&');
}
