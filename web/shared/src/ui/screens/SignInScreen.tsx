/**
 * Signed out, or a session that ended (a password changed elsewhere, an admin's reset, this device
 * signed out from another): the app's brand and who you are, on the first run's sheet. The same
 * person signing in again finds what they had not sent yet; another person, a browser emptied of the
 * last one's records (`app/boot`). A temporary password is replaced here before the app opens.
 */
import { useState } from 'react';

import { APPS } from '@unlease/core/apps';
import { LOCALE_NAMES, t } from '@unlease/core/i18n';
import { ACCOUNT_WORDS } from '@unlease/core/services/accounts';

import { leaveServer } from '../../app/boot';
import { selectLocale, selectServer, setInterfaceLocale, useSettingsStore } from '../../app/store/settings';
import { startSync } from '../../app/sync/loop';
import { theApp } from '../../modules';
import { BrandMark } from '../components/BrandMark';
import { Button } from '../components/Button';
import { Confirm } from '../components/Dialog';
import { OutlineLift, useOutline } from '../components/Outline';
import { SignIn } from '../features/accounts/SignIn';
import styles from './screens.module.css';

export function SignInScreen() {
  const server = useSettingsStore(selectServer);
  const locale = useSettingsStore(selectLocale);
  const other = locale === 'fr' ? 'en' : 'fr';
  const { ref, vars } = useOutline<HTMLDivElement>('dialog');
  const [leaving, setLeaving] = useState(false);
  if (!server) return null;
  // Signed in with a password someone else chose: it is replaced first.
  const choosing = server.token !== '' && server.account?.mustChangePassword === true;
  const remembered = server.token === '' ? (server.account ?? null) : null;
  return (
    <main className={styles.setup}>
      <div className={styles.setupLanguage}>
        <Button kind="text" icon="globe" lang={other} onClick={() => setInterfaceLocale(other)}>
          {LOCALE_NAMES[other]}
        </Button>
      </div>
      <div className={styles.setupColumn}>
        <div className={styles.setupBrand}>
          <span className={styles.setupMark}>
            <BrandMark app={theApp().id} size={72} />
          </span>
          <h1 className="t-display">{APPS[theApp().id].name}</h1>
          <p className={`${styles.tagline} t-body`}>{remembered ? ACCOUNT_WORDS.ended : server.url.replace(/^https?:\/\//, '')}</p>
        </div>
        <OutlineLift lift="raised" className={styles.setupLift}>
          <div ref={ref} style={vars} className={`${styles.setupForm} paper`}>
            <SignIn
              url={server.url}
              remembered={remembered}
              choosing={choosing}
              onDone={() => startSync()}
              foot={
                choosing ? null : (
                  <div className={styles.setupLocal}>
                    <Button kind="text" small icon="server" onClick={() => setLeaving(true)}>
                      {t('Another server')}
                    </Button>
                  </div>
                )
              }
            />
          </div>
        </OutlineLift>
      </div>
      <Confirm
        open={leaving}
        title={t('Leave this server?')}
        message={t('What this browser holds of this server goes, unsent changes included. Nothing changes on the server.')}
        confirmLabel={t('Leave')}
        danger
        onCancel={() => setLeaving(false)}
        onConfirm={() => {
          setLeaving(false);
          void leaveServer();
        }}
      />
    </main>
  );
}
