/**
 * Pages' places a search finds (`core/services/settingsSearch`), beside every app's: in Réglages its
 * own section, first (« Pages »: the protected section and its password), the import from Notion or
 * Markdown (its own page on the web, its screen on the phone); in the Administration, the questions
 * about pages.
 */
import { tx } from '@unlease/core/i18n';
import { SETTINGS_SECTIONS, type SettingsPlace } from '@unlease/core/services/settingsSearch';
import type { GlyphName } from '@unlease/design/glyphs';

import { APP_NAME } from '../brand';

/** Réglages' « Pages » section, the page's first, as an address: the web's `#pages`, the phone's `section`. */
export const PAGES_SETTINGS_SECTION = 'pages';

/** What the protected section does, behind the « i » of Réglages' « Pages » on both clients. */
export const PAGES_PROTECTED_INFO = tx('The protected section keeps pages behind a password, out of the tree, search and the other apps.');

export const PAGES_SETTINGS_PLACES: readonly SettingsPlace<GlyphName>[] = [
  { id: 'pages-protected', app: 'pages', area: 'settings', section: PAGES_SETTINGS_SECTION, title: tx('Protected section'), within: APP_NAME, glyph: 'lock', words: ['protege', 'protegee', 'protegees', 'proteger', 'verrou', 'verrouiller', 'mot de passe', 'secret', 'cache', 'empreinte', 'protected', 'lock', 'password', 'private', 'hidden', 'fingerprint'] },
  { id: 'pages-import', app: 'pages', area: 'settings', section: SETTINGS_SECTIONS.import, title: tx('Import from Notion'), within: null, glyph: 'download', words: ['notion', 'markdown', 'md', 'obsidian', 'export', 'import', 'importer'] },
  { id: 'pages-ask', app: 'pages', area: 'admin', section: 'pages-ask', title: tx('Questions about pages'), within: null, glyph: 'bubble', words: ['demander', 'claude', 'ask', 'question', 'private', 'prive'] },
];
