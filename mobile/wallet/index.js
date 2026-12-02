/**
 * @format
 */

// Must be the first import: gesture-handler installs its root view manager before any tree.
import 'react-native-gesture-handler';

import { AppRegistry } from 'react-native';
import { addContactsFrench } from '@unlease/contacts/i18n';
import { addWalletFrench } from '@unlease/wallet/i18n';

import App from './App';
import { name as appName } from './app.json';
import { runSyncTask } from './src/app/syncTask';
import { runRemindersTask } from './src/app/notices';
import { onBackgroundEvent } from './src/platform/notifications';

// The design system's, Contacts' (whom a paper concerns), Agenda's (its days) and Wallet's English.
addContactsFrench();
addWalletFrench();

// Before registerComponent, as Notifee requires: a notification pressed with the app closed opens it.
onBackgroundEvent();

AppRegistry.registerComponent(appName, () => App);
// The reminders seen to with the app closed: every hour while one is armed, and after a restart, an
// update, a change of time, zone or language (mobile/shared/android/src/reminders, RemindersRefresh).
AppRegistry.registerHeadlessTask('remindersTask', () => runRemindersTask);
// Sync with the app closed: every quarter of an hour, soon after changes are left unsent, and soon
// after a network, a VPN's too, comes up (mobile/shared/android, backgroundsync). Only sealed records travel.
AppRegistry.registerHeadlessTask('syncTask', () => runSyncTask);
