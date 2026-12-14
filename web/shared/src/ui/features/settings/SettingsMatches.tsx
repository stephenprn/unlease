/**
 * Réglages' own search (`core/services/settingsSearch`): typing « grain », « budget » or « S3 » in
 * the field at the top of Réglages offers the place of Réglages or of the Administration that holds
 * it. While words are typed, the places found stand in for the sections, on one sheet: each row the
 * place's glyph, its name with the words that found it marked, and where it is (« Réglages ›
 * Apparence › Fond »), opening it in one press, on its page. An app's own search looks through its
 * things only; the spotlight lists the same places in a group of its own (`settingsRows`).
 */
import { useMemo } from 'react';

import { t } from '@unlease/core/i18n';
import { findSettings, placesFor, settingsPageOf, settingsWhere, type SettingsPlace } from '@unlease/core/services/settingsSearch';
import type { GlyphName } from '@unlease/design/glyphs';

import { adminShownNow, useAdminShown } from '../../../app/store/settings';
import { theApp } from '../../../modules';
import { EmptyLine } from '../../components/EmptyLine';
import { Highlight } from '../../components/Highlight';
import { Icon } from '../../components/Icon';
import { IconButton } from '../../components/IconButton';
import { adminPath, Link, settingsPath } from '../../router';
import { Section } from './Section';
import settings from './settings.module.css';
import styles from './settingsMatches.module.css';

export type WebSettingsPlace = SettingsPlace<GlyphName>;

/** The places of this app's Réglages and Administration on the web: every app's, then its own (`AppModule.settingsPlaces`); the Administration's for its admins only. */
function placesShown(adminShown: boolean): readonly WebSettingsPlace[] {
  const app = theApp();
  const places = placesFor(app.id, 'web', app.settingsPlaces ?? []);
  return adminShown ? places : places.filter(place => place.area !== 'admin');
}

/** The places a search finds on the web, as the spotlight reads them now. */
export const appSettingsPlaces = (): readonly WebSettingsPlace[] => placesShown(adminShownNow());

/** A place's address: a section of the Administration (`/notes/admin/backup`), or Réglages at one of its sections, on its page (`/notes/settings#language`, `/notes/settings/appearance#ground`). */
export function settingsPlacePath(place: SettingsPlace<string>): string {
  return place.area === 'admin' ? adminPath(place.section) : settingsPath(place.section);
}

/** Whether a place lies on Réglages' overview itself: opened from its search, the page scrolls there rather than changing. */
const onOverview = (place: SettingsPlace<string>): boolean => place.area === 'settings' && place.section !== null && settingsPageOf(place.section) === null;

/** The field at the top of Réglages: the search glyph, the words, a × once something is typed (Escape clears too). */
export function SettingsSearchField({ query, onQuery }: { readonly query: string; readonly onQuery: (query: string) => void }) {
  return (
    <div className={styles.field} role="search">
      <span className={styles.glyph}>
        <Icon name="search" size={22} />
      </span>
      <input
        type="search"
        className={`${styles.input} t-body`}
        value={query}
        placeholder={t('Search settings')}
        aria-label={t('Search settings')}
        autoComplete="off"
        spellCheck={false}
        onChange={event => onQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key !== 'Escape' || !query) return;
          event.preventDefault();
          event.stopPropagation();
          onQuery('');
        }}
      />
      {query ? <IconButton icon="close" label={t('Clear search')} compact size={18} onClick={() => onQuery('')} /> : null}
    </div>
  );
}

/**
 * What Réglages' search finds, in place of the sections: one sheet of rows, best first, or one line
 * saying nothing answers. `onOpen` runs as a row is pressed (Réglages lets go of the words).
 */
export function SettingsMatches({ query, onOpen }: { readonly query: string; readonly onOpen: () => void }) {
  const adminShown = useAdminShown();
  const places = useMemo(() => placesShown(adminShown), [adminShown]);
  const found = useMemo(() => findSettings(places, query), [places, query]);
  if (found.length === 0) {
    const said = t('No setting for “{query}”', { query: query.trim() });
    return <EmptyLine text={said} glyph="search" size="body" role="status" replayKey="none" className={styles.none} />;
  }
  return (
    <Section label={t('Settings found')}>
      {found.map(place => {
        const title = t(place.title);
        const where = settingsWhere(place);
        return (
          <Link
            key={place.id}
            to={settingsPlacePath(place)}
            className={`${settings.row} ${styles.link}`}
            onNavigate={() => {
              onOpen();
              // Already on this page: the hash may not change, so the section is brought into view once it is drawn again.
              if (onOverview(place)) requestAnimationFrame(() => document.getElementById(place.section!)?.scrollIntoView?.({ block: 'start' }));
            }}
          >
            <Icon name={place.glyph} size={24} />
            <span className={styles.text}>
              <span className="t-body">
                <Highlight text={title} query={query} />
              </span>
              {where ? <span className={`${styles.where} t-meta`}>{where}</span> : null}
            </span>
            <Icon name="chevronRight" size={20} />
          </Link>
        );
      })}
    </Section>
  );
}
