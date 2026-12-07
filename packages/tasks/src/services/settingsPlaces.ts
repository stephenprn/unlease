/**
 * Tasks' places a search finds (`core/services/settingsSearch`): Réglages' « Journée » section (the
 * morning's plan and the evening's review, what becomes of what is left over, a full day), and
 * whether this phone rings.
 */
import { tx } from '@unlease/core/i18n';
import type { SettingsPlace } from '@unlease/core/services/settingsSearch';
import type { GlyphName } from '@unlease/design/glyphs';

/** Réglages' section, as an address: the web's `#tasks`, the phone's `section`. */
export const TASKS_SETTINGS_SECTION = 'tasks';

/** How « Journée » works, in its info card on both clients: the rows themselves show only their values. */
export const DAY_SETTINGS_INFO = tx(
  'The morning’s notification skips a day already planned; the evening’s, a day with nothing planned. Both ring on your Android phones. Tasks left over are offered first when you plan the next day, moved to it, or put back in their lists. A full day is a warning, never a limit: Ivy Lee kept six.',
);

const own = (place: Omit<SettingsPlace<GlyphName>, 'app' | 'area' | 'section' | 'within'>): SettingsPlace<GlyphName> => ({
  ...place,
  app: 'tasks',
  area: 'settings',
  section: TASKS_SETTINGS_SECTION,
  within: tx('Your day'),
});

export const TASKS_SETTINGS_PLACES: readonly SettingsPlace<GlyphName>[] = [
  own({ id: 'tasks-plan', title: tx('Plan my day'), glyph: 'sun', words: ['planifier', 'journee', 'matin', 'notification', 'jours', 'plan', 'day', 'morning', 'prompt', 'weekdays'] }),
  own({ id: 'tasks-review', title: tx('Look back on my day'), glyph: 'moon', words: ['bilan', 'soir', 'point', 'revue', 'review', 'evening', 'shutdown', 'end'] }),
  own({ id: 'tasks-leftover', title: tx('Tasks left over'), glyph: 'refresh', words: ['reporter', 'reste', 'restees', 'lendemain', 'leftover', 'carry', 'roll', 'over', 'undone'] }),
  own({ id: 'tasks-cap', title: tx('A full day'), glyph: 'list', words: ['limite', 'nombre', 'trop', 'cap', 'limit', 'many', 'capacity'] }),
  own({ id: 'tasks-phone', title: tx('Ring on this phone'), glyph: 'phone', words: ['telephone', 'notifications', 'sonner', 'rappel', 'phone', 'ring', 'alert', 'reminder'], only: 'phone' }),
];
