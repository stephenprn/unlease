/**
 * The person's own settings kept on the server, as each app's Réglages lists them: an app's own
 * sections marked `personal`, then their Immich where the app shows its photos (Pages, Contacts);
 * Immich's address opens in every app (an old link to the Administration's).
 */
import type { AppAdminSection } from '../../../screens/AdminScreen';
import { OWN_SHARED, ownPlaces, ownSetting } from '../ownSettings';

const section = (id: string, personal: boolean): AppAdminSection => ({ id, title: () => id, icon: 'calendar', line: () => ({ tone: 'ok', title: id, meta: '' }), render: () => null, personal });
const SECTIONS = [section('calendar-holidays', true), section('calendar-publish', true), section('calendar-ask', false)];

describe('the person’s own settings', () => {
  it('are an app’s personal sections, and Immich where the app shows its photos', () => {
    expect(ownPlaces('calendar', SECTIONS).map(place => place.id)).toEqual(['calendar-holidays', 'calendar-publish']);
    expect(ownPlaces('pages', [section('pages-ask', false)]).map(place => place.id)).toEqual(['immich']);
    expect(ownPlaces('contacts').map(place => place.id)).toEqual(['immich']);
    for (const app of ['notes', 'tasks', 'clock', 'radar'] as const) expect(ownPlaces(app)).toEqual([]);
    // Immich is each person's own: never a section of the Administration.
    expect(OWN_SHARED).toEqual(['immich']);
  });

  it('are found by their address, Immich’s in every app', () => {
    expect(ownSetting('calendar', 'calendar-publish', SECTIONS)?.id).toBe('calendar-publish');
    // What is the server's stays in the Administration.
    expect(ownSetting('calendar', 'calendar-ask', SECTIONS)).toBeNull();
    expect(ownSetting('notes', 'immich')?.id).toBe('immich');
    expect(ownSetting('notes', 'calendar-holidays')).toBeNull();
  });
});
