/**
 * Tasks' settings, in every app's order: « Journée » (for every device: the morning's prompt to plan
 * the day and the evening's to look back on it, each on its weekdays at its time; what becomes of
 * what is left over; how many tasks make a full day; on this phone, whether they ring and what keeps
 * them on time), then « Apparence », the language, « Données » (the bin, erasing) and the way to the
 * Administration.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Keyframe } from 'react-native-reanimated';

import { t, tx } from '@unlease/core/i18n';
import { plural } from '@unlease/core/services/format';
import { SETTINGS_SECTIONS } from '@unlease/core/services/settingsSearch';
import { SHAPES } from '@unlease/design/shapes';
import { APP_NAME } from '@unlease/tasks/brand';
import { DAY_CAP_RANGE, LEFTOVER_RULES, type LeftoverRule } from '@unlease/tasks/models/settings';
import { HALF_HOURS } from '@unlease/tasks/services/days';
import { DAY_SETTINGS_INFO, TASKS_SETTINGS_PLACES, TASKS_SETTINGS_SECTION } from '@unlease/tasks/services/settingsPlaces';
import { setSettings } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { ringHere } from '@app/notices';
import { usePrefsStore } from '@app/store/prefs';
import { AppText, Ground, Icon, ListRow, Organic, Sheet, SheetScroll, Tappable, TopBar, WeekdayToggles } from '@shared/ui/components';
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

/** What each rule for what is left over says. */
export const LEFTOVER_NAMES: Readonly<Record<LeftoverRule, string>> = { ask: tx('Offered the next morning'), carry: tx('Carried to the next day'), list: tx('Back to their lists') };
const LEFTOVER_HINTS: Readonly<Record<LeftoverRule, string>> = {
  ask: tx('They wait, first in the next day’s plan, until you decide.'),
  carry: tx('They move to the next day by themselves, counted as put off.'),
  list: tx('They leave the day quietly, back where they came from.'),
};

const LATER_IN = new Keyframe({ 0: { opacity: 0, transform: [{ translateY: 8 }] }, 100: { opacity: 1, transform: [{ translateY: 0 }], easing: decelerate } }).duration(duration.short);
const EARLIER_IN = new Keyframe({ 0: { opacity: 0, transform: [{ translateY: -8 }] }, 100: { opacity: 1, transform: [{ translateY: 0 }], easing: decelerate } }).duration(duration.short);

/** A value stepped one way or the other (Radar's hour, Contacts' stepper): the new one comes in from the side it went. */
function Stepper({ label, shown, glyph, onStep, lessLabel, moreLabel }: { label: string; shown: string; glyph: 'bell' | 'list'; onStep: (by: number) => void; lessLabel: string; moreLabel: string }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [rising, setRising] = useState(true);
  const step = (by: number): void => {
    setRising(by > 0);
    onStep(by);
  };
  return (
    <Organic role="group" accessibilityLabel={label} style={styles.track}>
      <Tappable accessibilityLabel={lessLabel} onPress={() => step(-1)} pebble={0} style={styles.end}>
        <Icon name="minus" size={20} color={theme.color.ink} />
      </Tappable>
      <View style={styles.value}>
        <Icon name={glyph} size={18} color={theme.color.inkMuted} />
        <Animated.View key={shown} entering={rising ? LATER_IN : EARLIER_IN}>
          <AppText variant="bodyStrong" style={styles.tabular} accessibilityLiveRegion="polite">
            {shown}
          </AppText>
        </Animated.View>
      </View>
      <Tappable accessibilityLabel={moreLabel} onPress={() => step(1)} pebble={2} style={styles.end}>
        <Icon name="plus" size={20} color={theme.color.ink} />
      </Tappable>
    </Organic>
  );
}

const stepHour = (hour: string, by: number): string => {
  const at = Math.max(0, HALF_HOURS.indexOf(hour));
  return HALF_HOURS[(at + by + HALF_HOURS.length) % HALF_HOURS.length]!;
};

export function SettingsScreen({ navigation, route }: ScreenProps<'Settings'>) {
  // A place Réglages' search found on another screen: that screen, with its section where it takes one (the import's and the erase's take none).
  const openPlace = (place: PhoneSettingsPlace): void => {
    const screen = settingsScreenOf(place);
    if (screen === 'Import' || screen === 'Erase') navigation.navigate(screen);
    else if (screen !== 'Settings') navigation.navigate(screen, place.section ? { section: place.section } : undefined);
  };
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const settings = useLibraryStore(s => s.settings);
  const ringsHere = usePrefsStore(s => s.ringsHere);
  const [rules, setRules] = useState(false);
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('Settings')} onBack={() => navigation.goBack()} />
      <SettingsScroll section={route.params?.section} search={{ own: TASKS_SETTINGS_PLACES, onOpen: openPlace }} contentContainerStyle={styles.content}>
        <Section title={t('Your day')} anchor={TASKS_SETTINGS_SECTION} info={DAY_SETTINGS_INFO}>
          <SwitchRow icon="sun" title={t('Plan my day')} value={settings.planOn} onChange={planOn => setSettings({ planOn })} />
          {settings.planOn ? (
            <View style={styles.block}>
              <Stepper label={t('Plan at')} shown={t('At {hour}', { hour: settings.planAt })} glyph="bell" lessLabel={t('Half an hour earlier')} moreLabel={t('Half an hour later')} onStep={by => setSettings({ planAt: stepHour(settings.planAt, by) })} />
              <WeekdayToggles label={t('On')} days={settings.planDays} weekStart={1} onChange={planDays => setSettings({ planDays })} />
            </View>
          ) : null}
          <SwitchRow icon="moon" title={t('Look back on my day')} value={settings.reviewOn} onChange={reviewOn => setSettings({ reviewOn })} />
          {settings.reviewOn ? (
            <View style={styles.block}>
              <Stepper label={t('Look back at')} shown={t('At {hour}', { hour: settings.reviewAt })} glyph="bell" lessLabel={t('Half an hour earlier')} moreLabel={t('Half an hour later')} onStep={by => setSettings({ reviewAt: stepHour(settings.reviewAt, by) })} />
              <WeekdayToggles label={t('On')} days={settings.reviewDays} weekStart={1} onChange={reviewDays => setSettings({ reviewDays })} />
            </View>
          ) : null}
          <ListRow icon="refresh" title={t('Tasks left over')} supporting={t(LEFTOVER_NAMES[settings.leftover])} onPress={() => setRules(true)} />
          <View style={styles.block}>
            <AppText variant="metaStrong">{t('A full day')}</AppText>
            <Stepper
              label={t('A full day')}
              shown={plural(settings.dayCap, 'task')}
              glyph="list"
              lessLabel={t('One task fewer')}
              moreLabel={t('One task more')}
              onStep={by => setSettings({ dayCap: Math.min(DAY_CAP_RANGE.max, Math.max(DAY_CAP_RANGE.min, settings.dayCap + by)) })}
            />
          </View>
          <SwitchRow icon="phone" title={t('Ring on this phone')} value={ringsHere} onChange={on => void ringHere(on)} />
        </Section>
        <BackgroundSyncSection />

        <AppearanceEntrySection onOpen={() => navigation.navigate('Appearance')} />
        <LanguageSection />

        <Section title={t('Data')} anchor={SETTINGS_SECTIONS.data}>
          <ListRow icon="download" title={t('Import')} supporting={t('Google Tasks’ export, from Google Takeout')} onPress={() => navigation.navigate('Import')} />
          <ListRow icon="trash" title={t('Bin')} onPress={() => navigation.navigate('Bin')} />
          <EraseEntryRow app="tasks" onOpen={() => navigation.navigate('Erase')} />
        </Section>

        <AdminEntrySection onOpen={() => navigation.navigate('Admin')} onAccount={() => navigation.navigate('Account')} />

        <AppText variant="meta" style={styles.about}>
          {t('{app} · your lists and your days, on your server', { app: APP_NAME })}
        </AppText>
      </SettingsScroll>
      <Sheet visible={rules} onDismiss={() => setRules(false)} title={t('Tasks left over')}>
        <SheetScroll contentContainerStyle={styles.sheet}>
          {LEFTOVER_RULES.map(rule => {
            const on = rule === settings.leftover;
            return (
              <ListRow
                key={rule}
                title={t(LEFTOVER_NAMES[rule])}
                supporting={t(LEFTOVER_HINTS[rule])}
                leading={<Icon name={on ? 'check' : 'refresh'} size={24} color={on ? theme.color.focus : theme.color.inkMuted} />}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  setSettings({ leftover: rule });
                  setRules(false);
                }}
              />
            );
          })}
        </SheetScroll>
      </Sheet>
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
  return <OwnSettingScreen app="tasks" section={route.params?.section ?? null} onBack={() => navigation.goBack()} onLost={() => navigation.replace('Settings')} />;
}

export function AppearanceSettingsScreen({ navigation, route }: ScreenProps<'Appearance'>) {
  return <AppearanceScreen section={route.params?.section} onBack={() => navigation.goBack()} />;
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    content: { padding: 12, paddingBottom: 48, gap: 20 },
    block: { paddingHorizontal: 16, paddingVertical: 8, gap: 10 },
    about: { textAlign: 'center' },
    sheet: { paddingHorizontal: 8, paddingBottom: 24, gap: 4 },
    track: { flexDirection: 'row', alignItems: 'center', padding: 4, backgroundColor: theme.color.track, ...corners(SHAPES.track) },
    end: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    value: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, overflow: 'hidden' },
    tabular: { fontVariant: ['tabular-nums'] },
  });
