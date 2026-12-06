import { afterEach, describe, expect, it } from 'vitest';
import { wallToInstant } from '@unlease/calendar/services/time';
import { TASK_FIELD_DEFAULTS } from '@unlease/tasks/models/task';
import { taskFields, taskFromRecord } from '@unlease/tasks/sync/entities';
import { TASK_TYPE } from '@unlease/tasks/sync/types';
import { createTestServer, rec, T0, type TestServer } from './helpers';
import { tidyTasks } from '../src/apps/tasks/bin';
import { tasksMarkdown } from '../src/apps/tasks/markdown';

let server: TestServer;

afterEach(() => server.close());

const ZONE = 'Europe/Paris';
const DAY = 86_400_000;

function textNote(id: string, title: string, extra: Record<string, unknown> = {}) {
  return rec('note', id, { kind: 'text', title, body: 'Le contrat est dans le tiroir', position: 'a0', trashedAt: null, deletedAt: null, createdAt: T0, reminderAt: null, ...extra }, T0);
}

const tasksOf = (test: TestServer) => test.records.ofType(TASK_TYPE).map(taskFromRecord);

describe('Tasks on the server', () => {
  it('moves Carnet’s reminders into tasks once, on their day and time in the person’s zone', () => {
    server = createTestServer();
    server.sync.push([rec('radarSettings' as never, 'radar', { notifyAt: '08:00', timeZone: ZONE }, T0)]);
    const at = wallToInstant('2026-10-20T09:30', ZONE);
    server.sync.push([textNote('n1', 'Appeler l’assurance', { reminderAt: at }), textNote('n2', 'Old', { reminderAt: T0 - 30 * DAY }), textNote('n3', 'Gone', { reminderAt: at, trashedAt: T0 })]);
    expect(server.tasks.moveReminders()).toBe(1);
    const [task] = tasksOf(server);
    expect(task).toMatchObject({ title: 'Appeler l’assurance', due: '2026-10-20', time: '09:30', refType: 'note', refId: 'n1', listId: 'my-tasks' });
    expect(server.records.get('note', 'n1')!.fields.reminderAt).toBeNull();
    // An old reminder is left as it was; a second run moves nothing.
    expect(server.records.get('note', 'n2')!.fields.reminderAt).toBe(T0 - 30 * DAY);
    expect(server.tasks.moveReminders()).toBe(0);
    expect(tasksOf(server)).toHaveLength(1);
  });

  it('empties its bin after a week, subtasks with their parent', () => {
    server = createTestServer();
    const base = { ...TASK_FIELD_DEFAULTS, doneDays: [], listId: 'my-tasks', title: 'Old', position: 'a0', createdAt: T0, deletedAt: null };
    server.sync.push([
      rec('task' as never, 'p', taskFields({ ...base, trashedAt: T0 - 8 * DAY }), T0),
      rec('task' as never, 'c', taskFields({ ...base, parentId: 'p' }), T0),
      rec('task' as never, 'k', taskFields({ ...base, trashedAt: T0 - DAY }), T0),
    ]);
    expect(tidyTasks(server.records, server.sync, T0)).toBe(2);
    const byId = new Map(tasksOf(server).map(task => [task.id, task]));
    expect(byId.get('p')!.deletedAt).toBe(T0);
    expect(byId.get('c')!.deletedAt).toBe(T0);
    expect(byId.get('k')!.deletedAt).toBeNull();
  });

  it('writes its lists and days as Markdown, nothing while it holds nothing', () => {
    server = createTestServer();
    expect(tasksMarkdown(server.records.all())).toEqual([]);
    const base = { ...TASK_FIELD_DEFAULTS, doneDays: [], listId: 'my-tasks', position: 'a0', createdAt: T0, deletedAt: null };
    server.sync.push([
      rec('task' as never, 'a', taskFields({ ...base, title: 'Lessive', repeat: { mode: 'after', every: 7, unit: 'day', days: [] } }), T0),
      rec('task' as never, 'b', taskFields({ ...base, title: 'Payer [le] loyer', due: '2026-11-01', done: true, doneAt: T0 }), T0),
      rec('taskDay' as never, 'd', { day: '2026-10-18', entries: [{ task: 'b', title: 'Payer le loyer', list: 'my-tasks', planned: true, outcome: 'done' }], note: 'Calme', closedAt: T0, deletedAt: null }, T0),
    ]);
    const [file] = tasksMarkdown(server.records.all());
    expect(file!.path).toBe('Tasks/Tasks.md');
    expect(file!.text).toContain('## Mes tâches');
    expect(file!.text).toContain('- [ ] Lessive (7 jours après la dernière fois)');
    expect(file!.text).toContain('- [x] Payer \\[le\\] loyer (2026-11-01)');
    expect(file!.text).toContain('### 2026-10-18');
    expect(file!.text).toContain('- Payer le loyer : faite');
    expect(file!.text).toContain('> Calme');
  });
});
