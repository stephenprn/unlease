/**
 * « Notifications à l’heure », in the settings of an app that rings: what keeps its notifications
 * from coming on the minute, each with the page that fixes it. Shown only while something does: on a
 * phone where they ring as they should there is nothing to say (exact alarms are granted at install
 * from Android 13). A maker's own battery saver (Samsung's sleeping apps, Xiaomi's autostart…) is
 * named only on the phones that have one, with Android's « Sans restriction » beside it. Read again
 * each time the app comes back to the front: the answer changes in Android's settings.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { t, tx } from '@unlease/core/i18n';
import { openReminderSetting, remindersHealth, type RemindersHealth } from '@shared/platform/reminders';
import { selectServer, useSettingsStore } from '@shared/app/store/settingsStore';

import { Icon, ListRow } from '../../components';
import { useTheme } from '../../theme/ThemeProvider';
import { Section } from './Section';

/** What keeps them late, in the section's info card: its rows say only the state and what to allow. */
const ON_TIME_INFO = tx('Android can hold notifications back or let them ring late. Each row opens the page that fixes it.');

export interface ReminderHealthProps {
  /** Whether the app has anything to ring here (birthdays turned on…): without, nothing to fix. */
  readonly wanted?: boolean;
  /** A maker's own battery settings, when this phone has a known page for them (Notifee's `getPowerManagerInfo`). */
  readonly makerSettings?: () => Promise<(() => void) | null>;
}

export function ReminderHealthSection({ wanted = true, makerSettings }: ReminderHealthProps) {
  const theme = useTheme();
  const [health, setHealth] = useState<RemindersHealth | null>(null);
  const [maker, setMaker] = useState<(() => void) | null>(null);
  // With a server, « Synchronisation en arrière-plan » names the battery's « Restreinte », the notifications included.
  const server = useSettingsStore(selectServer);

  const refresh = useCallback(() => {
    remindersHealth().then(setHealth, () => setHealth(null));
    makerSettings?.().then(
      open => setMaker(() => open),
      () => setMaker(null),
    );
  }, [makerSettings]);

  useEffect(() => {
    refresh();
    const subscription = AppState.addEventListener('change', state => state === 'active' && refresh());
    return () => subscription.remove();
  }, [refresh]);

  if (!wanted || !health) return null;
  const rows: React.ReactNode[] = [];
  if (!health.notifications) {
    // The one that silences everything: the alert in the waiting ink, and the way to Android's page.
    rows.push(
      <ListRow
        key="notifications"
        leading={<Icon name="alert" size={24} color={theme.color.waiting} />}
        title={t('Notifications turned off')}
        supporting={t('Allow them in Android’s settings.')}
        onPress={() => void openReminderSetting('notifications')}
        trailing={<Icon name="chevronRight" size={20} color={theme.color.inkMuted} />}
      />,
    );
  }
  if (!health.exactAlarms) {
    rows.push(<ListRow key="exact" icon="clock" title={t('Reminders at an approximate time')} supporting={t('Allow “Alarms & reminders”.')} onPress={() => void openReminderSetting('exactAlarms')} />);
  }
  if (health.backgroundRestricted && !server) {
    rows.push(
      <ListRow key="battery" icon="alert" title={t('Battery set to “Restricted”')} supporting={t('Under “Battery”, choose “Optimized” or “Unrestricted”.')} onPress={() => void openReminderSetting('battery')} />,
    );
  }
  if (maker) {
    rows.push(<ListRow key="maker" icon="settings" title={t('Maker’s battery saver')} supporting={t('Let the app start and run in the background.')} onPress={maker} />);
    if (!health.unrestricted) {
      rows.push(<ListRow key="unrestricted" icon="alert" title={t('Unrestricted battery')} supporting={t('Keeps the app ready to ring.')} onPress={() => void openReminderSetting('unrestricted')} />);
    }
  }
  if (rows.length === 0) return null;
  return (
    <Section title={t('Notifications on time')} info={ON_TIME_INFO}>
      {rows}
    </Section>
  );
}
