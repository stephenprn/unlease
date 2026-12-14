/** The stack. Every screen draws its own header, so the navigator's is off everywhere. */
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { LinkingOptions } from '@react-navigation/native';

import { selectOnboarded, useSettingsStore } from '@shared/app/store/settingsStore';
import { appScheme } from '@shared/app/variant';

import { AdminScreen } from '../screens/AdminScreen';
import { BinScreen } from '../screens/BinScreen';
import { EditScreen } from '../screens/EditScreen';
import { EraseScreen } from '../screens/EraseScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { AccountSettingsScreen, AppearanceSettingsScreen, OwnSettingsScreen, SettingsScreen } from '../screens/SettingsScreen';
import { SetupScreen } from '../screens/SetupScreen';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

/** What opens here: `unlease-radar://subject/<id>` (a notification, another app), `new` (the launcher's shortcut), `settings`, `admin`. */
export const linking: LinkingOptions<RootStackParamList> = {
  prefixes: [`${appScheme('radar')}://`],
  config: {
    initialRouteName: 'Home',
    screens: {
      Home: { path: 'subject/:subjectId?' },
      Edit: 'new',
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
      <Stack.Screen name="Edit" component={EditScreen} />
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
