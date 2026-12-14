/**
 * The person's own settings kept on the server (`OWN_SETTINGS`, `core/services/settingsSearch`):
 * theirs alone and the same on all their devices, so they are set from Réglages by anyone signed in
 * (« Sur tous vos appareils », `OwnSettingsSection`; each on a screen of its own, `OwnSettingScreen`),
 * never from the Administration, which is the server's for everyone. An app's own are the sections
 * it marks `personal` (Agenda's week, published calendar and shared calendar); their Immich is every
 * app's, listed where the app shows its photos. The web's `features/admin/places.ts`.
 */
import React from 'react';

import type { AppId } from '@unlease/core/apps';
import { immichLine, SHARED_ADMIN_TITLES, type SharedAdminSection, type StatusLine } from '@unlease/core/services/admin';
import type { ServerSettings } from '@unlease/core/sync/settings';
import type { GlyphName } from '@unlease/design/glyphs';

import type { AdminContext, AppAdminSection } from '../../screens/AdminScreen';
import { IMMICH_INFO, ImmichSection } from './ImmichSection';

/** One of the person's own settings: its row in Réglages and its screen. */
export interface OwnPlace {
  /** Its address (once the Administration's): never renamed. */
  readonly id: string;
  readonly title: string;
  readonly icon: GlyphName;
  /** « How it works », French (`tx`). */
  readonly info?: string;
  /** Its state in one line, on Réglages' row. */
  readonly line: (settings: ServerSettings) => StatusLine;
  readonly render: (context: AdminContext) => React.ReactNode;
}

/** The shared sections that are each person's own: their Immich library. */
export const OWN_SHARED: readonly SharedAdminSection[] = ['immich'];

/** The apps that show Immich's photos: its row sits in their Réglages. */
const IMMICH_APPS: readonly AppId[] = ['pages', 'contacts'];

const immichPlace = (): OwnPlace => ({
  id: 'immich',
  title: SHARED_ADMIN_TITLES.immich,
  icon: 'image',
  info: IMMICH_INFO,
  line: settings => immichLine(settings.immich),
  render: ({ server, admin, overlays }) => <ImmichSection server={server} admin={admin} overlays={overlays} />,
});

/** The person's own settings as this app's Réglages lists them: the app's own, then their Immich where the app shows it. */
export function ownPlaces(app: AppId, appSections: readonly AppAdminSection[] = []): readonly OwnPlace[] {
  const own = appSections.filter(each => each.personal).map((each): OwnPlace => ({ id: each.id, title: each.title(), icon: each.icon, info: each.info, line: each.line, render: each.render }));
  return IMMICH_APPS.includes(app) ? [...own, immichPlace()] : own;
}

/** One of them by its address; null when this app has none of that name (Immich's opens in every app: an old link to the Administration's). */
export function ownSetting(app: AppId, id: string, appSections: readonly AppAdminSection[] = []): OwnPlace | null {
  return ownPlaces(app, appSections).find(place => place.id === id) ?? (id === 'immich' ? immichPlace() : null);
}
