import { describe, expect, it } from 'vitest';

import type { CalendarFeed, CalendarShare } from '../../models/events';
import { hiddenFeedIds } from '../occurrences';
import { busyTitled, inviteChanges, invitations, isListedFeed, liveShares, peopleToInvite, sharingLine } from '../sharedCalendars';
import { shownNow } from '../shown';

const share = (over: Partial<CalendarShare>): CalendarShare => ({ id: 's1', personId: 'lea', personName: 'Léa', personColor: 'violet', detail: 'details', state: 'pending', createdAt: 1, deletedAt: null, ...over });
const feed = (over: Partial<CalendarFeed>): CalendarFeed => ({ id: 'f1', kind: 'person', name: 'Camille', url: 'person:camille', account: '', color: 'blue', hidden: false, position: 'a0', refreshedAt: null, error: '', accepted: false, detail: 'details', createdAt: 1, deletedAt: null, ...over });
const PEOPLE = [
  { id: 'me', name: 'Camille', color: 'green' },
  { id: 'lea', name: 'Léa', color: 'violet' },
  { id: 'hugo', name: 'Hugo', color: 'blue' },
];

describe('one’s calendar shared with people', () => {
  it('offers the people it is not offered to yet, and someone who declined again', () => {
    expect(peopleToInvite(PEOPLE, [share({})], 'me').map(person => person.id)).toEqual(['hugo']);
    expect(peopleToInvite(PEOPLE, [share({ state: 'declined' })], 'me').map(person => person.id)).toEqual(['lea', 'hugo']);
    expect(peopleToInvite(PEOPLE, [share({ deletedAt: 5 })], 'me').map(person => person.id)).toEqual(['lea', 'hugo']);
  });

  it('asks again with a fresh invitation, the declined one gone in the same batch', () => {
    const changes = inviteChanges(PEOPLE[1]!, 'busy', [share({ state: 'declined' })], 1_800_000_000_000);
    expect(changes).toHaveLength(2);
    expect(changes[0]).toEqual({ type: 'calendarShare', id: 's1', patch: { deletedAt: 1_800_000_000_000 } });
    expect(changes[1]!.id).not.toBe('s1');
    expect(changes[1]!.patch).toMatchObject({ personId: 'lea', personName: 'Léa', detail: 'busy', deletedAt: null });
    // The state is the server's to write.
    expect(changes[1]!.patch).not.toHaveProperty('state');
  });

  it('says in a line who it is shared with', () => {
    expect(sharingLine([]).tone).toBe('off');
    expect(sharingLine([share({ state: 'declined' })]).tone).toBe('off');
    expect(sharingLine([share({}), share({ id: 's2', personId: 'hugo', personName: 'Hugo', state: 'accepted', createdAt: 2 })]).tone).toBe('ok');
    expect(liveShares([share({ deletedAt: 3 })])).toEqual([]);
  });
});

describe('a calendar someone shares with this person', () => {
  it('is an invitation until accepted: not among the calendars, its events left out', () => {
    const offered = feed({});
    const accepted = feed({ id: 'f2', accepted: true });
    expect(invitations([offered, accepted]).map(each => each.id)).toEqual(['f1']);
    expect(isListedFeed(offered)).toBe(false);
    expect(isListedFeed(accepted)).toBe(true);
    expect([...hiddenFeedIds([offered, accepted])]).toEqual(['f1']);
    expect(Object.keys(shownNow({ feeds: [offered, accepted], prefs: { birthdays: false, tasks: false, pageDates: false, sport: false, weather: false } }))).toContain('feed:f2');
    expect(Object.keys(shownNow({ feeds: [offered, accepted], prefs: { birthdays: false, tasks: false, pageDates: false, sport: false, weather: false } }))).not.toContain('feed:f1');
  });

  it('names an event of a calendar shared only when busy', () => {
    const feeds = { f1: feed({ accepted: true, detail: 'busy' }), f2: feed({ id: 'f2', accepted: true }) };
    const events = [
      { id: 'a', feedId: 'f1', title: '' },
      { id: 'b', feedId: 'f2', title: '' },
      { id: 'c', feedId: null, title: '' },
    ];
    expect(busyTitled(events, feeds, 'Occupé').map(event => event.title)).toEqual(['Occupé', '', '']);
  });
});
