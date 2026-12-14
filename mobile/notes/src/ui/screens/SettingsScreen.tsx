/**
 * Carnet's Réglages, in every app's order: Carnet's own first (the board's layout, the row under the search bar, the protected section, then what keeps the
 * reminders from ringing on time, only while something does), « Apparence » (one row opening its own
 * page: the theme, the paper's grain, the colours and the ground), the language, the data (the Keep
 * import first, « Effacer des données » last), and the way to the Administration last (the server,
 * Claude's reading of links, backups and files).
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { APP_NAME } from '@unlease/notes/brand';
import { t, tx } from '@unlease/core/i18n';
import { SETTINGS_SECTIONS } from '@unlease/core/services/settingsSearch';
import { NOTES_SETTINGS_PLACES, NOTES_SETTINGS_SECTION } from '@unlease/notes/services/settingsPlaces';
import { KEEP_WIZARD_WORDS } from '@unlease/notes/services/keepImport';
import { plural } from '@unlease/core/services/format';
import { cleanSavedLinks, emptyTrash, trackedLinkIds } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { selectLayout, setLayout, useLayoutStore } from '@app/store/layoutStore';
import { BoardRowField, BoardRowSheet } from '../features/board/BoardRowChoice';
import { showSnack } from '@shared/app/store/uiStore';
import { makerBatterySettings } from '@platform/notifications';

import { AppText, Dialog, Ground, ListRow, Segmented, TopBar } from '../components';
import { AdminEntrySection, AppearanceEntrySection, EraseEntryRow, LanguageSection } from '@shared/ui/features/settings/DeviceSections';
import { BackgroundSyncSection } from '@shared/ui/features/settings/BackgroundSyncRows';
import { ReminderHealthSection } from '@shared/ui/features/settings/ReminderHealthSection';
import { Section } from '@shared/ui/features/settings/Section';
import { settingsScreenOf, type PhoneSettingsPlace } from '@shared/ui/features/settings/SettingsMatches';
import { SettingsScroll } from '@shared/ui/features/settings/SettingsScroll';
import { AppearanceScreen } from '@shared/ui/screens/AppearanceScreen';
import { AccountScreen } from '@shared/ui/screens/AccountScreen';
import { OwnSettingScreen } from '@shared/ui/screens/OwnSettingScreen';
import { useProtectedSection } from '../features/lock/ProtectedSection';
import type { ScreenProps } from '../navigation/types';
import { useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

/** What the protected section is, in Carnet's info card: its switch says only its name. */
const PROTECTED_INFO = tx('The protected section keeps notes behind a password, out of the board, search and widgets.');

export function SettingsScreen({ navigation, route }: ScreenProps<'Settings'>) {
  // A place Réglages' search found on another screen: that screen, with its section where it takes one (the import's and the erase's take none).
  const openPlace = (place: PhoneSettingsPlace): void => {
    const screen = settingsScreenOf(place);
    if (screen === 'Import' || screen === 'Erase') navigation.navigate(screen);
    else if (screen !== 'Settings') navigation.navigate(screen, place.section ? { section: place.section } : undefined);
  };
  const styles = useThemedStyles(makeStyles);
  const layout = useLayoutStore(selectLayout);
  const [rowOpen, setRowOpen] = useState(false);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const tracked = useLibraryStore(s => trackedLinkIds(s.links).length);
  // What « Vider la corbeille » would erase (`emptyTrash`).
  const binned = useLibraryStore(s => s.noteOrder.filter(id => s.notes[id]?.deletedAt === null && s.notes[id]!.trashedAt !== null).length);

  // Its rows in Carnet's section, the sheets they open at the screen's root (the section clips).
  const protectedSection = useProtectedSection();

  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('Settings')} onBack={() => navigation.goBack()} />
      {/* Landed on the section a search asked for. */}
      <SettingsScroll section={route.params?.section} search={{ own: NOTES_SETTINGS_PLACES, onOpen: openPlace }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Carnet's own first, under its name, as Agenda's and Contacts' are under theirs. */}
        <Section title={APP_NAME} info={PROTECTED_INFO} anchor={NOTES_SETTINGS_SECTION}>
          <View style={styles.fields}>
            {/* Its name over it as a field's is (6 above, 4 in). */}
            <View style={styles.field}>
              <AppText variant="metaStrong" style={styles.fieldLabel}>
                {t('Board')}
              </AppText>
              <Segmented
                label={t('Board layout')}
                value={layout}
                onChange={setLayout}
                options={[
                  { value: 'wall', label: t('Wall'), icon: 'grid' },
                  { value: 'list', label: t('List'), icon: 'rows' },
                ]}
              />
            </View>
            {/* One row under the search strip, never two: its name and what it holds; its choices in a sheet. */}
            <BoardRowField onOpen={() => setRowOpen(true)} />
          </View>
          {/* The protected section: on every device, its password and, here, the fingerprint. */}
          {protectedSection.rows}
        </Section>
        {/* Only while something keeps the reminders from ringing on the minute: else nothing to say. */}
        <BackgroundSyncSection />

        <ReminderHealthSection makerSettings={makerBatterySettings} />

        <AppearanceEntrySection onOpen={() => navigation.navigate('Appearance')} />
        <LanguageSection />

        {/* Imports first, as in every app's Données (Contacts', Agenda's): the Keep import is one row, opening its wizard; erasing last. */}
        <Section title={t('Data')} anchor={SETTINGS_SECTIONS.data}>
          <ListRow icon="download" title={t('Import')} supporting={KEEP_WIZARD_WORDS.importerMeta} onPress={() => navigation.navigate('Import')} />
          <ListRow
            icon="broom"
            title={t('Clean saved links')}
            supporting={tracked > 0 ? t('{links} with tracking parameters', { links: plural(tracked, 'link') }) : undefined}
            onPress={
              tracked > 0
                ? () => {
                    const { count, undo } = cleanSavedLinks();
                    showSnack(plural(count, 'link cleaned', 'links cleaned'), { label: t('Undo'), run: undo }, { tone: 'success' });
                  }
                : undefined
            }
          />
          {/* As in every app's Données: what the bin holds, nothing said nor to press while it is empty. */}
          <ListRow
            icon="trash"
            title={t('Empty the bin')}
            supporting={binned > 0 ? plural(binned, 'note') : undefined}
            onPress={binned > 0 ? () => setConfirmTrash(true) : undefined}
          />
          <EraseEntryRow app="notes" onOpen={() => navigation.navigate('Erase')} />
        </Section>

        {/* What is set once and rarely, last. */}
        <AdminEntrySection onOpen={() => navigation.navigate('Admin')} onAccount={() => navigation.navigate('Account')} />

        <AppText variant="meta" style={styles.about}>{t('{app} · notes, lists and links, at home', { app: APP_NAME })}</AppText>
      </SettingsScroll>

      <Dialog
        visible={confirmTrash}
        title={t('Empty the bin?')}
        message={t('Every note in the bin will be deleted for good, on all your devices.')}
        confirmLabel={t('Empty')}
        danger
        onCancel={() => setConfirmTrash(false)}
        onConfirm={() => {
          setConfirmTrash(false);
          // Emptied as the Corbeille's own head does.
          const notes = emptyTrash();
          showSnack(t('{deleted} forever', { deleted: plural(notes, 'note deleted', 'notes deleted') }), undefined, { tone: 'success' });
        }}
      />
      {protectedSection.overlays}
      <BoardRowSheet visible={rowOpen} onClose={() => setRowOpen(false)} />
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
  return <OwnSettingScreen app="notes" section={route.params?.section ?? null} onBack={() => navigation.goBack()} onLost={() => navigation.replace('Settings')} />;
}

export function AppearanceSettingsScreen({ navigation, route }: ScreenProps<'Appearance'>) {
  return <AppearanceScreen section={route.params?.section} onBack={() => navigation.goBack()} />;
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    content: { padding: 12, paddingBottom: 48, gap: 20 },
    // As the shared sections' fields (Langue, Apparence's theme).
    fields: { gap: 14, paddingHorizontal: 16, paddingVertical: 12 },
    field: { gap: 6 },
    fieldLabel: { marginLeft: 4 },
    about: { textAlign: 'center' },
  });
