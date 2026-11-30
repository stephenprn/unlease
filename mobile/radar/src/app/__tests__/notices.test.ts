/**
 * A subject's news armed to ring at its hour (Notifee mocked): the newest unread briefing of each
 * subject that rings, at once when its hour went by a little while ago, gone once read on any device,
 * when the subject goes quiet, or when this phone is told not to ring.
 */
import { wallToInstant } from '@unlease/calendar/services/time';
import { briefingFields } from '@unlease/radar/sync/entities';
import { BRIEFING_TYPE } from '@unlease/radar/sync/types';
import { closeDatabase, openDatabase } from '@shared/data/db/database';
import { resetReminders } from '@shared/platform/reminders';
import { bootstrap, resetBootstrap } from '@app/bootstrap';
import { reconcileNotices } from '@app/notices';
import { createSubject, markRead, setDefaultHour, setNotify } from '@app/store/actions';
import { mergeRemote, resetLibrary } from '@app/store/libraryStore';
import { setPrefs } from '@app/store/prefs';

import { state as notifee, __reset as resetNotifee } from '../../../__mocks__/@notifee/react-native';
import { __reset as resetNative } from '../../../../shared/__mocks__/NativeReminders';

const ZONE = 'Europe/Paris';
const at = (wall: string): number => wallToInstant(wall, ZONE);

/** A briefing as the server writes it, under its own clock. */
function serverBriefing(id: string, subjectId: string, time: number, important = false): void {
  const fields = briefingFields({ subjectId, at: time, since: null, lang: 'fr', headline: 'Le tirage est fait.', points: [{ text: 'L’Italie face au pays de Galles.', sources: [] }], sources: [], dates: [], important, deletedAt: null });
  mergeRemote([{ type: BRIEFING_TYPE, id, fields, clocks: Object.fromEntries(Object.keys(fields).map(key => [key, `${String(time).padStart(13, '0')}-0000-server`])) }]);
}

beforeEach(() => {
  resetNotifee();
  resetNative();
  resetReminders();
  closeDatabase();
  resetLibrary();
  resetBootstrap();
  openDatabase({ name: 'app.sqlite' });
  bootstrap();
  setPrefs({ ringsHere: true });
  jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: ZONE } as Intl.ResolvedDateTimeFormatOptions);
});

afterEach(() => jest.restoreAllMocks());

describe('a subject’s news', () => {
  it('rings at its hour, marked when important, and goes once read', async () => {
    const searched = at('2026-11-30T07:15');
    const id = createSubject({ title: 'Euro 2026', every: 'day', notifyAt: null, notify: true, endsOn: null }, searched - 60_000);
    setDefaultHour('08:00', searched - 50_000);
    serverBriefing('b1', id, searched, true);
    await reconcileNotices(searched + 60_000);
    const armed = notifee.armed.get('radar-b1')!;
    expect(armed.title).toBe('Important : Euro 2026');
    expect(armed.timestamp).toBe(at('2026-11-30T08:00'));
    markRead(id, searched + 120_000);
    await reconcileNotices(searched + 180_000);
    expect(notifee.armed.has('radar-b1')).toBe(false);
    expect(notifee.cancelled).toContain('radar-b1');
  });

  it('rings at once when its hour went by while the phone had not synced, and not when quiet', async () => {
    const searched = at('2026-11-30T07:15');
    const id = createSubject({ title: 'Euro 2026', every: 'day', notifyAt: null, notify: true, endsOn: null }, searched - 60_000);
    setDefaultHour('08:00', searched - 50_000);
    // The book kept once (a first run rings nothing late, so a new install does not ring a burst).
    await reconcileNotices(searched - 40_000);
    // The briefing synced only after its hour went by: it rings at once.
    serverBriefing('b1', id, searched);
    await reconcileNotices(at('2026-11-30T09:00'));
    expect(notifee.shown).toEqual(['radar-b1']);
    setNotify(id, false, at('2026-11-30T09:01'));
    await reconcileNotices(at('2026-11-30T09:02'));
    expect(notifee.armed.size).toBe(0);
  });

  it('stays quiet on a phone told not to ring', async () => {
    const searched = at('2026-11-30T07:15');
    const id = createSubject({ title: 'Euro 2026', every: 'day', notifyAt: null, notify: true, endsOn: null }, searched - 60_000);
    serverBriefing('b1', id, searched);
    setPrefs({ ringsHere: false });
    await reconcileNotices(searched + 60_000);
    expect(notifee.armed.size).toBe(0);
  });
});
