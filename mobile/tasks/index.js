/**
 * @format
 */

// Must be the first import: gesture-handler installs its root view manager before any tree.
import 'react-native-gesture-handler';

import notifee from '@notifee/react-native';
import { AppRegistry } from 'react-native';
import { addTasksFrench } from '@unlease/tasks/i18n';

import App from './App';
import { name as appName } from './app.json';
import { handleBackgroundEvent } from './src/app/backgroundEvents';
import { runSyncTask } from './src/app/syncTask';
import { runRemindersTask } from './src/app/notices';
import { QuickProviders } from './src/app/providers/QuickProviders';
import { QUICK_WINDOW, runWidgetTask, WIDGET_TASK } from './src/app/widgets';

// The design system's and Tasks' English, for every root below.
addTasksFrench();

// Before registerComponent, as Notifee requires: « Fait » and « Demain » answered with the app closed.
notifee.onBackgroundEvent(handleBackgroundEvent);

AppRegistry.registerComponent(appName, () => App);
// The quick window over the home screen (android/.../widget/QuickActivity): a widget's « + », a list widget's picker.
AppRegistry.registerComponent(QUICK_WINDOW, () => QuickProviders);
// A widget's box ticked, or a widget asking for what it draws, with the app closed (android/.../widget).
AppRegistry.registerHeadlessTask(WIDGET_TASK, () => runWidgetTask);
// The notices seen to with the app closed: every hour while something rings, and after a restart, an
// update, a change of time, zone or language (mobile/shared/android/src/reminders, RemindersRefresh).
// A new day's plan and review are armed then, and yesterday's leftovers settled.
AppRegistry.registerHeadlessTask('remindersTask', () => runRemindersTask);
// Sync with the app closed: every quarter of an hour, soon after changes are left unsent, and soon
// after a network, a VPN's too, comes up (mobile/shared/android, backgroundsync).
AppRegistry.registerHeadlessTask('syncTask', () => runSyncTask);
