/** The stack. Every screen draws its own header, so the navigator's is off everywhere. */
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { getStateFromPath, type LinkingOptions } from '@react-navigation/native';

import { selectOnboarded, useSettingsStore } from '@shared/app/store/settingsStore';
import { appScheme } from '@shared/app/variant';

import { AdminScreen } from '../screens/AdminScreen';
import { BinScreen } from '../screens/BinScreen';
import { EraseScreen } from '../screens/EraseScreen';
import { HistoryDayScreen, HistoryScreen } from '../screens/HistoryScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { ImportScreen } from '../screens/ImportScreen';
import { PlanScreen } from '../screens/PlanScreen';
import { ReviewScreen } from '../screens/ReviewScreen';
import { RoutinesScreen } from '../screens/RoutinesScreen';
import { AccountSettingsScreen, AppearanceSettingsScreen, OwnSettingsScreen, SettingsScreen } from '../screens/SettingsScreen';
import { SetupScreen } from '../screens/SetupScreen';
import { TaskScreen } from '../screens/TaskScreen';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * What opens here: `unlease-tasks://task/<id>` (a notification, another app), `new?title=…&ref=note:<id>`
 * (Carnet's « Ajouter à Tasks », the launcher's shortcut), `plan`, `review/<day>`, `list/<id>` (a widget),
 * `settings`, `admin`.
 */
export const linking: LinkingOptions<RootStackParamList> = {
  prefixes: [`${appScheme('tasks')}://`],
  config: {
    initialRouteName: 'Home',
    screens: {
      Home: { path: 'list/:list?' },
      Task: { path: 'task/:id' },
      Plan: 'plan',
      Review: { path: 'review/:day?' },
      History: 'history',
      Import: 'import',
      Settings: 'settings',
      OwnSetting: 'settings/own/:section',
      Admin: 'admin/:section?',
    },
  },
  // `new?…` opens the form; it has no path of its own above, as `task/:id` already names Task.
  getStateFromPath: (path, options) => {
    const [route, query = ''] = path.replace(/^\//, '').split('?');
    if (route === 'new') {
      const params: Record<string, string> = {};
      for (const part of query.split('&')) {
        const at = part.indexOf('=');
        if (at <= 0) continue;
        try {
          params[decodeURIComponent(part.slice(0, at))] = decodeURIComponent(part.slice(at + 1).replace(/\+/g, ' '));
        } catch {
          // A broken value is left out.
        }
      }
      return { routes: [{ name: 'Home' }, { name: 'Task', params }] };
    }
    return getStateFromPath(path, options);
  },
};

const DEEPER = { animation: 'default' } as const;

export function RootNavigator(): React.ReactElement {
  const onboarded = useSettingsStore(selectOnboarded);
  return (
    <Stack.Navigator initialRouteName={onboarded ? 'Home' : 'Setup'} screenOptions={{ headerShown: false, animation: 'fade_from_bottom' }}>
      <Stack.Screen name="Setup" component={SetupScreen} />
      <Stack.Screen name="Home" component={HomeScreen} />
      <Stack.Screen name="Task" component={TaskScreen} getId={({ params }) => params?.id ?? params?.title ?? undefined} />
      <Stack.Screen name="Plan" component={PlanScreen} />
      <Stack.Screen name="Review" component={ReviewScreen} />
      <Stack.Screen name="Routines" component={RoutinesScreen} options={DEEPER} />
      <Stack.Screen name="History" component={HistoryScreen} options={DEEPER} />
      <Stack.Screen name="HistoryDay" component={HistoryDayScreen} options={DEEPER} />
      <Stack.Screen name="Bin" component={BinScreen} options={DEEPER} />
      <Stack.Screen name="Import" component={ImportScreen} options={DEEPER} />
      <Stack.Screen name="Settings" component={SettingsScreen} options={DEEPER} />
      <Stack.Screen name="Appearance" component={AppearanceSettingsScreen} options={DEEPER} />
      <Stack.Screen name="Account" component={AccountSettingsScreen} options={DEEPER} />
      <Stack.Screen name="OwnSetting" component={OwnSettingsScreen} options={DEEPER} />
      <Stack.Screen name="Erase" component={EraseScreen} options={DEEPER} />
      <Stack.Screen name="Admin" component={AdminScreen} options={DEEPER} />
    </Stack.Navigator>
  );
}
