/**
 * Sport's web app: everything it brings to the shell (`shared/modules`). The home (start a session,
 * the routines), a session as it runs and as it went, the history, the exercises and one's progress
 * on each, a routine, the bin; « Sport » in Réglages; « Commencer une séance » (C) and its spotlight
 * commands; « Effacer des données »; Strava (`admin.tsx`): the server's application in the
 * Administration, each person's account in Réglages. A rest's end is said in the page; the phone rings it too.
 */
import { tx } from '@unlease/core/i18n';
import { eraseParts } from '@unlease/sport/services/erase';
import { SPORT_SETTINGS_PLACES } from '@unlease/sport/services/settingsPlaces';

import type { AppModule } from '@shared/modules';
import { navigate } from '@shared/ui/router';
import { emptyBin, eraseSport } from './app/store/actions';
import { exerciseRecordList, routineList, sessionList, useSportStore } from './app/store/library';
import { SPORT_ADMIN_SECTIONS } from './admin';
import { sportData } from './data';
import { SPORT_SETTINGS } from './ui/features/settings/SportSettings';
import { begin } from './ui/screens/HomeScreen';
import { HOME, parseSportRoute, paths, SPORT_ROUTES } from './ui/routes';
import { SportBottomBar, sportBackTo, SportHeaderActions, SportNav, SportNavFoot, sportPathOf, SportScreen, sportStillThere, useSportTitle } from './ui/SportShell';

export const sportModule: AppModule = {
  id: 'sport',
  home: HOME,
  data: sportData,

  routes: { names: SPORT_ROUTES, parse: parseSportRoute },
  Screen: SportScreen,
  pathOf: sportPathOf,
  isHome: route => route.name === 'sport',
  backTo: sportBackTo,
  useTitle: page => useSportTitle(page),
  stillThere: sportStillThere,

  Nav: SportNav,
  NavFoot: SportNavFoot,
  HeaderActions: SportHeaderActions,
  BottomBar: SportBottomBar,
  searchHome: paths.history,

  commands: [
    { title: tx('Start a session'), icon: 'go', key: 'c', run: () => begin() },
    { title: tx('History'), icon: 'calendar', run: () => navigate(paths.history) },
    { title: tx('Exercises'), icon: 'progress', run: () => navigate(paths.exercises) },
    { title: tx('Bin'), icon: 'trash', run: () => navigate(paths.bin) },
  ],

  settingsSections: SPORT_SETTINGS,
  adminSections: SPORT_ADMIN_SECTIONS,
  emptyBin: () => emptyBin(),
  binCount: () => {
    const state = useSportStore.getState();
    return sessionList(state).filter(session => session.trashedAt !== null && session.deletedAt === null).length + routineList(state).filter(routine => routine.trashedAt !== null && routine.deletedAt === null).length;
  },
  erase: {
    parts: () => {
      const state = useSportStore.getState();
      return eraseParts(sessionList(state), routineList(state), exerciseRecordList(state));
    },
    run: chosen => eraseSport(chosen),
  },
  settingsPlaces: SPORT_SETTINGS_PLACES,
};
