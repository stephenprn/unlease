/**
 * Radar's part of the Réglages: « Actualité », the hour a subject's news rings when it has none of
 * its own, for every device (a record the server reads too: it searches a little before it), in the
 * zone of the device that sets it. Applies at once. What rings on a phone is set on that phone.
 */
import { useState } from 'react';

import { APPS } from '@unlease/core/apps';
import { t } from '@unlease/core/i18n';
import { HALF_HOURS } from '@unlease/radar/services/days';
import { RADAR_SETTINGS_SECTION } from '@unlease/radar/services/settingsPlaces';

import { Icon } from '@shared/ui/components/Icon';
import { IconButton } from '@shared/ui/components/IconButton';
import { Section } from '@shared/ui/features/settings/Section';
import settings from '@shared/ui/features/settings/settings.module.css';
import type { SettingsSection } from '@shared/modules';
import { setDefaultHour } from '../../../app/store/actions';
import { useRadarStore } from '../../../app/store/library';
import styles from '../../radar.module.css';

function HourStepper({ hour, onChange }: { hour: string; onChange: (hour: string) => void }) {
  const [from, setFrom] = useState<'earlier' | 'later' | null>(null);
  const at = Math.max(0, HALF_HOURS.indexOf(hour));
  const step = (by: number): void => {
    setFrom(by < 0 ? 'earlier' : 'later');
    onChange(HALF_HOURS[(at + by + HALF_HOURS.length) % HALF_HOURS.length]!);
  };
  return (
    <div className={styles.stepper} role="group" aria-label={t('Notification hour')}>
      <IconButton icon="minus" label={t('Half an hour earlier')} shape={1} onClick={() => step(-1)} />
      <span className={`${styles.stepperValue} t-label`} aria-live="polite">
        <Icon name="bell" size={20} />
        <span key={hour} data-from={from ?? undefined} className="tabular">
          {t('At {hour}', { hour })}
        </span>
      </span>
      <IconButton icon="plus" label={t('Half an hour later')} shape={2} onClick={() => step(1)} />
    </div>
  );
}

function NewsSection() {
  const hour = useRadarStore(state => state.settings.notifyAt);
  return (
    <Section title={t('News')} id={RADAR_SETTINGS_SECTION}>
      <div className={settings.block}>
        <p className="t-meta-strong">{t('Notification hour')}</p>
        <HourStepper hour={hour} onChange={setDefaultHour} />
        <p className={`${styles.settingsHelp} t-meta`}>{t('When a subject’s news rings, unless it has its own hour. Claude searches a little before; a quiet day rings nothing.')}</p>
      </div>
      <p className={`${settings.help} t-meta`}>{t('Notifications ring on the phones with {app} for Android.', { app: APPS.radar.name })}</p>
    </Section>
  );
}

export const RADAR_SETTINGS: readonly SettingsSection[] = [{ id: 'radar-news', Body: NewsSection }];
