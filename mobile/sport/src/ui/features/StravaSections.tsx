/**
 * Sport's sections kept on the server, the web's `admin.tsx`. The server's, in the Administration:
 * Strava's application (its Client ID and secret, tried at Strava before they are kept). Each
 * person's own, from Réglages (« Sur tous vos appareils »): their Strava account, linked through
 * Strava's page in the browser, which comes back to this app's `settings/own/sport-strava` with
 * `?strava=connected|refused`; read now; unlinked.
 */
import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { t } from '@unlease/core/i18n';
import { STRAVA_BACK_PARAM, callbackDomain } from '@unlease/sport/sync/strava';
import { STRAVA_API_SETTINGS } from '@unlease/sport/services/strava';
import { stravaAppLine, stravaLine } from '@unlease/sport/services/admin';
import { connectStrava, disconnectStrava, importStrava } from '@app/strava';
import type { AdminState } from '@shared/app/hooks/useAdmin';
import type { ServerConfig } from '@shared/app/store/settingsStore';
import { showSnack } from '@shared/app/store/uiStore';
import { saveServerSettings } from '@shared/app/sync/transport';
import { AppText, Button, FormMessage, TextField, useForm } from '@shared/ui/components';
import type { AdminOverlays } from '@shared/ui/features/admin/overlays';
import { StatusRow } from '@shared/ui/features/admin/StatusRow';
import { useTheme } from '@shared/ui/theme/ThemeProvider';

import type { RootStackParamList } from '../navigation/types';

/** A failure in the server's words (already translated on the way in), else a refusal. */
const said = (failure: unknown): string => (failure instanceof Error ? t(failure.message) : t('Setting refused'));

interface SectionProps {
  readonly server: ServerConfig;
  readonly admin: AdminState;
  readonly overlays: AdminOverlays;
}

// ── the server's application ───────────────────────────────────────────────

export function StravaAppSection({ server, admin, overlays }: SectionProps) {
  const theme = useTheme();
  const { clientId, secretHint } = admin.settings!.strava;
  const [id, setId] = useState<string | null>(null);
  const [secret, setSecret] = useState('');
  const [removing, setRemoving] = useState(false);
  const idValue = id ?? clientId;
  const form = useForm(
    {
      clientId: /^[0-9]{1,20}$/.test(idValue.trim()) ? null : t('Enter the application’s Client ID: digits only.'),
      clientSecret: secret.trim() ? null : t('Paste the application’s Client Secret.'),
    },
    { order: ['clientId', 'clientSecret'], sendOnDone: () => save() },
  );
  const domain = callbackDomain(server.url);

  async function save(): Promise<boolean> {
    try {
      admin.setSettings(await saveServerSettings(server, { strava: { clientId: idValue.trim(), clientSecret: secret.trim() } }));
    } catch (failure) {
      form.fail(null, said(failure));
      return false;
    }
    showSnack(clientId ? t('Strava application saved') : t('Strava application saved: everyone can now connect their account in Sport’s settings.'), undefined, { tone: 'success' });
    setId(null);
    setSecret('');
    form.reset();
    return true;
  }

  async function remove(): Promise<void> {
    setRemoving(true);
    try {
      admin.setSettings(await saveServerSettings(server, { strava: null }));
      showSnack(t('Strava application removed'), undefined, { tone: 'success' });
    } catch (failure) {
      showSnack(said(failure), undefined, { tone: 'error' });
    } finally {
      setRemoving(false);
    }
  }

  return (
    <View>
      <StatusRow line={stravaAppLine(admin.settings!)}>
        {clientId ? (
          <Button
            kind="dangerText"
            small
            label={t('Remove')}
            busy={removing}
            disabled={removing}
            onPress={() =>
              overlays.ask({
                title: t('Remove the Strava application?'),
                message: t('Nobody’s activities are read from Strava any more, and everyone will have to connect again with a new application. The sessions already imported stay.'),
                confirmLabel: t('Remove'),
                danger: true,
                run: () => void remove(),
              })
            }
          />
        ) : null}
      </StatusRow>
      <View style={styles.fields}>
        <AppText variant="body">
          {t('Create the application on {site}, with “Authorization Callback Domain” set to {domain}.', { site: STRAVA_API_SETTINGS.name, domain: domain || t('this server’s host') })}{' '}
          <AppText variant="bodyStrong" color={theme.color.link} accessibilityRole="link" onPress={() => void Linking.openURL(STRAVA_API_SETTINGS.url).catch(() => undefined)}>
            {t('Open Strava’s API page')}
          </AppText>
        </AppText>
        <TextField label={t('Client ID')} kind="number" value={idValue} onChangeText={setId} field={form.field('clientId')} />
        <TextField
          label={secretHint ? t('Replace the Client Secret') : t('Client Secret')}
          kind="secret"
          value={secret}
          onChangeText={setSecret}
          field={form.field('clientSecret')}
          help={t('Kept on your server, never shown again.')}
          revealLabels={{ show: t('Show the secret'), hide: t('Hide the secret') }}
        />
        <FormMessage message={form.message} />
        <View style={styles.row}>
          <Button label={t('Test and save')} icon="server" busy={form.busy} disabled={removing} onPress={() => void form.submit(save)} />
        </View>
      </View>
    </View>
  );
}

// ── the person's own account ───────────────────────────────────────────────

type Busy = 'connect' | 'import' | 'disconnect' | null;

export function StravaSection({ server, admin, overlays }: SectionProps) {
  const { clientId, athlete, refusedAt } = admin.settings!.strava;
  const [busy, setBusy] = useState<Busy>(null);
  const route = useRoute<RouteProp<RootStackParamList, 'OwnSetting'>>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, 'OwnSetting'>>();
  const came = route.params?.[STRAVA_BACK_PARAM];
  const { reload } = admin;

  // Back from Strava's page (the browser opened this app's link): say how it went, once. Coming back to
  // the app any other way, the screen reads the server's settings again by itself (`useAdmin`).
  useEffect(() => {
    if (!came) return;
    navigation.setParams({ [STRAVA_BACK_PARAM]: undefined });
    if (came === 'connected') showSnack(t('Strava connected: your activities are coming into Sport.'), undefined, { tone: 'success' });
    else showSnack(t('Strava was not connected.'), undefined, { tone: 'error' });
    reload();
  }, [came, navigation, reload]);

  const connect = async (): Promise<void> => {
    setBusy('connect');
    try {
      await Linking.openURL(await connectStrava(server));
    } catch (failure) {
      showSnack(said(failure), undefined, { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const importNow = async (): Promise<void> => {
    setBusy('import');
    try {
      const imported = await importStrava(server);
      showSnack(imported === 0 ? t('No new activity on Strava') : imported === 1 ? t('One activity imported') : t('{count} activities imported', { count: imported }), undefined, { tone: 'success' });
    } catch (failure) {
      showSnack(said(failure), undefined, { tone: 'error' });
    } finally {
      reload();
      setBusy(null);
    }
  };

  const disconnect = async (): Promise<void> => {
    setBusy('disconnect');
    try {
      await disconnectStrava(server);
      showSnack(t('Strava disconnected'), undefined, { tone: 'success' });
    } catch (failure) {
      showSnack(said(failure), undefined, { tone: 'error' });
    } finally {
      reload();
      setBusy(null);
    }
  };

  const linked = athlete !== null;
  return (
    <View>
      <StatusRow line={stravaLine(admin.settings!)} />
      {clientId ? (
        <View style={[styles.fields, styles.row]}>
          {!linked || refusedAt !== null ? (
            <Button label={linked ? t('Connect again') : t('Connect to Strava')} icon="link" busy={busy === 'connect'} disabled={busy !== null} onPress={() => void connect()} />
          ) : (
            <Button label={t('Import now')} kind="tonal" icon="refresh" busy={busy === 'import'} disabled={busy !== null} onPress={() => void importNow()} />
          )}
          {linked ? (
            <Button
              label={t('Disconnect Strava')}
              kind="dangerText"
              busy={busy === 'disconnect'}
              disabled={busy !== null}
              onPress={() =>
                overlays.ask({
                  title: t('Disconnect Strava?'),
                  message: t('Sport stops reading your activities, and Strava forgets the link. The sessions already imported stay.'),
                  confirmLabel: t('Disconnect Strava'),
                  danger: true,
                  run: () => void disconnect(),
                })
              }
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { gap: 14, paddingHorizontal: 16, paddingBottom: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
});
