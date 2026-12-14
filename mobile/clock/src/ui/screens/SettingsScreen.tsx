/**
 * Clock's settings, in every app's order: Clock's own first (what keeps the alarms from ringing as
 * they should, only while something does; « Alarmes »: whether this phone rings them, the snooze,
 * how long one rings, how its volume rises, the volume buttons, a new alarm's sound, the notice before
 * one, the clock's format, the week's first day, and a test ring; « Au réveil »: what a new alarm
 * shows as it rings and where the weather is read; « La veille au soir »: the evening check, its hour
 * and the time one needs to get ready); then « Apparence », the language, « Effacer des données » and
 * the way to the Administration last. What this phone alone keeps (`clockUi`); the server's settings
 * are the Administration's. The sections and rows are those a search finds (`CLOCK_SETTINGS_PLACES`).
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t, tx } from '@unlease/core/i18n';
import { SETTINGS_SECTIONS } from '@unlease/core/services/settingsSearch';
import { spanWords } from '@unlease/calendar/services/today';
import { APP_NAME } from '@unlease/clock/brand';
import { MARGIN_CHOICES, RAMP_CHOICES, SILENCE_CHOICES, SNOOZE_CHOICES, UPCOMING_CHOICES, VOLUME_KEYS, type VolumeKeys } from '@unlease/clock/models/prefs';
import { CLOCK_SETTINGS_PLACES, CLOCK_SETTINGS_SECTION, EVENING_SETTINGS_SECTION, RINGING_SETTINGS_SECTION } from '@unlease/clock/services/settingsPlaces';
import { soundName } from '@unlease/clock/services/sounds';
import { minutesWords, rampWords, upcomingWords, VOLUME_KEYS_WORDS } from '@unlease/clock/services/words';
import { selectPrefs, setPrefs, useClockUiStore } from '@app/store/clockUi';
import { showSnack } from '@shared/app/store/uiStore';
import { ringIn } from '@platform/alarmEngine';

import { AppText, Ground, ListRow, PickerField, PlaceSearchHost, Segmented, TopBar } from '@shared/ui/components';
import { SwitchRow } from '@shared/ui/features/appearance/SwitchRow';
import { AdminEntrySection, AppearanceEntrySection, EraseEntryRow, LanguageSection } from '@shared/ui/features/settings/DeviceSections';
import { BackgroundSyncSection } from '@shared/ui/features/settings/BackgroundSyncRows';
import { Section } from '@shared/ui/features/settings/Section';
import { settingsScreenOf, type PhoneSettingsPlace } from '@shared/ui/features/settings/SettingsMatches';
import { SettingsScroll } from '@shared/ui/features/settings/SettingsScroll';
import { AppearanceScreen } from '@shared/ui/screens/AppearanceScreen';
import { AccountScreen } from '@shared/ui/screens/AccountScreen';
import { OwnSettingScreen } from '@shared/ui/screens/OwnSettingScreen';
import { useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import { SoundSheet } from '../features/editor/SoundSheet';
import { AlarmHealthSection } from '../features/settings/AlarmHealthSection';
import { ChoiceSheet } from '../features/settings/ChoiceSheet';
import { EveningHour } from '../features/settings/EveningHour';
import { WeatherWhereFields } from '../features/settings/WeatherWhere';
import type { ScreenProps } from '../navigation/types';

/** The settings chosen in a sheet of their own. */
type Choosing = 'snooze' | 'silence' | 'ramp' | 'volumeKeys' | 'upcoming' | 'margin' | 'sound' | null;

/** What the alarms' settings do, in their section's info card: their rows show only their values. */
const ALARMS_INFO = tx('Turn “Ring on this phone” off on a tablet or a second phone: your alarms ring on your other phones. Left ringing, an alarm stops and says it was missed. The notice before an alarm is a quiet notification, to skip it.');
/** What « As it rings » sets, in its info card. */
const RINGING_INFO = tx('What a new alarm shows as it rings: the weather, and the day’s first events from your calendar. Each alarm can change it.');
/** What the evening check does, in its info card. */
const EVENING_INFO = tx('A word the evening before when tomorrow’s first event comes too soon after your alarm, with a way to ring earlier.');

export function SettingsScreen({ navigation, route }: ScreenProps<'Settings'>) {
  // A place Réglages' search found on another screen: that screen, at its section (no import here).
  const openPlace = (place: PhoneSettingsPlace): void => {
    const screen = settingsScreenOf(place);
    if (screen === 'Erase') navigation.navigate('Erase');
    else if (screen !== 'Import' && screen !== 'Settings') navigation.navigate(screen, place.section ? { section: place.section } : undefined);
  };
  const styles = useThemedStyles(makeStyles);
  const prefs = useClockUiStore(selectPrefs);
  const [choosing, setChoosing] = useState<Choosing>(null);
  const close = (): void => setChoosing(null);

  const tryOne = (): void => {
    ringIn(10, t('Test alarm'), prefs.defaultSound);
    showSnack(t('An alarm rings in 10 seconds, as yours ring on this phone.'));
  };

  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('Settings')} onBack={() => navigation.goBack()} />
      {/* Landed on the section a search asked for. */}
      <SettingsScroll section={route.params?.section} search={{ own: CLOCK_SETTINGS_PLACES, onOpen: openPlace }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* What keeps the alarms from ringing first: on an alarm clock nothing matters more, and it shows only while something does. */}
        <AlarmHealthSection wanted={prefs.ringsHere} />

        <Section title={t('Alarms')} info={ALARMS_INFO} anchor={CLOCK_SETTINGS_SECTION}>
          <SwitchRow icon="alarm" title={t('Ring on this phone')} value={prefs.ringsHere} onChange={ringsHere => setPrefs({ ringsHere })} />
          <View style={styles.fields}>
            <PickerField label={t('Snooze length')} value={minutesWords(prefs.snoozeMinutes)} onPress={() => setChoosing('snooze')} />
            <PickerField label={t('Stop ringing after')} value={minutesWords(prefs.silenceAfter)} onPress={() => setChoosing('silence')} />
            <PickerField label={t('Volume rises over')} value={rampWords(prefs.rampSeconds)} onPress={() => setChoosing('ramp')} />
            <PickerField label={t('Volume buttons')} value={VOLUME_KEYS_WORDS[prefs.volumeKeys]} onPress={() => setChoosing('volumeKeys')} />
            <PickerField label={t('A new alarm’s sound')} value={soundName(prefs.defaultSound)} onPress={() => setChoosing('sound')} />
            <PickerField label={t('Notice before an alarm')} value={upcomingWords(prefs.upcomingMinutes)} onPress={() => setChoosing('upcoming')} />
          </View>
          <SwitchRow icon="clock" title={t('12-hour clock')} value={prefs.twelveHours} onChange={twelveHours => setPrefs({ twelveHours })} />
          <View style={styles.fields}>
            <View style={styles.field}>
              <AppText variant="metaStrong" style={styles.fieldWords}>
                {t('The week starts on')}
              </AppText>
              <Segmented
                label={t('The week starts on')}
                value={String(prefs.weekStart)}
                onChange={value => setPrefs({ weekStart: Number(value) })}
                options={[
                  { value: '1', label: t('Monday') },
                  { value: '0', label: t('Sunday') },
                  { value: '6', label: t('Saturday') },
                ]}
              />
            </View>
          </View>
          <ListRow icon="bell" title={t('Try an alarm')} supporting={t('In 10 seconds')} onPress={tryOne} />
        </Section>

        <Section title={t('As it rings')} info={RINGING_INFO} anchor={RINGING_SETTINGS_SECTION}>
          <SwitchRow icon="sun" title={t('Weather')} value={prefs.weatherDefault} onChange={weatherDefault => setPrefs({ weatherDefault })} />
          <WeatherWhereFields />
          <SwitchRow icon="today" title={t('The day’s events')} value={prefs.agendaDefault} onChange={agendaDefault => setPrefs({ agendaDefault })} />
        </Section>

        <Section title={t('The evening before')} info={EVENING_INFO} anchor={EVENING_SETTINGS_SECTION}>
          <SwitchRow
            icon="moon"
            title={t('Evening check')}
            value={prefs.eveningCheck}
            onChange={eveningCheck => setPrefs({ eveningCheck })}
          />
          {prefs.eveningCheck ? (
            <View style={styles.fields}>
              <EveningHour at={prefs.eveningAt} twelveHours={prefs.twelveHours} onChange={eveningAt => setPrefs({ eveningAt })} />
              <PickerField label={t('Time to get ready')} value={spanWords(prefs.marginMinutes)} onPress={() => setChoosing('margin')} help={t('Between your alarm and the first event.')} />
            </View>
          ) : null}
        </Section>

        <BackgroundSyncSection />

        <AppearanceEntrySection onOpen={() => navigation.navigate('Appearance')} />
        <LanguageSection />

        <Section title={t('Data')} anchor={SETTINGS_SECTIONS.data}>
          <EraseEntryRow app="clock" onOpen={() => navigation.navigate('Erase')} />
        </Section>

        {/* What is set once and rarely, last. */}
        <AdminEntrySection onOpen={() => navigation.navigate('Admin')} onAccount={() => navigation.navigate('Account')} />

        <AppText variant="meta" style={styles.about}>
          {t('{app} · your alarms, at home', { app: APP_NAME })}
        </AppText>
      </SettingsScroll>

      <ChoiceSheet visible={choosing === 'snooze'} title={t('Snooze length')} choices={SNOOZE_CHOICES} value={prefs.snoozeMinutes} words={minutesWords} onChoose={snoozeMinutes => setPrefs({ snoozeMinutes })} onDismiss={close} />
      <ChoiceSheet visible={choosing === 'silence'} title={t('Stop ringing after')} choices={SILENCE_CHOICES} value={prefs.silenceAfter} words={minutesWords} onChoose={silenceAfter => setPrefs({ silenceAfter })} onDismiss={close} />
      <ChoiceSheet visible={choosing === 'ramp'} title={t('Volume rises over')} choices={RAMP_CHOICES} value={prefs.rampSeconds} words={rampWords} onChoose={rampSeconds => setPrefs({ rampSeconds })} onDismiss={close} />
      <ChoiceSheet<VolumeKeys> visible={choosing === 'volumeKeys'} title={t('Volume buttons')} choices={VOLUME_KEYS} value={prefs.volumeKeys} words={keys => VOLUME_KEYS_WORDS[keys]} onChoose={volumeKeys => setPrefs({ volumeKeys })} onDismiss={close} />
      <ChoiceSheet visible={choosing === 'upcoming'} title={t('Notice before an alarm')} choices={UPCOMING_CHOICES} value={prefs.upcomingMinutes} words={upcomingWords} onChoose={upcomingMinutes => setPrefs({ upcomingMinutes })} onDismiss={close} />
      <ChoiceSheet visible={choosing === 'margin'} title={t('Time to get ready')} choices={MARGIN_CHOICES} value={prefs.marginMinutes} words={spanWords} onChoose={marginMinutes => setPrefs({ marginMinutes })} onDismiss={close} />
      <SoundSheet visible={choosing === 'sound'} title={t('A new alarm’s sound')} sound={prefs.defaultSound} onSound={defaultSound => setPrefs({ defaultSound })} onDismiss={close} />
      <PlaceSearchHost />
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
  return <OwnSettingScreen app="clock" section={route.params?.section ?? null} onBack={() => navigation.goBack()} onLost={() => navigation.replace('Settings')} />;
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
