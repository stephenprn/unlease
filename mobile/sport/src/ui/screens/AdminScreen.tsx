/**
 * The suite's Administration (`@shared/ui/screens/AdminScreen`) as Sport's: what every app shares,
 * then Sport's own: Strava's application, the server's. Each person's own Strava account is a
 * `personal` section, set from Réglages (« Sur tous vos appareils », its `OwnSetting` screen).
 */
import React from 'react';

import { t } from '@unlease/core/i18n';
import { STRAVA_APP_INFO, STRAVA_APP_SECTION, STRAVA_INFO, STRAVA_SECTION, stravaAppLine, stravaLine } from '@unlease/sport/services/admin';
import { AdminScreen as SuiteAdmin, type AppAdminSection } from '@shared/ui/screens/AdminScreen';

import { StravaAppSection, StravaSection } from '../features/StravaSections';
import type { ScreenProps } from '../navigation/types';

/** Sport's own sections, the web's ids (their addresses) and words (`sport/services/admin`). */
export const SECTIONS: readonly AppAdminSection[] = [
  { id: STRAVA_SECTION, title: () => t('Strava'), icon: 'link', info: STRAVA_INFO, line: settings => stravaLine(settings), personal: true, render: ({ server, admin, overlays }) => <StravaSection server={server} admin={admin} overlays={overlays} /> },
  { id: STRAVA_APP_SECTION, title: () => t('Strava application'), icon: 'link', info: STRAVA_APP_INFO, line: stravaAppLine, render: ({ server, admin, overlays }) => <StravaAppSection server={server} admin={admin} overlays={overlays} /> },
];

export function AdminScreen({ navigation, route }: ScreenProps<'Admin'>) {
  return <SuiteAdmin app="sport" section={route.params?.section ?? null} onBack={() => navigation.goBack()} onOpen={section => navigation.push('Admin', { section })} onOwn={section => navigation.replace('OwnSetting', { section })} appSections={SECTIONS} />;
}
