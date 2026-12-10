/**
 * The demo's subjects in Radar, all made up, as their briefings are: a phone's next system, a
 * football club, works on a bridge until they end, a film festival paused for now. Each briefing is
 * written as the server writes one, a few hours or days back; its sources are invented pages at
 * example addresses, in several languages, as Claude reads them. The newest on the phone is not
 * read yet, so it is marked new and would ring.
 */
import { addDays, instantToDay } from '@unlease/calendar/services/time';
import type { BriefingDate, BriefingPoint, BriefingSource } from '@unlease/radar/models/briefing';
import { briefingFields, subjectFields } from '@unlease/radar/sync/entities';
import { BRIEFING_TYPE, SUBJECT_TYPE } from '@unlease/radar/sync/types';

import type { LocalChange } from '@shared/app/store/records';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const source = (url: string, site: string, title: string, lang: string, day: string | null): BriefingSource => ({ url, site, title, lang, day });

export function radarChanges(now: number): { readonly time: number; readonly changes: LocalChange[] }[] {
  const today = instantToDay(now);
  const day = (offset: number): string => addDays(today, offset);
  const subject = (id: string, ago: number, title: string, fields: Partial<Parameters<typeof subjectFields>[0]> = {}, server: Record<string, unknown> = {}): LocalChange => ({
    type: SUBJECT_TYPE,
    id,
    patch: { ...subjectFields({ title, every: 'day', notifyAt: null, notify: true, paused: false, endsOn: null, lang: 'en', createdAt: now - ago, ...fields }), ...server },
  });
  const briefing = (id: string, subjectId: string, ago: number, since: number | null, headline: string, points: BriefingPoint[], sources: BriefingSource[], dates: BriefingDate[] = [], important = false): LocalChange => ({
    type: BRIEFING_TYPE,
    id,
    patch: briefingFields({ subjectId, at: now - ago, since: since === null ? null : now - since, lang: 'en', headline, points, sources, dates, important, deletedAt: null }),
  });
  return [
    {
      time: now - 20 * DAY,
      changes: [
        subject('demo-radar-juniper', 20 * DAY, 'Juniper OS 7 on the Lumen 4', {}, { emoji: '📱', checkedAt: now - 2 * HOUR, triedAt: now - 2 * HOUR, newsAt: now - 2 * HOUR, readAt: now - 2 * DAY }),
        subject('demo-radar-northwind', 18 * DAY, 'Northwind FC', { every: '12h', notifyAt: '19:00' }, { emoji: '⚽', checkedAt: now - 5 * HOUR, triedAt: now - 5 * HOUR, newsAt: now - DAY, readAt: now - 20 * HOUR }),
        subject('demo-radar-bridge', 15 * DAY, 'Harbor Bridge works', { every: 'week', endsOn: day(60) }, { emoji: '🌉', checkedAt: now - 3 * DAY, triedAt: now - 3 * DAY, newsAt: now - 3 * DAY, readAt: now - 3 * DAY + HOUR }),
        subject('demo-radar-festival', 12 * DAY, 'Tidewater Film Festival', { paused: true }, { emoji: '🎬', checkedAt: now - 9 * DAY, triedAt: now - 9 * DAY, newsAt: now - 9 * DAY, readAt: now - 9 * DAY }),
      ],
    },
    {
      time: now - 2 * DAY,
      changes: [
        briefing(
          'demo-radar-b-juniper-1',
          'demo-radar-juniper',
          2 * DAY,
          3 * DAY,
          'Juniper OS 7 beta 2 reaches the Lumen 4, with the new permission sheet but no face unlock yet.',
          [
            { text: 'Beta 2 is out for testers on the Lumen 4 and Lumen 4 Pro; the Lumen 3 is due with beta 3.', sources: [0, 1] },
            { text: 'Testers report the camera app crashing in low light; a fix is listed for beta 3.', sources: [1] },
          ],
          [
            source('https://juniper.example.org/blog/beta-2', 'juniper.example.org', 'Juniper OS 7 beta 2 is here', 'en', day(-2)),
            source('https://forum.example.net/r/juniperos/beta-2-thread', 'r/juniperos', 'Beta 2 megathread', 'en', day(-2)),
          ],
        ),
      ],
    },
    {
      time: now - 2 * HOUR,
      changes: [
        briefing(
          'demo-radar-b-juniper-2',
          'demo-radar-juniper',
          2 * HOUR,
          2 * DAY,
          'Juniper OS 7 beta 3 is out: face unlock arrives, and the stable release is set for the 15th.',
          [
            { text: 'Beta 3 adds face unlock and fixes the low-light camera crash testers reported on beta 2.', sources: [0, 2] },
            { text: 'The team sets the stable release for the Lumen 4 on the 15th; the Lumen 3 follows a week later.', sources: [0, 1] },
            { text: 'A German review finds battery life up about 8% over Juniper OS 6 in a week of use.', sources: [3] },
            { text: 'Japanese testers note the update is 2.1 GB and asks for 6 GB free.', sources: [4] },
          ],
          [
            source('https://juniper.example.org/blog/beta-3', 'juniper.example.org', 'Beta 3, and a date for the stable release', 'en', day(0)),
            source('https://social.example.com/@juniperos/1182', 'Mastodon · @juniperos', 'Stable on the 15th. Thanks to every tester!', 'en', day(0)),
            source('https://forum.example.net/r/juniperos/beta-3-thread', 'r/juniperos', 'Beta 3 is live: what changed', 'en', day(0)),
            source('https://technik.example.de/juniper-os-7-test', 'Technik Heute', 'Juniper OS 7 im Test: länger durch den Tag', 'de', day(-1)),
            source('https://gadget.example.jp/juniper7-beta3', 'Gadget Watch', 'Juniper OS 7 ベータ3 配信開始', 'ja', day(0)),
          ],
          [
            { day: day(15), time: null, title: 'Juniper OS 7 stable for the Lumen 4' },
            { day: day(22), time: null, title: 'Juniper OS 7 stable for the Lumen 3' },
          ],
          true,
        ),
      ],
    },
    {
      time: now - DAY,
      changes: [
        briefing(
          'demo-radar-b-northwind-1',
          'demo-radar-northwind',
          DAY,
          36 * HOUR,
          'Northwind FC beat Calder Town 2-1 and move up to third; their keeper is out for a month.',
          [
            { text: 'A late header from the captain gave Northwind the win after Calder had levelled in the second half.', sources: [0, 1] },
            { text: 'The first-choice keeper hurt a shoulder and should miss about four weeks.', sources: [0, 2] },
            { text: 'Fans on the club forum question the substitutions made at half time.', sources: [3] },
          ],
          [
            source('https://sport.example.org/northwind-calder', 'Harbor Sport', 'Northwind edge Calder in a tense finish', 'en', day(-1)),
            source('https://calcio.example.it/northwind-calder', 'Il Pallone di Prova', 'Northwind, rimonta e terzo posto', 'it', day(-1)),
            source('https://northwind.example.org/news/keeper-injury', 'northwind.example.org', 'Injury update', 'en', day(-1)),
            source('https://forum.example.net/r/northwindfc/match-thread', 'r/northwindfc', 'Post-match thread: Northwind 2-1 Calder', 'en', day(-1)),
          ],
          [{ day: day(4), time: '20:45', title: 'Northwind FC – Port Ellis' }],
        ),
      ],
    },
    {
      time: now - 3 * DAY,
      changes: [
        briefing(
          'demo-radar-b-bridge-1',
          'demo-radar-bridge',
          3 * DAY,
          10 * DAY,
          'Harbor Bridge closes to cars for two weekends while its deck is resurfaced; buses keep running.',
          [
            { text: 'The bridge closes to cars from Friday 22:00 to Monday 05:00 on the next two weekends.', sources: [0] },
            { text: 'Buses and bicycles still cross on one lane, with a speed limit of 20 km/h.', sources: [0, 1] },
          ],
          [
            source('https://city.example.org/works/harbor-bridge', 'City of Harbor', 'Harbor Bridge: weekend closures', 'en', day(-3)),
            source('https://news.example.org/harbor-bridge-closures', 'Harbor Daily', 'What the bridge closures mean for your commute', 'en', day(-3)),
          ],
          [
            { day: day(4), time: '22:00', title: 'Harbor Bridge closed to cars' },
            { day: day(11), time: '22:00', title: 'Harbor Bridge closed to cars again' },
          ],
        ),
      ],
    },
    {
      time: now - 9 * DAY,
      changes: [
        briefing(
          'demo-radar-b-festival-1',
          'demo-radar-festival',
          9 * DAY,
          null,
          'The Tidewater Film Festival names its jury; passes go on sale next month.',
          [{ text: 'A jury of five directors is named, chaired by a documentary maker from Lisbon.', sources: [0, 1] }],
          [
            source('https://tidewater.example.org/press/jury', 'tidewater.example.org', 'Meet this year’s jury', 'en', day(-9)),
            source('https://cinema.example.pt/tidewater-juri', 'Cinema em Prova', 'Tidewater anuncia o júri', 'pt', day(-9)),
          ],
        ),
      ],
    },
  ];
}
