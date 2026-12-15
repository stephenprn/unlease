/**
 * @format
 */

// Must be the first import: gesture-handler installs its root view manager before any tree.
import 'react-native-gesture-handler';

import { AppRegistry } from 'react-native';
import { addSportFrench } from '@unlease/sport/i18n';

import App from './App';
import { name as appName } from './app.json';
import { runSyncTask } from './src/app/syncTask';

// The design system's and Sport's English, for every root below.
addSportFrench();

AppRegistry.registerComponent(appName, () => App);
// Sync with the app closed: every quarter of an hour, soon after changes are left unsent, and soon
// after a network, a VPN's too, comes up (mobile/shared/android, backgroundsync). A session ended on
// another device stops this phone's engine with it.
AppRegistry.registerHeadlessTask('syncTask', () => runSyncTask);
