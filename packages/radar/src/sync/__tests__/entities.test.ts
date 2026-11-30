import { describe, expect, it } from 'vitest';
import { isValidField } from '@unlease/core/sync/schema';
import { briefingFields, briefingFromRecord, radarSettingsFromRecord, subjectFields, subjectFromRecord } from '../entities';

describe('Radar’s records', () => {
  it('reads a subject back as it was written, its defaults where it is partial', () => {
    const fields = subjectFields({ title: 'Euro 2026', every: 'week', notifyAt: '19:00', notify: true, paused: false, endsOn: '2026-07-19', lang: 'fr', createdAt: 5 });
    for (const [field, value] of Object.entries(fields)) expect(isValidField('subject', field, value)).toBe(true);
    const subject = subjectFromRecord({ type: 'subject', id: 's1', fields, clocks: {} });
    expect(subject).toMatchObject({ title: 'Euro 2026', every: 'week', notifyAt: '19:00', endsOn: '2026-07-19', status: 'idle', checkedAt: null });
    expect(subjectFromRecord({ type: 'subject', id: 's2', fields: { title: 'x', every: 'hourly' }, clocks: {} })).toMatchObject({ every: 'day', notify: true, lang: 'en' });
  });

  it('keeps a briefing’s lists within bounds and its points on sources that exist', () => {
    const fields = briefingFields({
      subjectId: 's1',
      at: 10,
      since: null,
      lang: 'fr',
      headline: 'Le tirage est fait.',
      points: [{ text: 'L’Italie face au pays de Galles.', sources: [0, 1] }],
      sources: [{ url: 'https://example.org/a', title: 'Spareggi', site: 'Gazzetta', lang: 'it', day: '2026-11-29' }],
      dates: [{ day: '2026-12-08', time: null, title: 'Billetterie' }],
      important: true,
      deletedAt: null,
    });
    for (const [field, value] of Object.entries(fields)) expect(isValidField('briefing', field, value)).toBe(true);
    const read = briefingFromRecord({ type: 'briefing', id: 'b1', fields: { ...fields, sources: [...(fields.sources as unknown[]), { url: 'javascript:alert(1)', title: 'x' }] }, clocks: {} });
    expect(read.sources).toHaveLength(1);
    expect(read.points[0]!.sources).toEqual([0]);
    expect(read.dates).toEqual([{ day: '2026-12-08', time: null, title: 'Billetterie' }]);
  });

  it('reads the settings with their defaults before any is written', () => {
    expect(radarSettingsFromRecord(undefined)).toEqual({ notifyAt: '08:00', timeZone: '' });
    expect(isValidField('radarSettings', 'timeZone', 'America/Argentina/Buenos_Aires')).toBe(true);
    expect(isValidField('radarSettings', 'notifyAt', '24:00')).toBe(false);
  });
});
