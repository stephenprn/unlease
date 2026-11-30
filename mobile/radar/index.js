/**
 * @format
 */

// Must be the first import: gesture-handler installs its root view manager before any tree.
import 'react-native-gesture-handler';

import { AppRegistry } from 'react-native';
import { addRadarFrench } from '@unlease/radar/i18n';

import App from './App';
import { name as appName } from './app.json';
import { runSyncTask } from './src/app/syncTask';
import { onBackgroundEvent } from './src/platform/notifications';
import { runRemindersTask } from './src/app/notices';

// The design system's and Radar's English, for every root below.
addRadarFrench();

// Before registerComponent, as Notifee requires: a notification pressed with the app closed opens it.
onBackgroundEvent();

AppRegistry.registerComponent(appName, () => App);
// The news seen to with the app closed: every hour while a subject rings, and after a restart, an
// update, a change of time, zone or language (mobile/shared/android/src/reminders, RemindersRefresh).
AppRegistry.registerHeadlessTask('remindersTask', () => runRemindersTask);
// Sync with the app closed: every quarter of an hour, soon after changes are left unsent, and soon
// after a network, a VPN's too, comes up (mobile/shared/android, backgroundsync). What the server found
// comes with it, and is armed to ring at its hour.
AppRegistry.registerHeadlessTask('syncTask', () => runSyncTask);
