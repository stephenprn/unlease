/**
 * Radar's settings, in every app's order: « Actualité » (the hour a subject's news rings by default,
 * for every device; whether it rings on this phone, and what keeps it on time), then « Apparence »,
 * the language, « Données » (the bin, erasing) and the way to the Administration.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Keyframe } from 'react-native-reanimated';

import { t, tx } from '@unlease/core/i18n';
import { SETTINGS_SECTIONS } from '@unlease/core/services/settingsSearch';
import { SHAPES } from '@unlease/design/shapes';
import { APP_NAME } from '@unlease/radar/brand';
import { HALF_HOURS } from '@unlease/radar/services/days';
import { RADAR_SETTINGS_PLACES, RADAR_SETTINGS_SECTION } from '@unlease/radar/services/settingsPlaces';
import { setDefaultHour } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { ringHere } from '@app/notices';
import { usePrefsStore } from '@app/store/prefs';
import { AppText, Ground, Icon, ListRow, Organic, Tappable, TopBar } from '@shared/ui/components';
import { AdminEntrySection, AppearanceEntrySection, EraseEntryRow, LanguageSection } from '@shared/ui/features/settings/DeviceSections';
import { BackgroundSyncSection } from '@shared/ui/features/settings/BackgroundSyncRows';
import { SwitchRow } from '@shared/ui/features/appearance/SwitchRow';
import { Section } from '@shared/ui/features/settings/Section';
import { settingsScreenOf, type PhoneSettingsPlace } from '@shared/ui/features/settings/SettingsMatches';
import { SettingsScroll } from '@shared/ui/features/settings/SettingsScroll';
import { AppearanceScreen } from '@shared/ui/screens/AppearanceScreen';
import { AccountScreen } from '@shared/ui/screens/AccountScreen';
import { OwnSettingScreen } from '@shared/ui/screens/OwnSettingScreen';
import { decelerate, duration } from '@shared/ui/theme/motion';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import type { ScreenProps } from '../navigation/types';

/** A later hour comes up from below, an earlier one down from above (Contacts' stepper). */
const LATER_IN = new Keyframe({ 0: { opacity: 0, transform: [{ translateY: 8 }] }, 100: { opacity: 1, transform: [{ translateY: 0 }], easing: decelerate } }).duration(duration.short);
const EARLIER_IN = new Keyframe({ 0: { opacity: 0, transform: [{ translateY: -8 }] }, 100: { opacity: 1, transform: [{ translateY: 0 }], easing: decelerate } }).duration(duration.short);

function HourStepper({ hour, onChange }: { hour: string; onChange: (hour: string) => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [rising, setRising] = useState(true);
  const at = Math.max(0, HALF_HOURS.indexOf(hour));
  const step = (by: number): void => {
    setRising(by > 0);
    onChange(HALF_HOURS[(at + by + HALF_HOURS.length) % HALF_HOURS.length]!);
  };
  return (
    <Organic role="group" accessibilityLabel={t('Notification hour')} style={styles.track}>
      <Tappable accessibilityLabel={t('Half an hour earlier')} onPress={() => step(-1)} pebble={0} style={styles.end}>
        <Icon name="minus" size={20} color={theme.color.ink} />
      </Tappable>
      <View style={styles.value}>
        <Icon name="bell" size={18} color={theme.color.inkMuted} />
        <Animated.View key={hour} entering={rising ? LATER_IN : EARLIER_IN}>
          <AppText variant="bodyStrong" style={styles.hour} accessibilityLiveRegion="polite">
            {t('At {hour}', { hour })}
          </AppText>
        </Animated.View>
      </View>
      <Tappable accessibilityLabel={t('Half an hour later')} onPress={() => step(1)} pebble={2} style={styles.end}>
        <Icon name="plus" size={20} color={theme.color.ink} />
      </Tappable>
    </Organic>
  );
}

/** When the news rings, in the section's info card: its rows show only their values. */
const NEWS_INFO = tx('When a subject’s news rings, unless it has its own hour. Claude searches a little before; a quiet day rings nothing. Each subject can still be kept quiet from its menu.');

export function SettingsScreen({ navigation, route }: ScreenProps<'Settings'>) {
  // A place Réglages' search found on another screen: that screen, at its section (no import here).
  const openPlace = (place: PhoneSettingsPlace): void => {
    const screen = settingsScreenOf(place);
    if (screen === 'Erase') navigation.navigate('Erase');
    else if (screen !== 'Import' && screen !== 'Settings') navigation.navigate(screen, place.section ? { section: place.section } : undefined);
  };
  const styles = useThemedStyles(makeStyles);
  const hour = useLibraryStore(s => s.settings.notifyAt);
  const ringsHere = usePrefsStore(s => s.ringsHere);
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('Settings')} onBack={() => navigation.goBack()} />
      <SettingsScroll section={route.params?.section} search={{ own: RADAR_SETTINGS_PLACES, onOpen: openPlace }} contentContainerStyle={styles.content}>
        <Section title={t('News')} info={NEWS_INFO} anchor={RADAR_SETTINGS_SECTION}>
          <View style={styles.block}>
            <AppText variant="metaStrong">{t('Notification hour')}</AppText>
            <HourStepper hour={hour} onChange={setDefaultHour} />
          </View>
          <SwitchRow icon="phone" title={t('Notify on this phone')} value={ringsHere} onChange={on => void ringHere(on)} />
        </Section>
        <BackgroundSyncSection />

        <AppearanceEntrySection onOpen={() => navigation.navigate('Appearance')} />
        <LanguageSection />

        <Section title={t('Data')} anchor={SETTINGS_SECTIONS.data}>
          <ListRow icon="trash" title={t('Bin')} onPress={() => navigation.navigate('Bin')} />
          <EraseEntryRow app="radar" onOpen={() => navigation.navigate('Erase')} />
        </Section>

        <AdminEntrySection onOpen={() => navigation.navigate('Admin')} onAccount={() => navigation.navigate('Account')} />

        <AppText variant="meta" style={styles.about}>
          {t('{app} · the news you follow, searched by Claude on your server', { app: APP_NAME })}
        </AppText>
      </SettingsScroll>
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
  return <OwnSettingScreen app="radar" section={route.params?.section ?? null} onBack={() => navigation.goBack()} onLost={() => navigation.replace('Settings')} />;
}

export function AppearanceSettingsScreen({ navigation, route }: ScreenProps<'Appearance'>) {
  return <AppearanceScreen section={route.params?.section} onBack={() => navigation.goBack()} />;
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    content: { padding: 12, paddingBottom: 48, gap: 20 },
    block: { paddingHorizontal: 16, paddingVertical: 8, gap: 8 },
    about: { textAlign: 'center' },
    track: { flexDirection: 'row', alignItems: 'center', padding: 4, backgroundColor: theme.color.track, ...corners(SHAPES.track) },
    end: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    value: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, overflow: 'hidden' },
    hour: { fontVariant: ['tabular-nums'] },
  });
