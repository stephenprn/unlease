/**
 * The settings an app's search finds (`core/services/settingsSearch`): typing « grain », « budget »
 * or « S3 » offers the place of Réglages or of the Administration that holds it. Above the search's
 * own results, a small group « Réglages », three at most until « Tout voir » (its words at the
 * group's end, as the drawer's groups say it), each row the place's glyph, its name with the words
 * that found it marked, and where it is (« Réglages › Fond »), opening the screen at its section in
 * one press. Nothing while no setting answers. The web's home searches show the same.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { t } from '@unlease/core/i18n';
import { matchRanges } from '@unlease/core/services/search';
import { findSettings, placesFor, settingsPageOf, settingsWhere, SETTINGS_SHOWN, type SettingsPlace } from '@unlease/core/services/settingsSearch';
import type { GlyphName } from '@unlease/design/glyphs';
import { SHAPES } from '@unlease/design/shapes';
import { ownApp } from '@shared/app/store/library';
import { selectAdminShown, useAdminShown, useSettingsStore } from '@shared/app/store/settingsStore';

import { AppText, Icon, ListRow, Tappable } from '../../components';
import { corners } from '../../theme/shape';
import { useTheme } from '../../theme/ThemeProvider';

export type PhoneSettingsPlace = SettingsPlace<GlyphName>;

/** A 40 high heading action reaches 48: the gap above it is empty, the row under it keeps its own touch. */
const HEADING_SLOP = 8;

export interface SettingsMatchesProps {
  readonly query: string;
  /** The app's own places, from its package (Carnet's board layout, Seerr), after every app's. */
  readonly own: readonly PhoneSettingsPlace[];
  /** Opens the place: the screen `settingsScreenOf` names, with its `section`. */
  readonly onOpen: (place: PhoneSettingsPlace) => void;
  /** Where the screen's own list sits off the 16 every row takes (Contacts' faces, 4 further in). */
  readonly style?: StyleProp<ViewStyle>;
}

/**
 * The screen a place opens: the Administration's, « Apparence »'s page (the look's sections,
 * `settingsPageOf`), the import's or the erase's own screen, « Compte », one of the person's own
 * settings kept on the server (`OwnSetting`: their week, their published calendar, their Immich), or
 * Réglages'. Those of a page take the place's `section`; the import's and the erase's take none
 * (« Compte » is handed it and has no use for it).
 */
export function settingsScreenOf(place: PhoneSettingsPlace): 'Admin' | 'Appearance' | 'Settings' | 'Import' | 'Erase' | 'Account' | 'OwnSetting' {
  if (place.area === 'admin') return 'Admin';
  switch (settingsPageOf(place.section)) {
    case 'appearance':
      return 'Appearance';
    case 'import':
      return 'Import';
    case 'erase':
      return 'Erase';
    case 'account':
      return 'Account';
    case 'own':
      return 'OwnSetting';
    default:
      return 'Settings';
  }
}

/** The places this app's search finds: every app's, then its own; the Administration is its admins', and no one else is offered a place of it. */
function placesShown(own: readonly PhoneSettingsPlace[], adminShown: boolean): readonly PhoneSettingsPlace[] {
  const places = placesFor(ownApp(), 'phone', own);
  return adminShown ? places : places.filter(place => place.area !== 'admin');
}

/** How many settings the words name (the search's summary says « Rien d'autre » under them). */
export function settingsFound(query: string, own: readonly PhoneSettingsPlace[]): number {
  return findSettings(placesShown(own, selectAdminShown(useSettingsStore.getState())), query).length;
}

export function SettingsMatches({ query, own, onOpen, style }: SettingsMatchesProps) {
  const theme = useTheme();
  const adminShown = useAdminShown();
  const places = useMemo(() => placesShown(own, adminShown), [own, adminShown]);
  const found = useMemo(() => findSettings(places, query), [places, query]);
  // « Tout voir » opens the group whole for what is typed now; typing on, it is short again.
  const [whole, setWhole] = useState<string | null>(null);
  if (found.length === 0) return null;
  const shown = whole === query ? found : found.slice(0, SETTINGS_SHOWN);
  return (
    <View style={style}>
      <View style={styles.heading}>
        <AppText variant="metaStrong" accessibilityRole="header">
          {t('Settings')}
        </AppText>
        {found.length > shown.length ? (
          <Tappable accessibilityRole="button" accessibilityLabel={t('Every setting found')} onPress={() => setWhole(query)} hitSlop={HEADING_SLOP} style={styles.headingAction}>
            <AppText variant="metaStrong" color={theme.color.link}>
              {t('See all')}
            </AppText>
          </Tappable>
        ) : null}
      </View>
      {shown.map(place => {
        const title = t(place.title);
        return (
          <ListRow
            key={place.id}
            icon={place.glyph}
            title={title}
            highlight={matchRanges(title, query)}
            supporting={settingsWhere(place) || undefined}
            trailing={<Icon name="chevronRight" size={20} color={theme.color.inkMuted} />}
            onPress={() => onOpen(place)}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // The group's name on the rows' glyphs (16 in), its action's words ending where the rows' chevrons do.
  heading: { height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 16, marginTop: 4 },
  headingAction: { minHeight: 40, minWidth: 48, paddingHorizontal: 16, justifyContent: 'center', alignItems: 'flex-end', ...corners(SHAPES.chip) },
});
