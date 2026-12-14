/**
 * Contacts' settings, in every app's order: the address book's own first (the list's order, Google's
 * « Trier par », the country of the numbers written without their `+`, « Indicatif par défaut », the
 * maps app addresses open in, « Ouvrir les adresses dans », then the birthdays' notices and what keeps
 * them from ringing on time, only while something does), the copy into the phone's own address book
 * (« On this phone »), the person's own Immich kept on the server (« Sur tous vos appareils »); then « Apparence » (one row opening its own
 * page: the theme, the paper's grain, the colours and the ground), the language, the import (its
 * wizard), « Nettoyer les contacts » (its own place: the duplicates, the numbers, the names…), the
 * export as a `.vcf`, the bin and « Effacer des données », and the way to the
 * Administration last. What this phone alone
 * keeps; the server's settings are the Administration's.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { APP_NAME } from '@unlease/contacts/brand';
import { t, tx } from '@unlease/core/i18n';
import { SETTINGS_SECTIONS } from '@unlease/core/services/settingsSearch';
import { BIRTHDAYS_SETTINGS_SECTION, CONTACTS_SETTINGS_PLACES, CONTACTS_SETTINGS_SECTION } from '@unlease/contacts/services/settingsPlaces';
import { plural } from '@unlease/core/services/format';
import { sortContacts } from '@unlease/contacts/services/names';
import { CLEANUP_WORDS, cleanupSummaryLine } from '@unlease/contacts/services/cleanup';
import { liveContacts, useCleanupCounts, useDuplicates, useTrashedContacts } from '@app/hooks/useContacts';
import { emptyContactsBin } from '@app/store/actions';
import { selectBirthdays, selectRegion, selectSortOrder, setRegion, setSortOrder, useContactsUiStore } from '@app/store/contactsUi';
import { useLibraryStore } from '@app/store/libraryStore';
import { exportContacts, phoneRegion } from '@app/reach';
import { contactsMirror } from '@app/phoneMirror';
import { showSnack } from '@shared/app/store/uiStore';
import { makerBatterySettings } from '@platform/notifications';

import { AppText, Dialog, Ground, ListRow, PickerField, Segmented, TopBar } from '@shared/ui/components';
import { MapsChoiceField } from '@shared/ui/features/maps/MapsSheets';
import { AdminEntrySection, AppearanceEntrySection, EraseEntryRow, LanguageSection } from '@shared/ui/features/settings/DeviceSections';
import { BackgroundSyncSection } from '@shared/ui/features/settings/BackgroundSyncRows';
import { PhoneMirrorRows } from '@shared/ui/features/settings/PhoneMirrorRows';
import { ReminderHealthSection } from '@shared/ui/features/settings/ReminderHealthSection';
import { OwnSettingsSection } from '@shared/ui/features/settings/OwnSettingsSection';
import { Section } from '@shared/ui/features/settings/Section';
import { settingsScreenOf, type PhoneSettingsPlace } from '@shared/ui/features/settings/SettingsMatches';
import { SettingsScroll } from '@shared/ui/features/settings/SettingsScroll';
import { AppearanceScreen } from '@shared/ui/screens/AppearanceScreen';
import { AccountScreen } from '@shared/ui/screens/AccountScreen';
import { OwnSettingScreen } from '@shared/ui/screens/OwnSettingScreen';
import { useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import { BirthdayNotices } from '../features/contacts/BirthdayNotices';
import { RegionSheet, regionWords } from '../features/contacts/RegionSheet';
import type { ScreenProps } from '../navigation/types';
import { later } from '@app/later';

/** What the sort and the country code do, in the section's info card: their fields show only their values. */
const CONTACTS_INFO = tx('The sort is this phone’s alone; by last name, the list writes it first. A number written without a country code (06 12 34 56 78) takes the default one: the contact’s page shows it and calls with it, and a new number starts with it.');
/** What the copy to the phone does, in the section's info card. */
const MIRROR_INFO = tx('Your contacts show in the phone’s own address book, read-only, under an account of their own: the dialer, Messages and WhatsApp name who calls or writes. Your other accounts are never touched.');

export function SettingsScreen({ navigation, route }: ScreenProps<'Settings'>) {
  // A place Réglages' search found on another screen: that screen, with its section where it takes one (the import's and the erase's take none).
  const openPlace = (place: PhoneSettingsPlace): void => {
    const screen = settingsScreenOf(place);
    if (screen === 'Import' || screen === 'Erase') navigation.navigate(screen);
    else if (screen !== 'Settings') navigation.navigate(screen, place.section ? { section: place.section } : undefined);
  };
  const styles = useThemedStyles(makeStyles);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const binned = useTrashedContacts().length;
  const count = useLibraryStore(s => s.liveContacts.length);
  const order = useContactsUiStore(selectSortOrder);
  const region = useContactsUiStore(selectRegion);
  const birthdays = useContactsUiStore(selectBirthdays);
  const [pickingRegion, setPickingRegion] = useState(false);
  const cleanupCounts = useCleanupCounts();
  const duplicates = useDuplicates().length;
  const toClean = duplicates + Object.values(cleanupCounts).reduce((sum, each) => sum + each, 0);

  const exportAll = async (): Promise<void> => {
    const state = useLibraryStore.getState();
    const outcome = await exportContacts(sortContacts(liveContacts(state), order));
    if (outcome === 'ok') showSnack(t('{contacts} exported', { contacts: plural(count, 'contact') }), undefined, { tone: 'success' });
    else if (outcome === 'error') showSnack(t('The export couldn’t be saved.'), undefined, { tone: 'error' });
  };

  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('Settings')} onBack={() => navigation.goBack()} />
      {/* Landed on the section a search asked for. */}
      <SettingsScroll section={route.params?.section} search={{ own: CONTACTS_SETTINGS_PLACES, onOpen: openPlace }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* The address book's own first. */}
        <Section title={t('Contacts')} info={CONTACTS_INFO} anchor={CONTACTS_SETTINGS_SECTION}>
          <View style={styles.fields}>
            {/* A field as the pickers under it are: its label, its control and its help 6 apart, the words 4 in. */}
            <View style={styles.field}>
              <AppText variant="metaStrong" style={styles.fieldWords}>
                {t('Sort by')}
              </AppText>
              <Segmented
                label={t('Sort by')}
                value={order}
                onChange={setSortOrder}
                options={[
                  { value: 'firstName', label: t('First name') },
                  { value: 'lastName', label: t('Last name') },
                ]}
              />
            </View>
            <PickerField
              label={t('Default country code')}
              value={regionWords(region, phoneRegion())}
              onPress={() => setPickingRegion(true)}
            />
            <MapsChoiceField />
          </View>
        </Section>

        <Section title={t('Birthdays')} anchor={BIRTHDAYS_SETTINGS_SECTION}>
          <BirthdayNotices />
        </Section>
        <Section title={t('On this phone')} info={MIRROR_INFO}>
          <PhoneMirrorRows
            icon="phone"
            mirror={contactsMirror}
            title={t('Copy to the phone’s contacts')}
            supporting={t('Read-only, under its own account')}
          />
        </Section>
        {/* The person's own, kept on the server: the same on all their devices, theirs alone. */}
        <OwnSettingsSection app="contacts" onOpen={section => navigation.navigate('OwnSetting', { section })} />
        <BackgroundSyncSection />

        <ReminderHealthSection wanted={birthdays.enabled} makerSettings={makerBatterySettings} />

        <AppearanceEntrySection onOpen={() => navigation.navigate('Appearance')} />
        <LanguageSection />

        <Section title={t('Data')} anchor={SETTINGS_SECTIONS.data}>
          <ListRow icon="download" title={t('Import')} supporting={t('Google Contacts, this phone')} onPress={() => navigation.navigate('Import')} />
          {count > 0 ? <ListRow icon="broom" title={CLEANUP_WORDS.title} supporting={cleanupSummaryLine(toClean)} onPress={() => navigation.navigate('Cleanup')} /> : null}
          <ListRow icon="upload" title={t('Export')} supporting={count > 0 ? t('{contacts} in a .vcf file', { contacts: plural(count, 'contact') }) : undefined} onPress={count > 0 ? () => later(exportAll()) : undefined} />
          <ListRow
            icon="trash"
            title={t('Empty the bin')}
            supporting={binned > 0 ? plural(binned, 'contact') : undefined}
            onPress={binned > 0 ? () => setConfirmEmpty(true) : undefined}
          />
          <EraseEntryRow app="contacts" onOpen={() => navigation.navigate('Erase')} />
        </Section>

        {/* What is set once and rarely, last. */}
        <AdminEntrySection onOpen={() => navigation.navigate('Admin')} onAccount={() => navigation.navigate('Account')} />

        <AppText variant="meta" style={styles.about}>
          {t('{app} · your contacts, at home', { app: APP_NAME })}
        </AppText>
      </SettingsScroll>

      <Dialog
        visible={confirmEmpty}
        title={t('Empty the bin?')}
        message={t('Every contact in the bin will be deleted forever, on all your devices.')}
        confirmLabel={t('Empty')}
        danger
        onCancel={() => setConfirmEmpty(false)}
        onConfirm={() => {
          setConfirmEmpty(false);
          const gone = emptyContactsBin();
          showSnack(t('{deleted} forever', { deleted: plural(gone, 'contact deleted', 'contacts deleted') }), undefined, { tone: 'success' });
        }}
      />

      <RegionSheet visible={pickingRegion} chosen={region} phone={phoneRegion()} onChoose={setRegion} onDismiss={() => setPickingRegion(false)} />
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
  return <OwnSettingScreen app="contacts" section={route.params?.section ?? null} onBack={() => navigation.goBack()} onLost={() => navigation.replace('Settings')} />;
}

export function AppearanceSettingsScreen({ navigation, route }: ScreenProps<'Appearance'>) {
  return <AppearanceScreen section={route.params?.section} onBack={() => navigation.goBack()} />;
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    content: { padding: 12, paddingBottom: 48, gap: 20 },
    fields: { gap: 14, paddingHorizontal: 16, paddingVertical: 12 },
    field: { gap: 6 },
    fieldWords: { marginHorizontal: 4 },
    about: { textAlign: 'center' },
  });
