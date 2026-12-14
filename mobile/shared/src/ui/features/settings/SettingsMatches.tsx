/**
 * Réglages' own search (`core/services/settingsSearch`): typing « grain », « budget » or « S3 » in the
 * field at the top of Réglages offers the place of Réglages or of the Administration that holds it.
 * While words are typed, the places found stand in for the sections (`SettingsScroll`), on one sheet:
 * each row the place's glyph, its name with the words that found it marked, and where it is
 * (« Réglages › Fond »), opening the screen at its section in one press. An app's own search looks
 * through its things only. The web's Réglages search the same.
 */
import React, { memo, useMemo } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { matchRanges } from '@unlease/core/services/search';
import { findSettings, placesFor, settingsPageOf, settingsWhere, type SettingsPlace } from '@unlease/core/services/settingsSearch';
import type { GlyphName } from '@unlease/design/glyphs';
import { SHAPES } from '@unlease/design/shapes';
import { ownApp } from '@shared/app/store/library';
import { useAdminShown } from '@shared/app/store/settingsStore';

import { EmptyLine, Icon, IconButton, ListRow, Organic } from '../../components';
import { corners } from '../../theme/shape';
import { useTheme, useThemedStyles } from '../../theme/ThemeProvider';
import type { Theme } from '../../theme/theme';
import { variantStyle } from '../../theme/typography';
import { Section } from './Section';

export type PhoneSettingsPlace = SettingsPlace<GlyphName>;

/** What Réglages' search needs from its app: the app's own places (Carnet's board layout, Seerr), and how to open one on another screen. */
export interface SettingsSearchProps {
  /** The app's own places, from its package, after every app's. */
  readonly own: readonly PhoneSettingsPlace[];
  /** Opens a place on another screen than Réglages' own: the screen `settingsScreenOf` names, with its `section`. */
  readonly onOpen: (place: PhoneSettingsPlace) => void;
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

/** The places this app's Réglages finds: every app's, then its own; the Administration is its admins', and no one else is offered a place of it. */
function placesShown(own: readonly PhoneSettingsPlace[], adminShown: boolean): readonly PhoneSettingsPlace[] {
  const places = placesFor(ownApp(), 'phone', own);
  return adminShown ? places : places.filter(place => place.area !== 'admin');
}

/** The field at the top of Réglages: the search glyph, the words, a × once something is typed. Frosted: no grain behind what is typed. */
function SettingsSearchFieldComponent({ query, onQuery }: { readonly query: string; readonly onQuery: (query: string) => void }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  return (
    <Organic frost style={styles.field}>
      <View style={styles.glyph}>
        <Icon name="search" size={22} color={theme.color.inkMuted} />
      </View>
      <TextInput
        value={query}
        onChangeText={onQuery}
        placeholder={t('Search settings')}
        placeholderTextColor={theme.color.inkFaint}
        selectionColor={theme.color.highlight}
        selectionHandleColor={theme.color.focus}
        cursorColor={theme.color.focus}
        returnKeyType="search"
        accessibilityLabel={t('Search settings')}
        style={[variantStyle(theme, 'body'), styles.input]}
      />
      {query ? <IconButton icon="close" label={t('Clear search')} onPress={() => onQuery('')} /> : null}
    </Organic>
  );
}

export const SettingsSearchField = memo(SettingsSearchFieldComponent);

/** What Réglages' search finds, in place of the sections: one sheet of rows, best first, or one line saying nothing answers. */
export function SettingsMatches({ query, own, onOpen }: { readonly query: string; readonly own: readonly PhoneSettingsPlace[]; readonly onOpen: (place: PhoneSettingsPlace) => void }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const adminShown = useAdminShown();
  const places = useMemo(() => placesShown(own, adminShown), [own, adminShown]);
  const found = useMemo(() => findSettings(places, query), [places, query]);
  if (found.length === 0) return <EmptyLine text={t('No setting for “{query}”', { query: query.trim() })} glyph="search" size="body" replayKey="none" style={styles.none} />;
  return (
    <Section>
      {found.map(place => {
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
    </Section>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    // As the search strips (field veil, the bar's cut, an outline edge), a little lower: Réglages' head is its top bar.
    field: {
      height: 52,
      ...corners(SHAPES.search),
      backgroundColor: theme.color.fieldVeil,
      borderWidth: 1,
      borderColor: theme.color.outline,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 4,
    },
    glyph: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    input: { flex: 1, color: theme.color.ink, paddingVertical: 0, height: 50 },
    // Where the sheet's rows would begin.
    none: { paddingHorizontal: 16, paddingTop: 4 },
  });
