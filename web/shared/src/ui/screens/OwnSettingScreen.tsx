/**
 * One of the person's own settings kept on the server (`/<app>/settings/own/<id>`): their week and
 * holidays, their published calendar, their Immich library. Theirs alone and the same on all their
 * devices, so it is set from Réglages by anyone signed in, never from the Administration (the
 * server's, for everyone). The page is the Administration's: « how it works » first, then its sheet.
 */
import { useEffect, useState } from 'react';

import { t } from '@unlease/core/i18n';

import { selectServerSettings, setServerSettings, useServerSettingsStore } from '../../app/store/serverSettings';
import { selectServer, selectServerApps, useSettingsStore } from '../../app/store/settings';
import { fetchServerSettings } from '../../app/sync/transport';
import { Button } from '../components/Button';
import { OutlinedBox } from '../components/Outline';
import { ownSetting } from '../features/admin/places';
import { ImmichSection } from '../features/settings/ImmichSection';
import { StatusRow } from '../features/settings/Section';
import styles from '../features/settings/settings.module.css';
import { PageHead } from '../navigation/PageHead';
import { navigate, paths } from '../router';

export function OwnSettingScreen({ section }: { section: string }) {
  const on = useSettingsStore(selectServerApps);
  const server = useSettingsStore(selectServer);
  const settings = useServerSettingsStore(selectServerSettings);
  const place = ownSetting(section, on);
  const [unavailable, setUnavailable] = useState(false);
  const [asked, setAsked] = useState(0);
  // An address no setting of this app answers to: Réglages.
  useEffect(() => {
    if (!place) navigate(paths.settings, { replace: true });
  }, [place]);
  // Read again on the way in: another of the person's devices may have changed it.
  useEffect(() => {
    if (!server) return;
    let live = true;
    void fetchServerSettings(server).then(next => {
      if (!live) return;
      setUnavailable(!next);
      if (next) setServerSettings(next);
    });
    return () => {
      live = false;
    };
  }, [server, asked]);
  if (!place) return null;
  const Body = place.own?.Body;
  return (
    <div className={styles.page}>
      <PageHead title={place.title} info={place.info} />
      <section className={styles.section} aria-label={place.title} id={place.id}>
        <OutlinedBox kind="panel" lift="card" className={styles.card}>
          {!server ? (
            <div className={styles.block}>
              <p className="t-body">{t('This setting is kept on a server, for all your devices: this browser has none.')}</p>
            </div>
          ) : !settings ? (
            unavailable ? (
              <StatusRow tone="off" title={t('Server settings unavailable')} meta={t('The server isn’t answering for now.')}>
                <Button kind="text" small onClick={() => setAsked(count => count + 1)}>
                  {t('Try again')}
                </Button>
              </StatusRow>
            ) : (
              <p className={`${styles.help} t-meta`}>{t('Reading the server’s settings…')}</p>
            )
          ) : Body ? (
            <Body key={server.url} server={server} settings={settings} />
          ) : place.id === 'immich' ? (
            <ImmichSection key={server.url} server={server} immich={settings.immich} />
          ) : null}
        </OutlinedBox>
      </section>
    </div>
  );
}
