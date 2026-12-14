/**
 * Agenda's sections kept on the server. Each person's own, set from Réglages (`personal`: « Sur tous
 * vos appareils », each on its `OwnSetting` screen): « Votre semaine » (the days worked, the country
 * whose holidays the server fetches; also a row of the setup's « Votre serveur »), « Publication »
 * (one's events at a secret iCal address) and « Partager mon agenda » (the people of the server who
 * see one's calendar). The server's, in the suite's Administration (`@shared/ui/screens/AdminScreen`)
 * after what every app shares: « Questions sur l'agenda ».
 */
import React from 'react';

import { t } from '@unlease/core/i18n';
import { AdminScreen as SuiteAdmin, type AppAdminSection } from '@shared/ui/screens/AdminScreen';
import { HolidaysSection } from '@shared/ui/features/admin/HolidaysSection';
import { HOLIDAYS_INFO, holidaysLine } from '@unlease/calendar/services/admin';
import { CALENDAR_SHARING_INFO, sharingLine } from '@unlease/calendar/services/sharedCalendars';
import { useLibraryStore } from '@app/store/libraryStore';

import { ASK_INFO, AskSection, askLine } from '../features/admin/AskSection';
import { PUBLISH_INFO, PublishSection, publishLine } from '../features/admin/PublishSection';
import { SharingSection } from '../features/sharing/CalendarSharing';
import type { ScreenProps } from '../navigation/types';

/** Agenda's own sections: the person's own (`personal`) and the server's; its questions follow Claude's key in the setup too (`claude`). */
export const SECTIONS: readonly AppAdminSection[] = [
  {
    // The web's ids (its addresses: `/agenda/admin/calendar-holidays`), so a section is the same place on both.
    id: 'calendar-holidays',
    title: () => t('Your week'),
    icon: 'calendar',
    info: HOLIDAYS_INFO,
    // The web's words (`calendar/services/admin`).
    line: holidaysLine,
    personal: true,
    render: ({ server, admin }) => <HolidaysSection server={server} admin={admin} />,
  },
  { id: 'calendar-publish', title: () => t('Publishing'), icon: 'share', info: PUBLISH_INFO, line: publishLine, personal: true, render: ({ server, admin, overlays }) => <PublishSection server={server} admin={admin} overlays={overlays} /> },
  {
    id: 'calendar-sharing',
    title: () => t('Share my calendar'),
    icon: 'people',
    info: CALENDAR_SHARING_INFO,
    // Read from this phone's records, not from the server's settings: who it is shared with, how many still wait.
    line: () => sharingLine(Object.values(useLibraryStore.getState().shares)),
    personal: true,
    render: () => <SharingSection />,
  },
  { id: 'calendar-ask', title: () => t('Questions about the calendar'), icon: 'bubble', info: ASK_INFO, line: askLine, render: ({ server, admin }) => <AskSection server={server} admin={admin} />, claude: true },
];

export function AdminScreen({ navigation, route }: ScreenProps<'Admin'>) {
  return <SuiteAdmin app="calendar" section={route.params?.section ?? null} onBack={() => navigation.goBack()} onOpen={section => navigation.push('Admin', { section })} onOwn={section => navigation.replace('OwnSetting', { section })} appSections={SECTIONS} />;
}
