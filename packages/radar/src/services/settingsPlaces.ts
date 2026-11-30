/**
 * Radar's places a search finds (`core/services/settingsSearch`): Réglages' « Radar » section (the
 * default hour its news rings, notifications on this phone).
 */
import { tx } from '@unlease/core/i18n';
import type { SettingsPlace } from '@unlease/core/services/settingsSearch';
import type { GlyphName } from '@unlease/design/glyphs';

/** Réglages' section, as an address: the web's `#radar`, the phone's `section`. */
export const RADAR_SETTINGS_SECTION = 'radar';

const own = (place: Omit<SettingsPlace<GlyphName>, 'app' | 'area' | 'section' | 'within'>): SettingsPlace<GlyphName> => ({
  ...place,
  app: 'radar',
  area: 'settings',
  section: RADAR_SETTINGS_SECTION,
  within: tx('News'),
});

export const RADAR_SETTINGS_PLACES: readonly SettingsPlace<GlyphName>[] = [
  own({ id: 'radar-hour', title: tx('Notification hour'), glyph: 'bell', words: ['heure', 'notification', 'matin', 'resume', 'hour', 'morning', 'digest', 'time'] }),
  own({ id: 'radar-phone', title: tx('Notify on this phone'), glyph: 'phone', words: ['telephone', 'notifications', 'sonner', 'phone', 'ring', 'alert'], only: 'phone' }),
];
