import { afterEach, describe, expect, it } from 'vitest';
import { sessionFields } from '@unlease/sport/sync/entities';
import { SESSION_TYPE, type Session } from '@unlease/sport/models/session';
import { createTestServer, rec, T0, type TestServer } from './helpers';
import { tidySport } from '../src/apps/sport/bin';
import { sportMarkdown } from '../src/apps/sport/markdown';

let server: TestServer;

afterEach(() => server.close());

const DAY = 86_400_000;
const MIN = 60_000;

function sessionRecord(id: string, extra: Partial<Session> = {}) {
  const session: Omit<Session, 'id' | 'editedAt'> = {
    title: '',
    activity: 'weights',
    routineId: null,
    startedAt: T0 - 60 * MIN,
    endedAt: T0 - 5 * MIN,
    exercises: [{ key: 'a', exercise: 'bench-press', sets: [{ kind: 'work', weight: 60, reps: 10, seconds: null, distance: null, level: null, done: true, doneAt: T0 - 50 * MIN }], rest: null, note: 'Prise large' }],
    metrics: {},
    effort: null,
    note: 'Bonne séance',
    strava: null,
    createdAt: T0 - 60 * MIN,
    trashedAt: null,
    deletedAt: null,
    ...extra,
  };
  return rec(SESSION_TYPE as never, id, sessionFields(session), T0);
}

describe('Sport on the server', () => {
  it('keeps its sessions, and empties its bin after a week', () => {
    server = createTestServer();
    server.sync.push([sessionRecord('s1'), sessionRecord('s2', { trashedAt: T0 - 8 * DAY }), sessionRecord('s3', { trashedAt: T0 - DAY })]);
    expect(server.records.get(SESSION_TYPE, 's1')!.fields.exercises).toHaveLength(1);
    expect(tidySport(server.records, server.sync, T0)).toBe(1);
    expect(server.records.get(SESSION_TYPE, 's2')!.fields.deletedAt).toBe(T0);
    expect(server.records.get(SESSION_TYPE, 's3')!.fields.deletedAt).toBeNull();
  });

  it('writes its sessions in archives, in French', () => {
    server = createTestServer();
    server.sync.push([sessionRecord('s1')]);
    const [file] = sportMarkdown(server.records.all());
    expect(file!.path).toBe('Sport/Sport.md');
    expect(file!.text).toContain('Musculation');
    expect(file!.text).toContain('Développé couché');
    expect(file!.text.replace(/[  ]/g, ' ')).toContain('60 kg × 10');
    expect(file!.text).toContain('> Bonne séance');
    expect(sportMarkdown([])).toEqual([]);
  });
});
