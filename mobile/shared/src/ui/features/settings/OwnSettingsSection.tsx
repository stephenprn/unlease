/**
 * « Sur tous vos appareils », in an app's Réglages: the person's own settings kept on the server
 * (their week, their published calendar, the calendar they share, their Immich; `ownPlaces`), a row
 * each with its state in one line, opening its own screen (`OwnSettingScreen`). Theirs alone, so
 * anyone signed in sets them (a member has no Administration). Nothing without a server, or in an
 * app that has none. The web's section of the same name.
 */
import React, { useEffect, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';

import type { AppId } from '@unlease/core/apps';
import { t, tx } from '@unlease/core/i18n';
import type { ServerSettings } from '@unlease/core/sync/settings';
import { rememberServerSettings, selectSignedServer, useSettingsStore } from '@shared/app/store/settingsStore';
import { fetchServerSettings } from '@shared/app/sync/transport';

import { Icon, ListRow } from '../../components';
import type { AppAdminSection } from '../../screens/AdminScreen';
import { useTheme } from '../../theme/ThemeProvider';
import { ownPlaces } from '../admin/ownSettings';
import { Section } from './Section';

/** The section's « i »: whose these settings are. */
const OWN_INFO = tx('Yours alone, kept on the server: the same on all your devices, and no one else’s.');

export function OwnSettingsSection({ app, appSections, onOpen }: { app: AppId; appSections?: readonly AppAdminSection[]; onOpen: (section: string) => void }) {
  const theme = useTheme();
  const server = useSettingsStore(selectSignedServer);
  const focused = useIsFocused();
  const [settings, setSettings] = useState<ServerSettings | null>(null);
  // Read on the way in and on the way back from one of them: each row says its state as it now is.
  useEffect(() => {
    if (!server || !focused) return;
    let live = true;
    void fetchServerSettings(server).then(next => {
      if (!live || !next) return;
      setSettings(next);
      rememberServerSettings(next);
    });
    return () => {
      live = false;
    };
  }, [server, focused]);
  const places = ownPlaces(app, appSections);
  if (!server || places.length === 0) return null;
  return (
    <Section title={t('On all your devices')} info={OWN_INFO}>
      {places.map(place => (
        <ListRow
          key={place.id}
          icon={place.icon}
          title={place.title}
          // Nothing is said of it before the server's settings are read (never « non lié » while they load).
          supporting={settings ? place.line(settings).title : undefined}
          trailing={<Icon name="chevronRight" size={20} color={theme.color.inkMuted} />}
          onPress={() => onOpen(place.id)}
        />
      ))}
    </Section>
  );
}
