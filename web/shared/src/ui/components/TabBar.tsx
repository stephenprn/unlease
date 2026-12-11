/**
 * An app's places at a phone-sized window's foot, as the phone's `TabBar` (Material's navigation
 * bar: Clock's four). Pinned over the ground, it paints the ground under it and keeps its top line
 * drawn, as a phone's footer does. The chosen place lies on the primary's wash at the row radius,
 * glyph and name together, the wash sliding to the place chosen (250, standard); on it the glyph
 * turns solid and the name takes label strong, in the wash's ink; the others stay in the second
 * ink. A place may wear a small dot (something under way there). A place is a link: it replaces the
 * page shown (Back leaves the places, as the phone's), and a middle click opens it in a tab. From
 * 720px the navigation's rows hold the places instead: it is not drawn.
 */
import type { CSSProperties } from 'react';

import { t } from '@unlease/core/i18n';
import type { GlyphName } from '@unlease/design/glyphs';

import { browserPath, isPlainClick, navigate } from '../router';
import { Icon } from './Icon';
import styles from './tabBar.module.css';

export interface TabPlace {
  readonly key: string;
  readonly to: string;
  readonly icon: GlyphName;
  readonly name: string;
  /** A dot on the glyph's shoulder, in this colour (a custom property's `var(--…)`); null for none. */
  readonly dot?: string | null;
  /** What the dot says (« Sonne », « En cours »). */
  readonly state?: string;
}

export function TabBar({ places, chosen }: { readonly places: readonly TabPlace[]; readonly chosen: string }) {
  const index = Math.max(0, places.findIndex(place => place.key === chosen));
  return (
    <nav className={styles.bar} aria-label={t('Navigation')} style={{ '--count': places.length, '--at': index } as CSSProperties}>
      <span className={styles.wash} aria-hidden="true" />
      {places.map(place => {
        const lit = place.key === chosen;
        return (
          <a
            key={place.key}
            href={browserPath(place.to)}
            className={styles.place}
            aria-current={lit ? 'page' : undefined}
            aria-label={[place.name, place.dot ? place.state : ''].filter(Boolean).join(', ')}
            onClick={event => {
              if (!isPlainClick(event)) return;
              event.preventDefault();
              navigate(place.to, { replace: true });
            }}
          >
            <span className={styles.mark}>
              <Icon name={place.icon} size={24} />
              {place.dot ? <span className={styles.dot} style={{ background: place.dot }} /> : null}
            </span>
            <span className={`${styles.name} t-label`}>{place.name}</span>
          </a>
        );
      })}
    </nav>
  );
}
