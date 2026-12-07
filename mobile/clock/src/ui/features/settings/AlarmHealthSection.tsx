/**
 * « Pour que les alarmes sonnent », in Réglages: what keeps this phone's alarms from ringing as they
 * should, each with the page that fixes it (`openFix`): the notifications turned off, exact alarms
 * refused, the ringing screen refused over the lock screen (Android 14), the alarm volume off or low,
 * the battery « Restreinte ». Shown only while something does, and only on a phone that rings them.
 */
import React from 'react';

import { t, tx } from '@unlease/core/i18n';
import { useAlarmHealth } from '@app/hooks/useAlarmHealth';
import { later } from '@app/later';
import { openFix } from '@platform/alarmEngine';

import { ListRow } from '@shared/ui/components';
import { Section } from '@shared/ui/features/settings/Section';

/** What each row costs, in the section's info card: the rows say only the state and what to allow. */
const HEALTH_INFO = tx('Without these, an alarm may ring late, unheard, or without its ringing screen, Snooze and Stop. A restricted battery still lets alarms ring: only the notices and the sync wait. Each row opens the page that fixes it.');

/** Under a third of its most, an alarm may not wake anyone. */
const LOW_VOLUME = 1 / 3;

export function AlarmHealthSection({ wanted }: { wanted: boolean }) {
  const health = useAlarmHealth();
  if (!wanted || !health) return null;
  const fix = (what: Parameters<typeof openFix>[0]) => () => later(openFix(what));
  const rows: React.ReactNode[] = [];
  if (!health.notifications) {
    rows.push(<ListRow key="notifications" icon="bellOff" title={t('Notifications turned off')} supporting={t('Allow them in Android’s settings.')} onPress={fix('notifications')} />);
  }
  if (health.alarmsMuted) {
    rows.push(<ListRow key="dnd" icon="bellOff" title={t('Do Not Disturb silences alarms')} supporting={t('Allow alarms in it.')} onPress={fix('doNotDisturb')} />);
  }
  if (health.notifications && !health.ringingChannel) {
    rows.push(<ListRow key="channel" icon="bellOff" title={t('“Alarms ringing” turned down')} supporting={t('Let them pop up on screen.')} onPress={fix('ringingChannel')} />);
  }
  if (!health.exactAlarms) {
    rows.push(<ListRow key="exact" icon="clock" title={t('Alarms may ring late')} supporting={t('Allow “Alarms & reminders”.')} onPress={fix('exactAlarms')} />);
  }
  if (!health.fullScreen) {
    rows.push(<ListRow key="fullScreen" icon="alert" title={t('The ringing screen can’t show')} supporting={t('Allow full-screen notifications.')} onPress={fix('fullScreen')} />);
  }
  if (health.maxVolume > 0 && health.volume === 0) {
    rows.push(<ListRow key="volume" icon="bellOff" title={t('The alarm volume is off')} supporting={t('Set the volume you want to wake to.')} onPress={fix('volume')} />);
  } else if (health.maxVolume > 0 && health.volume / health.maxVolume < LOW_VOLUME) {
    rows.push(<ListRow key="volume" icon="bell" title={t('The alarm volume is low')} supporting={t('Raise the alarm volume.')} onPress={fix('volume')} />);
  }
  if (health.backgroundRestricted) {
    rows.push(
      <ListRow key="battery" icon="alert" title={t('Battery set to “Restricted”')} supporting={t('Under “Battery”, choose “Optimized” or “Unrestricted”.')} onPress={fix('battery')} />,
    );
  }
  if (rows.length === 0) return null;
  return (
    <Section title={t('So that your alarms ring')} info={HEALTH_INFO}>
      {rows}
    </Section>
  );
}
