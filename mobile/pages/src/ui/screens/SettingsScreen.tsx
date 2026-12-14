/**
 * Pages' settings, in every app's order: Pages' own first (the protected section on or off, its
 * password changed, and on a phone that can, the fingerprint), « Sur tous vos
 * appareils » (the person's own Immich, kept on the server), « Apparence » (one row
 * opening its own page: the theme, the paper's grain, the colours and the ground), the language,
 * « Données » (the import first, the bin, « Effacer des données » last), and the way to the
 * Administration last (the server, Claude, backups and files). What this phone alone keeps; the
 * server's settings are the Administration's.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { APP_NAME } from '@unlease/pages/brand';
import { t } from '@unlease/core/i18n';
import { SETTINGS_SECTIONS } from '@unlease/core/services/settingsSearch';
import { PAGES_PROTECTED_INFO, PAGES_SETTINGS_SECTION } from '@unlease/pages/services/settingsPlaces';
import { plural } from '@unlease/core/services/format';
import { useTrashedPages } from '@app/hooks/usePages';
import { emptyPagesBin } from '@app/store/pages';
import { showSnack } from '@shared/app/store/uiStore';

import { AppText, Dialog, Ground, ListRow, TopBar } from '@shared/ui/components';
import { AdminEntrySection, AppearanceEntrySection, EraseEntryRow, LanguageSection } from '@shared/ui/features/settings/DeviceSections';
import { BackgroundSyncSection } from '@shared/ui/features/settings/BackgroundSyncRows';
import { OwnSettingsSection } from '@shared/ui/features/settings/OwnSettingsSection';
import { Section } from '@shared/ui/features/settings/Section';
import { PAGES_SETTINGS_PLACES } from '@unlease/pages/services/settingsPlaces';
import { settingsScreenOf, type PhoneSettingsPlace } from '@shared/ui/features/settings/SettingsMatches';
import { SettingsScroll } from '@shared/ui/features/settings/SettingsScroll';
import { AppearanceScreen } from '@shared/ui/screens/AppearanceScreen';
import { AccountScreen } from '@shared/ui/screens/AccountScreen';
import { OwnSettingScreen } from '@shared/ui/screens/OwnSettingScreen';
import { useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import type { ScreenProps } from '../navigation/types';
import { SECTIONS } from './AdminScreen';
import { useProtectedSection } from '../features/lock/ProtectedSection';

export function SettingsScreen({ navigation, route }: ScreenProps<'Settings'>) {
  // A place Réglages' search found on another screen: that screen, with its section where it takes one (the import's and the erase's take none).
  const openPlace = (place: PhoneSettingsPlace): void => {
    const screen = settingsScreenOf(place);
    if (screen === 'Import' || screen === 'Erase') navigation.navigate(screen);
    else if (screen !== 'Settings') navigation.navigate(screen, place.section ? { section: place.section } : undefined);
  };
  const styles = useThemedStyles(makeStyles);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const binned = useTrashedPages().length;
  const protectedSection = useProtectedSection();

  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('Settings')} onBack={() => navigation.goBack()} />
      {/* Landed on the section a search asked for. */}
      <SettingsScroll section={route.params?.section} search={{ own: PAGES_SETTINGS_PLACES, onOpen: openPlace }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Pages' own, first, as Carnet's: the protected section, its password and the fingerprint. */}
        <Section title={APP_NAME} info={PAGES_PROTECTED_INFO} anchor={PAGES_SETTINGS_SECTION}>
          {protectedSection.rows}
        </Section>
        {/* The person's own, kept on the server: the same on all their devices, theirs alone. */}
        <OwnSettingsSection app="pages" appSections={SECTIONS} onOpen={section => navigation.navigate('OwnSetting', { section })} />
        <BackgroundSyncSection />

        <AppearanceEntrySection onOpen={() => navigation.navigate('Appearance')} />
        <LanguageSection />

        {/* Imports first, as in every app's Données; erasing last. */}
        <Section title={t('Data')} anchor={SETTINGS_SECTIONS.data}>
          <ListRow icon="download" title={t('Import')} supporting={t('Markdown, Notion')} onPress={() => navigation.navigate('Import')} />
          <ListRow
            icon="trash"
            title={t('Empty the bin')}
            supporting={binned > 0 ? plural(binned, 'page') : undefined}
            onPress={binned > 0 ? () => setConfirmEmpty(true) : undefined}
          />
          <EraseEntryRow app="pages" onOpen={() => navigation.navigate('Erase')} />
        </Section>

        {/* What is set once and rarely, last. */}
        <AdminEntrySection onOpen={() => navigation.navigate('Admin')} onAccount={() => navigation.navigate('Account')} />

        <AppText variant="meta" style={styles.about}>
          {t('{app} · your documents, at home', { app: APP_NAME })}
        </AppText>
      </SettingsScroll>

      <Dialog
        visible={confirmEmpty}
        title={t('Empty the bin?')}
        message={t('Every page in the bin will be deleted for good, on all your devices.')}
        confirmLabel={t('Empty')}
        danger
        onCancel={() => setConfirmEmpty(false)}
        onConfirm={() => {
          setConfirmEmpty(false);
          const pages = emptyPagesBin();
          showSnack(t('{deleted} forever', { deleted: plural(pages, 'page deleted', 'pages deleted') }), undefined, { tone: 'success' });
        }}
      />
      {protectedSection.overlays}
    </View>
  );
}

/** Réglages' « Apparence » page, from its row or a search. */
/** « Compte »: the person signed in, their password and devices (`@shared/ui/screens/AccountScreen`). */
export function AccountSettingsScreen({ navigation }: ScreenProps<'Account'>) {
  return <AccountScreen onBack={() => navigation.goBack()} onServer={() => navigation.navigate('Admin', { section: 'server' })} />;
}

/** One of the person's own settings kept on the server (`@shared/ui/screens/OwnSettingScreen`): from « Sur tous vos appareils », a search, or an old address of the Administration. */
export function OwnSettingsScreen({ navigation, route }: ScreenProps<'OwnSetting'>) {
  return <OwnSettingScreen app="pages" section={route.params?.section ?? null} appSections={SECTIONS} onBack={() => navigation.goBack()} onLost={() => navigation.replace('Settings')} />;
}

export function AppearanceSettingsScreen({ navigation, route }: ScreenProps<'Appearance'>) {
  return <AppearanceScreen section={route.params?.section} onBack={() => navigation.goBack()} />;
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    content: { padding: 12, paddingBottom: 48, gap: 20 },
    about: { textAlign: 'center' },
  });
