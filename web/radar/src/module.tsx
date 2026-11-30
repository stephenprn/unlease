/**
 * Radar's web app: everything it brings to the shell (`shared/modules`). The subjects followed, a
 * subject at a time with its latest briefing and the earlier ones; its form over the page it was
 * opened from; the bin; « Actualité » in Réglages (the default hour); « Suivre un sujet » (C) and a
 * subject made from what was typed in the spotlight; « Effacer des données ». The notifications ring
 * on the phones; the web shows what is new.
 */
import { t, tx } from '@unlease/core/i18n';
import { eraseParts } from '@unlease/radar/services/erase';
import { RADAR_SETTINGS_PLACES } from '@unlease/radar/services/settingsPlaces';
import { binnedSubjects } from '@unlease/radar/services/subjects';

import type { AppModule } from '@shared/modules';
import { navigate } from '@shared/ui/router';
import { createSubject, emptyBin, eraseRadar } from './app/store/actions';
import { briefingList, subjectList, useRadarStore } from './app/store/library';
import { radarData } from './data';
import { openNewSubject } from './ui/features/open';
import { RADAR_SETTINGS } from './ui/features/settings/RadarSettings';
import { isRadarPlace, RadarBottomBar, RadarHeaderActions, RadarNav, RadarNavFoot, RadarOverlays, radarPageUnder, radarPathOf, RadarScreen, radarStillThere, useRadarTitle } from './ui/RadarShell';
import { HOME, parseRadarRoute, paths, RADAR_ROUTES } from './ui/routes';

export const radarModule: AppModule = {
  id: 'radar',
  home: HOME,
  data: radarData,

  routes: { names: RADAR_ROUTES, parse: parseRadarRoute },
  Screen: RadarScreen,
  pageUnder: radarPageUnder,
  pathOf: radarPathOf,
  isHome: isRadarPlace,
  backTo: () => HOME,
  useTitle: (page, overlay) => useRadarTitle(page, overlay),
  stillThere: radarStillThere,
  Overlays: RadarOverlays,

  Nav: RadarNav,
  NavFoot: RadarNavFoot,
  HeaderActions: RadarHeaderActions,
  BottomBar: RadarBottomBar,
  searchHome: HOME,

  commands: [
    { title: tx('Follow a subject'), icon: 'plus', key: 'c', run: openNewSubject },
    { title: tx('Bin'), icon: 'trash', run: () => navigate(paths.bin) },
  ],
  spotCreates: [
    {
      type: 'subject',
      title: typed => t('Follow “{subject}”', { subject: typed.trim() }),
      icon: 'plus',
      run: typed => navigate(paths.subject(createSubject({ title: typed, every: 'day', notifyAt: null, notify: true, endsOn: null }))),
    },
  ],

  settingsSections: RADAR_SETTINGS,
  emptyBin: () => emptyBin(),
  binCount: () => binnedSubjects(subjectList(useRadarStore.getState())).length,
  erase: {
    parts: () => {
      const state = useRadarStore.getState();
      return eraseParts(subjectList(state), briefingList(state));
    },
    run: chosen => eraseRadar(chosen),
  },
  settingsPlaces: RADAR_SETTINGS_PLACES,
};
