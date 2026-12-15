/** The stack. Every screen draws its own header, so the navigator's is off everywhere. */
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { LinkingOptions } from '@react-navigation/native';

import { selectOnboarded, useSettingsStore } from '@shared/app/store/settingsStore';
import { appScheme } from '@shared/app/variant';

import { AdminScreen } from '../screens/AdminScreen';
import { BinScreen } from '../screens/BinScreen';
import { EraseScreen } from '../screens/EraseScreen';
import { ExerciseScreen } from '../screens/ExerciseScreen';
import { ExercisesScreen } from '../screens/ExercisesScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { HomeScreen, StartScreen } from '../screens/HomeScreen';
import { RoutineScreen } from '../screens/RoutineScreen';
import { SessionScreen } from '../screens/SessionScreen';
import { AccountSettingsScreen, AppearanceSettingsScreen, OwnSettingsScreen, SettingsScreen } from '../screens/SettingsScreen';
import { SetupScreen } from '../screens/SetupScreen';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

/** What opens here: `unlease-sport://session/<id>` (the session's notification, Agenda), `start` (the launcher's shortcut), `settings`, `admin`. */
export const linking: LinkingOptions<RootStackParamList> = {
  prefixes: [`${appScheme('sport')}://`],
  config: {
    initialRouteName: 'Home',
    screens: {
      Home: '',
      Start: 'start',
      Session: 'session/:id',
      History: 'history',
      Exercise: 'exercise/:id',
      Settings: 'settings',
      OwnSetting: 'settings/own/:section',
      Admin: 'admin/:section?',
    },
  },
};

const DEEPER = { animation: 'default' } as const;

export function RootNavigator(): React.ReactElement {
  const onboarded = useSettingsStore(selectOnboarded);
  return (
    <Stack.Navigator initialRouteName={onboarded ? 'Home' : 'Setup'} screenOptions={{ headerShown: false, animation: 'fade_from_bottom' }}>
      <Stack.Screen name="Setup" component={SetupScreen} />
      <Stack.Screen name="Home" component={HomeScreen} />
      <Stack.Screen name="Start" component={StartScreen} options={{ animation: 'none' }} />
      <Stack.Screen name="Session" component={SessionScreen} options={DEEPER} />
      <Stack.Screen name="History" component={HistoryScreen} options={DEEPER} />
      <Stack.Screen name="Exercises" component={ExercisesScreen} options={DEEPER} />
      <Stack.Screen name="Exercise" component={ExerciseScreen} options={DEEPER} />
      <Stack.Screen name="Routine" component={RoutineScreen} options={DEEPER} />
      <Stack.Screen name="Bin" component={BinScreen} options={DEEPER} />
      <Stack.Screen name="Settings" component={SettingsScreen} options={DEEPER} />
      <Stack.Screen name="Appearance" component={AppearanceSettingsScreen} options={DEEPER} />
      <Stack.Screen name="Account" component={AccountSettingsScreen} options={DEEPER} />
      <Stack.Screen name="OwnSetting" component={OwnSettingsScreen} options={DEEPER} />
      <Stack.Screen name="Erase" component={EraseScreen} options={DEEPER} />
      <Stack.Screen name="Admin" component={AdminScreen} options={DEEPER} />
    </Stack.Navigator>
  );
}
