/**
 * Sport's settings on the phone, in every app's order: « Sport » (the unit, the rest between sets and
 * whether a set ticked starts it, how a rest's end is said: the flash, the vibration, the sound, each
 * for its seconds, where the sound plays, which one, « Essayer »), then « Apparence », the language,
 * « Données » (the bin, erasing) and the way to the Administration.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t, tx } from '@unlease/core/i18n';
import { SETTINGS_SECTIONS } from '@unlease/core/services/settingsSearch';
import { APP_NAME } from '@unlease/sport/brand';
import { REST_CHOICES, REST_SOUNDS, SOUND_OUTPUTS, STEP_CHOICES, UNITS, type RestSound, type SoundOutput, type WeightUnit } from '@unlease/sport/models/settings';
import { REST_SETTINGS_INFO, SPORT_SETTINGS_PLACES, SPORT_SETTINGS_SECTION } from '@unlease/sport/services/settingsPlaces';
import { formatClockTime } from '@unlease/sport/services/units';
import { headphonesConnected, tryAlert } from '@app/engine';
import { setSportSettings } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { AppText, Button, Ground, Icon, ListRow, Segmented, Sheet, TopBar } from '@shared/ui/components';
import { AdminEntrySection, AppearanceEntrySection, EraseEntryRow, LanguageSection } from '@shared/ui/features/settings/DeviceSections';
import { BackgroundSyncSection } from '@shared/ui/features/settings/BackgroundSyncRows';
import { SwitchRow } from '@shared/ui/features/appearance/SwitchRow';
import { OwnSettingsSection } from '@shared/ui/features/settings/OwnSettingsSection';
import { Section } from '@shared/ui/features/settings/Section';
import { settingsScreenOf, type PhoneSettingsPlace } from '@shared/ui/features/settings/SettingsMatches';
import { SettingsScroll } from '@shared/ui/features/settings/SettingsScroll';
import { AppearanceScreen } from '@shared/ui/screens/AppearanceScreen';
import { AccountScreen } from '@shared/ui/screens/AccountScreen';
import { OwnSettingScreen } from '@shared/ui/screens/OwnSettingScreen';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import { flashNow } from '../features/RestFlash';
import type { ScreenProps } from '../navigation/types';
import { SECTIONS } from './AdminScreen';

const UNIT_NAMES: Readonly<Record<WeightUnit, string>> = { kg: tx('Kilograms'), lb: tx('Pounds') };
const OUTPUT_NAMES: Readonly<Record<SoundOutput, string>> = { headphones: tx('Headphones only'), speaker: tx('Speaker only'), both: tx('Both') };
const SOUND_NAMES: Readonly<Record<RestSound, string>> = { chime: tx('Chime'), beep: tx('Beep'), bell: tx('Bell') };

interface Choice {
  readonly title: string;
  readonly options: readonly { readonly key: string; readonly label: string }[];
  readonly value: string;
  readonly pick: (key: string) => void;
}

const stepWords = (seconds: number, off: string): string => (seconds === 0 ? t(off) : t('{seconds} s', { seconds }));

export function SettingsScreen({ navigation, route }: ScreenProps<'Settings'>) {
  const openPlace = (place: PhoneSettingsPlace): void => {
    const screen = settingsScreenOf(place);
    if (screen === 'Erase') navigation.navigate('Erase');
    else if (screen !== 'Import' && screen !== 'Settings') navigation.navigate(screen, place.section ? { section: place.section } : undefined);
  };
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const s = useLibraryStore(state => state.settings);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [headphones, setHeadphones] = useState<boolean | null>(null);
  useEffect(() => {
    void headphonesConnected().then(setHeadphones);
  }, []);
  const steps = (key: 'flashFor' | 'vibrateFor' | 'soundFor', title: string, off: string): Choice => ({
    title,
    options: STEP_CHOICES.map(seconds => ({ key: String(seconds), label: stepWords(seconds, off) })),
    value: String(s[key]),
    pick: value => setSportSettings({ [key]: Number(value) }),
  });
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('Settings')} onBack={() => navigation.goBack()} />
      <SettingsScroll section={route.params?.section} search={{ own: SPORT_SETTINGS_PLACES, onOpen: openPlace }} contentContainerStyle={styles.content}>
        <Section title={t('Sport [settings]')} info={REST_SETTINGS_INFO} anchor={SPORT_SETTINGS_SECTION}>
          <View style={styles.block}>
            <Segmented<WeightUnit> label={t('Weight unit')} value={s.unit} options={UNITS.map(unit => ({ value: unit, label: t(UNIT_NAMES[unit]) }))} onChange={unit => setSportSettings({ unit })} />
          </View>
          <ListRow
            icon="timer"
            title={t('Rest between sets')}
            supporting={formatClockTime(s.rest)}
            onPress={() => setChoice({ title: t('Rest between sets'), options: REST_CHOICES.map(seconds => ({ key: String(seconds), label: formatClockTime(seconds) })), value: String(s.rest), pick: value => setSportSettings({ rest: Number(value) }) })}
          />
          <SwitchRow icon="go" title={t('Start the rest after each set')} value={s.autoRest} onChange={autoRest => setSportSettings({ autoRest })} />
          <AppText variant="metaStrong" style={styles.subhead}>
            {t('End of the rest')}
          </AppText>
          <ListRow icon="sun" title={t('Flash')} supporting={stepWords(s.flashFor, tx('No flash'))} onPress={() => setChoice(steps('flashFor', t('Flash'), tx('No flash')))} />
          <ListRow icon="phone" title={t('Then vibrate')} supporting={stepWords(s.vibrateFor, tx('No vibration'))} onPress={() => setChoice(steps('vibrateFor', t('Then vibrate'), tx('No vibration')))} />
          <ListRow icon="bell" title={t('Then a sound')} supporting={stepWords(s.soundFor, tx('No sound'))} onPress={() => setChoice(steps('soundFor', t('Then a sound'), tx('No sound')))} />
          {s.soundFor > 0 ? (
            <>
              <ListRow
                icon="music"
                title={t('Sound plays on')}
                supporting={s.output === 'headphones' && headphones === false ? t('{choice} · none connected now', { choice: t(OUTPUT_NAMES[s.output]) }) : t(OUTPUT_NAMES[s.output])}
                onPress={() => setChoice({ title: t('Sound plays on'), options: SOUND_OUTPUTS.map(output => ({ key: output, label: t(OUTPUT_NAMES[output]) })), value: s.output, pick: value => setSportSettings({ output: value as SoundOutput }) })}
              />
              <ListRow
                icon="music"
                title={t('Sound')}
                supporting={t(SOUND_NAMES[s.sound])}
                onPress={() => setChoice({ title: t('Sound'), options: REST_SOUNDS.map(sound => ({ key: sound, label: t(SOUND_NAMES[sound]) })), value: s.sound, pick: value => setSportSettings({ sound: value as RestSound }) })}
              />
            </>
          ) : null}
          <View style={styles.block}>
            <Button kind="tonal" icon="play" label={t('Try it')} onPress={() => {
                tryAlert(s);
                flashNow();
              }} disabled={s.flashFor + s.vibrateFor + s.soundFor === 0} />
          </View>
        </Section>
        {/* The person's own, kept on the server: the same on all their devices, theirs alone (their Strava account). */}
        <OwnSettingsSection app="sport" appSections={SECTIONS} onOpen={section => navigation.navigate('OwnSetting', { section })} />
        <BackgroundSyncSection />

        <AppearanceEntrySection onOpen={() => navigation.navigate('Appearance')} />
        <LanguageSection />

        <Section title={t('Data')} anchor={SETTINGS_SECTIONS.data}>
          <ListRow icon="trash" title={t('Bin')} onPress={() => navigation.navigate('Bin')} />
          <EraseEntryRow app="sport" onOpen={() => navigation.navigate('Erase')} />
        </Section>

        <AdminEntrySection onOpen={() => navigation.navigate('Admin')} onAccount={() => navigation.navigate('Account')} />

        <AppText variant="meta" style={styles.about}>
          {t('{app} · your sessions, timed and kept on your server', { app: APP_NAME })}
        </AppText>
      </SettingsScroll>
      <Sheet visible={choice !== null} onDismiss={() => setChoice(null)} title={choice?.title}>
        <View style={styles.sheetRows}>
          {choice?.options.map(option => (
            <ListRow
              key={option.key}
              title={option.label}
              accessibilityRole="radio"
              accessibilityState={{ checked: option.key === choice.value }}
              trailing={option.key === choice.value ? <Icon name="check" size={20} color={theme.color.ink} /> : undefined}
              onPress={() => {
                choice.pick(option.key);
                setChoice(null);
              }}
            />
          ))}
        </View>
      </Sheet>
    </View>
  );
}

/** « Compte »: the person signed in, their password and devices (`@shared/ui/screens/AccountScreen`). */
export function AccountSettingsScreen({ navigation }: ScreenProps<'Account'>) {
  return <AccountScreen onBack={() => navigation.goBack()} onServer={() => navigation.navigate('Admin', { section: 'server' })} />;
}

/** One of the person's own settings kept on the server (`@shared/ui/screens/OwnSettingScreen`): from « Sur tous vos appareils », a search, or Strava's page sending the browser back. */
export function OwnSettingsScreen({ navigation, route }: ScreenProps<'OwnSetting'>) {
  return <OwnSettingScreen app="sport" section={route.params?.section ?? null} appSections={SECTIONS} onBack={() => navigation.goBack()} onLost={() => navigation.replace('Settings')} />;
}

/** Réglages' « Apparence » page, from its row or a search. */
export function AppearanceSettingsScreen({ navigation, route }: ScreenProps<'Appearance'>) {
  return <AppearanceScreen section={route.params?.section} onBack={() => navigation.goBack()} />;
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    content: { padding: 12, paddingBottom: 48, gap: 20 },
    block: { paddingHorizontal: 16, paddingVertical: 8, gap: 8 },
    subhead: { paddingHorizontal: 16, paddingTop: 12, color: theme.color.inkMuted },
    about: { textAlign: 'center' },
    sheetRows: { paddingHorizontal: 6, paddingBottom: 16 },
  });
