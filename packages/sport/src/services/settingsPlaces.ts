/**
 * Sport's places a search finds (`core/services/settingsSearch`): Réglages' « Sport » section (the
 * unit, the rest, how its end is said, where its sound plays), one's Strava account, and Strava's
 * application in the Administration.
 */
import { tx } from '@unlease/core/i18n';
import type { SettingsPlace } from '@unlease/core/services/settingsSearch';
import type { GlyphName } from '@unlease/design/glyphs';

/** Réglages' section, as an address: the web's `#sport`, the phone's `section`. */
export const SPORT_SETTINGS_SECTION = 'sport';

/** How a rest's end is said, in its info card on both clients: the rows themselves show only their values. */
export const REST_SETTINGS_INFO = tx(
  'When a rest is over, the screen flashes, then the phone vibrates, then a sound plays, each a little stronger, each step for the seconds you choose. Set a step to 0 to leave it out. With headphones only, nothing plays aloud when none are connected.',
);

const own = (place: Omit<SettingsPlace<GlyphName>, 'app' | 'area' | 'section' | 'within'>): SettingsPlace<GlyphName> => ({
  ...place,
  app: 'sport',
  area: 'settings',
  section: SPORT_SETTINGS_SECTION,
  within: tx('Sport [settings]'),
});

export const SPORT_SETTINGS_PLACES: readonly SettingsPlace<GlyphName>[] = [
  own({ id: 'sport-unit', title: tx('Weight unit'), glyph: 'settings', words: ['kg', 'lb', 'kilos', 'livres', 'pounds', 'unite', 'unit', 'poids', 'weight'] }),
  own({ id: 'sport-rest', title: tx('Rest between sets'), glyph: 'timer', words: ['repos', 'pause', 'recuperation', 'rest', 'break', 'series', 'sets', 'minuteur', 'timer'] }),
  own({ id: 'sport-auto', title: tx('Start the rest after each set'), glyph: 'go', words: ['automatique', 'auto', 'demarrer', 'start', 'serie', 'set'] }),
  own({ id: 'sport-alert', title: tx('End of the rest'), glyph: 'bell', words: ['fin', 'flash', 'vibration', 'vibrer', 'son', 'sound', 'alerte', 'alert', 'buzz', 'sonnerie'] }),
  own({ id: 'sport-output', title: tx('Sound plays on'), glyph: 'music', words: ['casque', 'ecouteurs', 'haut-parleur', 'enceinte', 'headphones', 'earbuds', 'speaker', 'bluetooth', 'audio'] }),
  { id: 'sport-strava', app: 'sport', area: 'settings', section: 'sport-strava', title: tx('Strava'), within: null, glyph: 'link', words: ['strava', 'activites', 'course', 'velo', 'importer', 'synchroniser', 'compte', 'activities', 'run', 'ride', 'import', 'sync', 'account'] },
  { id: 'sport-strava-app', app: 'sport', area: 'admin', section: 'sport-strava-app', title: tx('Strava application'), within: null, glyph: 'link', words: ['strava', 'api', 'client id', 'client secret', 'oauth', 'application'] },
];
