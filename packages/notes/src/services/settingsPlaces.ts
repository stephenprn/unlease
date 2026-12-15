/**
 * Carnet's places a search finds (`core/services/settingsSearch`), beside every app's: in Réglages
 * its own section, first (« Carnet »: the board's layout, the row under the search bar, the protected section), cleaning the links saved and the Keep import (« Importer », the first row of
 * « Données », opening its wizard); in the Administration, Seerr, Meta's token, and « Ce que Claude relève » in
 * Claude's section.
 */
import { tx } from '@unlease/core/i18n';
import { SETTINGS_SECTIONS, type SettingsPlace } from '@unlease/core/services/settingsSearch';
import type { GlyphName } from '@unlease/design/glyphs';

import { APP_NAME } from '../brand';
import { META_TITLE } from './admin';

/**
 * Réglages' « Carnet » section, the page's first (as Agenda's « Agenda »), as an address: the web's
 * `#notes`, the phone's `section`. (The web's reminders were a section of their own, `#reminders`,
 * before reminders became Tasks': that address still opens Réglages at its top, on this one.)
 */
export const NOTES_SETTINGS_SECTION = 'notes';
const KEEP_WORDS = ['keep', 'google keep', 'takeout', 'import'];

export const NOTES_SETTINGS_PLACES: readonly SettingsPlace<GlyphName>[] = [
  { id: 'notes-layout', app: 'notes', area: 'settings', section: NOTES_SETTINGS_SECTION, title: tx('Board layout'), within: APP_NAME, glyph: 'grid', words: ['tableau', 'mur', 'liste', 'colonnes', 'grille', 'board', 'layout', 'wall', 'list', 'columns', 'grid'] },
  { id: 'notes-board-row', app: 'notes', area: 'settings', section: NOTES_SETTINGS_SECTION, title: tx('Under the search bar'), within: APP_NAME, glyph: 'collections', words: ['recherche', 'barre', 'collections', 'labels', 'libelles', 'filtres', 'cette semaine', 'listes', 'search', 'bar', 'collections', 'labels', 'tags', 'filters', 'this week', 'lists'] },
  { id: 'notes-protected', app: 'notes', area: 'settings', section: NOTES_SETTINGS_SECTION, title: tx('Protected section'), within: APP_NAME, glyph: 'lock', words: ['protege', 'protegee', 'proteger', 'verrou', 'verrouiller', 'mot de passe', 'secret', 'cache', 'empreinte', 'protected', 'lock', 'password', 'private', 'hidden', 'fingerprint'] },
  { id: 'notes-clean-links', app: 'notes', area: 'settings', section: SETTINGS_SECTIONS.data, title: tx('Clean saved links'), within: tx('Data'), glyph: 'broom', words: ['suivi', 'pistage', 'utm', 'fbclid', 'tracking', 'clean', 'links'] },
  // The import's wizard, its own page on the web and its own screen on the phone.
  { id: 'notes-keep', app: 'notes', area: 'settings', section: SETTINGS_SECTIONS.import, title: tx('Import from Google Keep'), within: null, glyph: 'download', words: KEEP_WORDS },
  // « Ce que Claude relève »: the phone's row is in the Administration's Claude section (`LinkReading`).
  { id: 'notes-templates', app: 'notes', area: 'admin', section: 'reading', title: tx('Facts Claude notes'), within: 'Claude', glyph: 'list', words: ['information', 'informations', 'releve', 'relever', 'fiche', 'fiches', 'modele', 'champ', 'champs', 'extraire', 'facts', 'fact', 'notes', 'template', 'templates', 'field', 'fields', 'extract'], only: 'phone' },
  // The web's, in the same place (`ReadingExtras`).
  { id: 'notes-templates', app: 'notes', area: 'admin', section: 'reading', title: tx('Facts Claude notes'), within: 'Claude', glyph: 'list', words: ['information', 'informations', 'releve', 'relever', 'fiche', 'fiches', 'modele', 'champ', 'champs', 'extraire', 'facts', 'fact', 'notes', 'template', 'templates', 'field', 'fields', 'extract'], only: 'web' },
  { id: 'notes-seerr', app: 'notes', area: 'admin', section: 'seerr', title: 'Seerr', within: null, glyph: 'film', words: ['overseerr', 'jellyseerr', 'jellyfin', 'plex', 'films', 'series', 'demandes', 'movies', 'shows', 'requests'] },
  { id: 'notes-meta', app: 'notes', area: 'admin', section: 'meta', title: META_TITLE, within: null, glyph: 'camera', words: ['instagram', 'facebook', 'meta', 'reel', 'reels', 'publication', 'jeton', 'graph', 'token', 'post', 'posts'] },
];
