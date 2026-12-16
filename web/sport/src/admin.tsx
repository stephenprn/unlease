/**
 * Sport's sections kept on the server. The server's, in the Administration: Strava's application
 * (its Client ID and secret, tried at Strava before they are kept). Each person's own, from Réglages
 * (`personal`): their Strava account, linked through Strava's page (the browser leaves for it and
 * comes back here), read now, unlinked. The phone's `AdminScreen`.
 */
import { useEffect, useState } from 'react';

import { t, tx } from '@unlease/core/i18n';
import type { ServerSettings } from '@unlease/core/sync/settings';
import { STRAVA_APP_INFO, STRAVA_APP_SECTION, STRAVA_INFO, STRAVA_SECTION, stravaAppLine, stravaLine } from '@unlease/sport/services/admin';
import { STRAVA_API_SETTINGS } from '@unlease/sport/services/strava';
import { callbackDomain, STRAVA_BACK_PARAM } from '@unlease/sport/sync/strava';

import type { AdminSection } from '@shared/modules';
import { setServerSettings } from '@shared/app/store/serverSettings';
import type { ServerConfig } from '@shared/app/store/settings';
import { showError, showSnack } from '@shared/app/store/ui';
import { fetchServerSettings, saveServerSettings } from '@shared/app/sync/transport';
import { Button } from '@shared/ui/components/Button';
import { Confirm } from '@shared/ui/components/Dialog';
import { FormMessage } from '@shared/ui/components/FormMessage';
import { TextField } from '@shared/ui/components/TextField';
import { useForm } from '@shared/ui/components/useForm';
import { StatusRow } from '@shared/ui/features/settings/Section';
import styles from '@shared/ui/features/settings/settings.module.css';
import { connectStrava, disconnectStrava, importStrava } from './app/api';

const said = (failure: unknown): string => t(failure instanceof Error ? failure.message : tx('Setting refused'));

// ── the server's application ───────────────────────────────────────────────

function StravaAppSection({ server, settings }: { server: ServerConfig; settings: ServerSettings }) {
  const { clientId, secretHint } = settings.strava;
  const [id, setId] = useState<string | null>(null);
  const [secret, setSecret] = useState('');
  const [removing, setRemoving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const idValue = id ?? clientId;
  const form = useForm({
    clientId: /^[0-9]{1,20}$/.test(idValue.trim()) ? null : t('Enter the application’s Client ID: digits only.'),
    clientSecret: secret.trim() ? null : t('Paste the application’s Client Secret.'),
  });
  const line = stravaAppLine(settings);
  const domain = callbackDomain(server.url);

  const save = async (): Promise<boolean> => {
    try {
      setServerSettings(await saveServerSettings(server, { strava: { clientId: idValue.trim(), clientSecret: secret.trim() } }));
      showSnack(clientId ? t('Strava application saved') : t('Strava application saved: everyone can now connect their account in Sport’s settings.'), undefined, { tone: 'success' });
      setId(null);
      setSecret('');
      form.reset();
      return true;
    } catch (failure) {
      form.fail(null, said(failure));
      return false;
    }
  };

  const remove = async (): Promise<void> => {
    setRemoving(true);
    try {
      setServerSettings(await saveServerSettings(server, { strava: null }));
      showSnack(t('Strava application removed'), undefined, { tone: 'success' });
    } catch (failure) {
      showError(said(failure));
    } finally {
      setRemoving(false);
    }
  };

  return (
    <>
      <StatusRow tone={line.tone} title={line.title} meta={line.meta}>
        {clientId ? (
          <Button kind="dangerText" small busy={removing} onClick={() => setConfirmRemove(true)}>
            {t('Remove')}
          </Button>
        ) : null}
      </StatusRow>
      <form className={styles.block} onSubmit={form.onSubmit(save)} noValidate>
        <p className="t-body">
          {t('Create the application on {site}, with “Authorization Callback Domain” set to {domain}.', { site: STRAVA_API_SETTINGS.name, domain: domain || t('this server’s host') })}{' '}
          <a href={STRAVA_API_SETTINGS.url} target="_blank" rel="noreferrer noopener">
            {t('Open Strava’s API page')}
          </a>
        </p>
        <div className={styles.fields}>
          <TextField label={t('Client ID')} value={idValue} onChange={setId} field={form.field('clientId')} />
          <TextField
            label={secretHint ? t('Replace the Client Secret') : t('Client Secret')}
            kind="secret"
            value={secret}
            onChange={setSecret}
            field={form.field('clientSecret')}
            help={t('Kept on your server, never shown again.')}
            revealLabels={{ show: t('Show the secret'), hide: t('Hide the secret') }}
          />
        </div>
        <FormMessage form={form} />
        <div className={styles.buttons}>
          <Button type="submit" icon="server" busy={form.busy}>
            {t('Test and save')}
          </Button>
        </div>
      </form>
      <Confirm
        open={confirmRemove}
        title={t('Remove the Strava application?')}
        message={t('Nobody’s activities are read from Strava any more, and everyone will have to connect again with a new application. The sessions already imported stay.')}
        confirmLabel={t('Remove')}
        danger
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() => {
          setConfirmRemove(false);
          void remove();
        }}
      />
    </>
  );
}

// ── the person's own account ───────────────────────────────────────────────

/** This page's address, without what Strava's return added. */
function hereWithout(): string {
  const url = new URL(window.location.href);
  url.searchParams.delete(STRAVA_BACK_PARAM);
  return url.toString();
}

type Busy = 'connect' | 'import' | 'disconnect' | null;

function StravaSection({ server, settings }: { server: ServerConfig; settings: ServerSettings }) {
  const { clientId, athlete, refusedAt } = settings.strava;
  const [busy, setBusy] = useState<Busy>(null);
  const [confirmOut, setConfirmOut] = useState(false);
  const line = stravaLine(settings);

  // Back from Strava's page: say how it went, read the settings again, and tidy the address.
  useEffect(() => {
    const came = new URL(window.location.href).searchParams.get(STRAVA_BACK_PARAM);
    if (!came) return;
    window.history.replaceState(window.history.state, '', hereWithout());
    if (came === 'connected') showSnack(t('Strava connected: your activities are coming into Sport.'), undefined, { tone: 'success' });
    else showError(t('Strava was not connected.'));
    void fetchServerSettings(server).then(next => next && setServerSettings(next));
  }, [server]);

  const connect = async (): Promise<void> => {
    setBusy('connect');
    try {
      window.location.assign(await connectStrava(server, hereWithout()));
    } catch (failure) {
      showError(said(failure));
      setBusy(null);
    }
  };

  const importNow = async (): Promise<void> => {
    setBusy('import');
    try {
      const imported = await importStrava(server);
      showSnack(imported === 0 ? t('No new activity on Strava') : imported === 1 ? t('One activity imported') : t('{count} activities imported', { count: imported }), undefined, { tone: 'success' });
    } catch (failure) {
      showError(said(failure));
    } finally {
      const next = await fetchServerSettings(server).catch(() => null);
      if (next) setServerSettings(next);
      setBusy(null);
    }
  };

  const disconnect = async (): Promise<void> => {
    setBusy('disconnect');
    try {
      await disconnectStrava(server);
      const next = await fetchServerSettings(server);
      if (next) setServerSettings(next);
      showSnack(t('Strava disconnected'), undefined, { tone: 'success' });
    } catch (failure) {
      showError(said(failure));
    } finally {
      setBusy(null);
    }
  };

  const linked = athlete !== null;
  return (
    <>
      <StatusRow tone={line.tone} title={line.title} meta={line.meta} />
      {clientId ? (
        <div className={styles.block}>
          <div className={styles.buttons}>
            {!linked || refusedAt !== null ? (
              <Button icon="link" busy={busy === 'connect'} disabled={busy !== null} onClick={() => void connect()}>
                {linked ? t('Connect again') : t('Connect to Strava')}
              </Button>
            ) : (
              <Button kind="tonal" icon="refresh" busy={busy === 'import'} disabled={busy !== null} onClick={() => void importNow()}>
                {t('Import now')}
              </Button>
            )}
            {linked ? (
              <Button kind="dangerText" busy={busy === 'disconnect'} disabled={busy !== null} onClick={() => setConfirmOut(true)}>
                {t('Disconnect Strava')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      <Confirm
        open={confirmOut}
        title={t('Disconnect Strava?')}
        message={t('Sport stops reading your activities, and Strava forgets the link. The sessions already imported stay.')}
        confirmLabel={t('Disconnect Strava')}
        danger
        onCancel={() => setConfirmOut(false)}
        onConfirm={() => {
          setConfirmOut(false);
          void disconnect();
        }}
      />
    </>
  );
}

export const SPORT_ADMIN_SECTIONS: readonly AdminSection[] = [
  { id: STRAVA_SECTION, app: 'sport', title: () => t('Strava'), glyph: 'link', line: settings => stravaLine(settings), info: STRAVA_INFO, personal: true, Body: StravaSection },
  { id: STRAVA_APP_SECTION, app: 'sport', title: () => t('Strava application'), glyph: 'link', line: stravaAppLine, info: STRAVA_APP_INFO, Body: StravaAppSection },
];
