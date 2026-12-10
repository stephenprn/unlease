import { afterEach, describe, expect, it } from 'vitest';
import { wallToInstant } from '@unlease/calendar/services/time';
import { briefingFromRecord, subjectFields, subjectFromRecord } from '@unlease/radar/sync/entities';
import { BRIEFING_TYPE, SUBJECT_TYPE } from '@unlease/radar/sync/types';
import { claudeMessage, createTestServer, rec, T0, type TestServer } from './helpers';
import { tidyRadar } from '../src/apps/radar/bin';
import { radarMarkdown } from '../src/apps/radar/markdown';
import { readEmoji, readFound } from '../src/apps/radar/briefing';

let server: TestServer;

afterEach(() => server.close());

const ZONE = 'Europe/Paris';

function addSubject(test: TestServer, id: string, patch: Record<string, unknown> = {}, at = T0): void {
  const fields = { ...subjectFields({ title: 'Euro 2026', every: 'day', notifyAt: null, notify: true, paused: false, endsOn: null, lang: 'fr', createdAt: at }), ...patch };
  test.sync.push([rec(SUBJECT_TYPE as never, id, fields, at)]);
  test.sync.push([rec('radarSettings' as never, 'radar', { notifyAt: '08:00', timeZone: ZONE }, at)]);
}

/** A search's answer, with the result blocks its searches brought back. */
function searched(answer: unknown, urls: readonly string[]) {
  const message = claudeMessage(answer);
  return {
    ...message,
    content: [
      { type: 'server_tool_use', id: 'srv1', name: 'web_search', input: { query: 'euro 2026' } },
      { type: 'web_search_tool_result', tool_use_id: 'srv1', content: urls.map(url => ({ type: 'web_search_result', url, title: url, page_age: null, encrypted_content: 'x' })) },
      ...message.content,
    ],
  } as typeof message;
}

const NEWS = {
  news: true,
  important: true,
  headline: 'Le tirage des barrages est fait : l’Italie jouera le pays de Galles.',
  points: [
    { text: 'Match le 26 mars à Cardiff.', sources: [0, 1] },
    { text: 'Un point sans source sûre.', sources: [2] },
  ],
  sources: [
    { url: 'https://www.gazzetta.example/spareggi', title: 'Spareggi, l’Italia pesca il Galles', site: 'Gazzetta', lang: 'it', day: '2026-10-17' },
    { url: 'https://reddit.example/r/soccer/1', title: 'Play-off draw thread', site: 'r/soccer', lang: 'en', day: null },
    { url: 'https://made-up.example/never-searched', title: 'Invented', site: 'Nowhere', lang: 'en', day: null },
  ],
  dates: [
    { day: '2027-03-26', time: '20:45', title: 'Pays de Galles – Italie' },
    { day: '2020-01-01', time: null, title: 'Already gone' },
  ],
};

describe('Radar on the server', () => {
  it('searches a new subject at once and writes what it found, its sources checked against the searches', async () => {
    server = createTestServer();
    server.claude.reply(searched({ ...NEWS, emoji: '⚽' }, ['https://www.gazzetta.example/spareggi', 'https://reddit.example/r/soccer/1/']));
    addSubject(server, 's1');
    server.radar.searcher.start();
    await server.radar.searcher.idle();
    await server.radar.searcher.stop();

    expect(server.claude.userText()).toContain('<subject>Euro 2026</subject>');
    expect(server.claude.userText()).toContain('Language: French.');
    expect(server.claude.userText()).toContain('first search');
    expect(server.claude.userText()).toContain('Emoji: pick one.');
    const subject = subjectFromRecord(server.records.get(SUBJECT_TYPE, 's1')!);
    expect(subject).toMatchObject({ status: 'idle', error: null, checkedAt: T0, emoji: '⚽' });
    const briefings = server.records.ofType(BRIEFING_TYPE).map(briefingFromRecord);
    expect(briefings).toHaveLength(1);
    const [briefing] = briefings;
    expect(briefing).toMatchObject({ subjectId: 's1', important: true, lang: 'fr', since: null });
    // The made-up address is gone, and the point resting on it alone with it.
    expect(briefing!.sources.map(source => source.site)).toEqual(['Gazzetta', 'r/soccer']);
    expect(briefing!.points).toEqual([{ text: 'Match le 26 mars à Cardiff.', sources: [0, 1] }]);
    expect(briefing!.dates).toEqual([{ day: '2027-03-26', time: '20:45', title: 'Pays de Galles – Italie' }]);
  });

  it('writes no briefing when nothing is new, and tells Claude what the person already knows', async () => {
    server = createTestServer();
    server.claude.reply(searched({ ...NEWS, emoji: '⚽' }, ['https://www.gazzetta.example/spareggi', 'https://reddit.example/r/soccer/1']), claudeMessage({ news: false, emoji: '🏆' }));
    addSubject(server, 's1');
    server.radar.searcher.start();
    await server.radar.searcher.idle();
    // A device asks for a search now.
    server.time.value = T0 + 3_600_000;
    server.sync.push([rec(SUBJECT_TYPE as never, 's1', { refreshAsked: server.time.value }, server.time.value)]);
    server.radar.searcher.tick();
    await server.radar.searcher.idle();
    await server.radar.searcher.stop();

    expect(server.claude.requests).toHaveLength(2);
    // Its emoji was picked on the first search: the second asks for none, and keeps it.
    expect(server.claude.userText(1)).not.toContain('Emoji:');
    expect(subjectFromRecord(server.records.get(SUBJECT_TYPE, 's1')!).emoji).toBe('⚽');
    expect(server.claude.userText(1)).toContain('<previous>');
    expect(server.claude.userText(1)).toContain('Le tirage des barrages');
    expect(server.records.ofType(BRIEFING_TYPE)).toHaveLength(1);
    expect(subjectFromRecord(server.records.get(SUBJECT_TYPE, 's1')!).checkedAt).toBe(T0 + 3_600_000);
  });

  it('says why a search failed, and tries again only an hour later', async () => {
    server = createTestServer();
    server.claude.reply(claudeMessage('Pas de JSON ici.'));
    addSubject(server, 's1');
    server.radar.searcher.start();
    await server.radar.searcher.idle();
    expect(subjectFromRecord(server.records.get(SUBJECT_TYPE, 's1')!)).toMatchObject({ status: 'failed', error: 'Unreadable answer from Claude', checkedAt: null });
    server.time.value = T0 + 30 * 60_000;
    server.radar.searcher.tick();
    await server.radar.searcher.idle();
    await server.radar.searcher.stop();
    expect(server.claude.requests).toHaveLength(1);
  });

  it('waits for the slot before the hour it rings, and leaves a paused subject alone', async () => {
    server = createTestServer();
    const morning = wallToInstant('2026-10-19T07:15', ZONE);
    addSubject(server, 's1', { checkedAt: wallToInstant('2026-10-18T07:15', ZONE), triedAt: wallToInstant('2026-10-18T07:15', ZONE) });
    addSubject(server, 's2', { paused: true });
    server.radar.searcher.start();
    await server.radar.searcher.idle();
    expect(server.claude.requests).toHaveLength(0);
    server.claude.reply(searched({ news: false }, []));
    server.time.value = morning;
    server.radar.searcher.tick();
    await server.radar.searcher.idle();
    await server.radar.searcher.stop();
    expect(server.claude.requests).toHaveLength(1);
  });

  it('empties its bin after a week, the briefings going with their subject, and keeps a subject’s latest in archives', async () => {
    server = createTestServer();
    server.claude.reply(searched(NEWS, ['https://www.gazzetta.example/spareggi', 'https://reddit.example/r/soccer/1']));
    addSubject(server, 's1');
    server.radar.searcher.start();
    await server.radar.searcher.idle();
    await server.radar.searcher.stop();
    const [file] = radarMarkdown(server.records.all());
    expect(file!.path).toBe('Radar/Radar.md');
    expect(file!.text).toContain('## Euro 2026');
    expect(file!.text).toContain('Le tirage des barrages');
    expect(file!.text).toContain('(<https://www.gazzetta.example/spareggi>)');

    server.sync.push([rec(SUBJECT_TYPE as never, 's1', { trashedAt: T0 }, T0 + 1000)]);
    expect(tidyRadar(server.records, server.sync, T0 + 2 * 86_400_000)).toBe(0);
    expect(tidyRadar(server.records, server.sync, T0 + 8 * 86_400_000)).toBe(2);
    expect(server.records.ofType(BRIEFING_TYPE).map(briefingFromRecord)[0]!.deletedAt).not.toBeNull();
  });

  it('keeps a subject’s emoji only while it has none and its words are those searched', async () => {
    server = createTestServer();
    server.claude.reply(searched({ news: false, emoji: '📱' }, []));
    addSubject(server, 's1', { title: 'Pixel 11 GrapheneOS' });
    server.radar.searcher.start();
    // Renamed while it is searched: the emoji answers the old words, so it waits for the next search.
    server.sync.push([rec(SUBJECT_TYPE as never, 's1', { title: 'Pixel 12' }, T0 + 1)]);
    await server.radar.searcher.idle();
    await server.radar.searcher.stop();
    expect(subjectFromRecord(server.records.get(SUBJECT_TYPE, 's1')!).emoji).toBeNull();
  });

  it('never asks for nor writes an emoji over one the person picked', async () => {
    server = createTestServer();
    server.claude.reply(searched({ news: false, emoji: '🏆' }, []));
    addSubject(server, 's1', { emoji: '🦁', emojiPicked: true });
    server.radar.searcher.start();
    await server.radar.searcher.idle();
    await server.radar.searcher.stop();
    expect(server.claude.userText()).not.toContain('Emoji:');
    expect(subjectFromRecord(server.records.get(SUBJECT_TYPE, 's1')!)).toMatchObject({ emoji: '🦁', emojiPicked: true });
  });

  it('reads one emoji that pictures the subject, and nothing else', () => {
    server = createTestServer();
    expect(readEmoji('⚽')).toBe('⚽');
    expect(readEmoji(' 🏎️ ')).toBe('🏎️');
    expect(readEmoji('🇮🇹')).toBe('🇮🇹');
    expect(readEmoji('👩‍💻')).toBe('👩‍💻');
    expect(readEmoji('⚽🏆')).toBeNull();
    expect(readEmoji('📰')).toBeNull();
    expect(readEmoji('football')).toBeNull();
    expect(readEmoji('A')).toBeNull();
    expect(readEmoji(7)).toBeNull();
    expect(readFound({ news: false, emoji: '🚀' }, new Set(), '2026-10-18')).toMatchObject({ news: false, emoji: '🚀' });
  });

  it('reads an answer that says nothing is new, and refuses one with no point resting on a source', () => {
    server = createTestServer();
    expect(readFound({ news: false }, new Set(), '2026-10-18')).toMatchObject({ news: false });
    expect(readFound({ ...NEWS, sources: [] }, new Set(['x']), '2026-10-18')).toBeNull();
  });
});
