import { describe, expect, it } from 'vitest';
import { wallToInstant } from '@unlease/calendar/services/time';
import type { Briefing } from '../../models/briefing';
import type { RadarSettings } from '../../models/settings';
import type { Subject } from '../../models/subject';
import { askStamp, nextSearchAt, planNotices, refreshPending, ringAfter, searchDue, searchHours } from '../schedule';

const ZONE = 'Europe/Paris';
const settings: RadarSettings = { notifyAt: '08:00', timeZone: ZONE };
const at = (wall: string): number => wallToInstant(wall, ZONE);

function subject(patch: Partial<Subject> = {}): Subject {
  return {
    id: 's1',
    title: 'Euro 2026',
    emoji: null,
    emojiPicked: false,
    every: 'day',
    notifyAt: null,
    notify: true,
    paused: false,
    endsOn: null,
    lang: 'fr',
    readAt: null,
    refreshAsked: null,
    status: 'idle',
    error: null,
    triedAt: null,
    checkedAt: null,
    newsAt: null,
    createdAt: at('2026-11-01T10:00'),
    trashedAt: null,
    deletedAt: null,
    editedAt: at('2026-11-01T10:00'),
    ...patch,
  };
}

function briefing(patch: Partial<Briefing> = {}): Briefing {
  return { id: 'b1', subjectId: 's1', at: at('2026-11-30T07:15'), since: null, lang: 'fr', headline: 'Le tirage est fait.', points: [], sources: [], dates: [], important: false, deletedAt: null, ...patch };
}

describe('when a subject is searched', () => {
  it('lays its searches before the hour it rings', () => {
    expect(searchHours(subject(), settings)).toEqual(['07:15']);
    expect(searchHours(subject({ every: '12h' }), settings)).toEqual(['07:15', '19:15']);
    expect(searchHours(subject({ every: '6h', notifyAt: '07:00' }), settings)).toEqual(['00:15', '06:15', '12:15', '18:15']);
  });

  it('searches a new subject at once, then on the slot a rate after its last search', () => {
    const now = at('2026-11-30T15:00');
    expect(nextSearchAt(subject(), settings, now)).toBe(now);
    const checked = subject({ checkedAt: at('2026-11-30T07:16'), triedAt: at('2026-11-30T07:16') });
    expect(nextSearchAt(checked, settings, now)).toBe(at('2026-12-01T07:15'));
    // Searched by hand at 15:00: the next day's slot still comes, a few hours less than a day after.
    const byHand = subject({ checkedAt: now, triedAt: now });
    expect(nextSearchAt(byHand, settings, now)).toBe(at('2026-12-01T07:15'));
    const weekly = subject({ every: 'week', checkedAt: at('2026-11-30T07:16') });
    expect(nextSearchAt(weekly, settings, now)).toBe(at('2026-12-07T07:15'));
    const twice = subject({ every: '12h', checkedAt: at('2026-11-30T07:16') });
    expect(nextSearchAt(twice, settings, now)).toBe(at('2026-11-30T19:15'));
  });

  it('keeps its own hour across a change of the clocks', () => {
    const checked = subject({ checkedAt: at('2026-10-24T07:15') });
    expect(nextSearchAt(checked, settings, at('2026-10-24T12:00'))).toBe(at('2026-10-25T07:15'));
  });

  it('stops for a paused, manual, binned or finished subject', () => {
    const now = at('2026-11-30T15:00');
    expect(nextSearchAt(subject({ paused: true }), settings, now)).toBeNull();
    expect(nextSearchAt(subject({ every: 'manual' }), settings, now)).toBeNull();
    expect(nextSearchAt(subject({ trashedAt: now }), settings, now)).toBeNull();
    expect(nextSearchAt(subject({ endsOn: '2026-11-29' }), settings, now)).toBeNull();
    // Its last day is still followed.
    expect(nextSearchAt(subject({ endsOn: '2026-11-30' }), settings, now)).toBe(now);
    expect(nextSearchAt(subject({ endsOn: '2026-11-30', checkedAt: at('2026-11-30T07:15') }), settings, now)).toBeNull();
  });

  it('tries a failed search again an hour later, and at once when asked', () => {
    const now = at('2026-11-30T15:00');
    const failed = subject({ status: 'failed', triedAt: at('2026-11-30T14:30') });
    expect(searchDue(failed, settings, now)).toBe(false);
    expect(searchDue(failed, settings, at('2026-11-30T15:31'))).toBe(true);
    const asked = subject({ ...failed, refreshAsked: at('2026-11-30T14:50') });
    expect(searchDue(asked, settings, now)).toBe(true);
    expect(refreshPending(asked)).toBe(true);
    // A manual subject is searched only when asked.
    expect(searchDue(subject({ every: 'manual', checkedAt: at('2026-11-20T08:00') }), settings, now)).toBe(false);
    expect(searchDue(subject({ every: 'manual', checkedAt: at('2026-11-20T08:00'), triedAt: at('2026-11-20T08:00'), refreshAsked: now }), settings, now)).toBe(true);
  });
});

describe('a refresh asked', () => {
  it('is stamped after the last try, whatever the clock of the device says', () => {
    const tried = at('2026-11-30T09:00');
    expect(askStamp({ triedAt: tried }, tried + 60_000)).toBe(tried + 60_000);
    // A device a few minutes behind the server still asks a new search.
    const asked = askStamp({ triedAt: tried }, tried - 3 * 60_000);
    expect(asked).toBe(tried + 1);
    expect(searchDue(subject({ triedAt: tried, refreshAsked: asked, checkedAt: tried }), settings, tried + 1_000)).toBe(true);
    expect(askStamp({ triedAt: null }, 5)).toBe(5);
  });
});

describe('when its news rings', () => {
  it('rings at the next hour after the search', () => {
    expect(ringAfter(subject(), settings, at('2026-11-30T07:15'))).toBe(at('2026-11-30T08:00'));
    expect(ringAfter(subject(), settings, at('2026-11-30T09:00'))).toBe(at('2026-12-01T08:00'));
    expect(ringAfter(subject({ notifyAt: '18:30' }), settings, at('2026-11-30T09:00'))).toBe(at('2026-11-30T18:30'));
  });

  it('plans the newest unread briefing, late at once, never stale', () => {
    const now = at('2026-11-30T07:30');
    const notices = planNotices([subject()], [briefing({ id: 'old', at: at('2026-11-29T07:15') }), briefing()], settings, now);
    expect(notices).toEqual([{ key: 'radar-b1', subjectId: 's1', briefingId: 'b1', at: at('2026-11-30T08:00'), important: false }]);
    // Synced late: rung at once.
    expect(planNotices([subject()], [briefing()], settings, at('2026-11-30T09:30'))[0]!.at).toBe(at('2026-11-30T09:30'));
    // Too late, read, or turned off: nothing.
    expect(planNotices([subject()], [briefing()], settings, at('2026-11-30T12:00'))).toEqual([]);
    expect(planNotices([subject({ readAt: at('2026-11-30T07:20') })], [briefing()], settings, now)).toEqual([]);
    expect(planNotices([subject({ notify: false })], [briefing()], settings, now)).toEqual([]);
  });

  it('rings news that lands after its hour this morning as it lands, a refresh later in the day the next morning', () => {
    // A 07:15 search retried at 08:15: its 08:20 news rings at once, not tomorrow.
    const late = briefing({ at: at('2026-11-30T08:20') });
    expect(planNotices([subject()], [late], settings, at('2026-11-30T08:21'))[0]!.at).toBe(at('2026-11-30T08:21'));
    expect(planNotices([subject()], [late], settings, at('2026-11-30T08:00'))[0]!.at).toBe(at('2026-11-30T08:20'));
    // Asked at 15:00: tomorrow's ring.
    const afternoon = briefing({ at: at('2026-11-30T15:05') });
    expect(planNotices([subject()], [afternoon], settings, at('2026-11-30T15:06'))[0]!.at).toBe(at('2026-12-01T08:00'));
  });
});
