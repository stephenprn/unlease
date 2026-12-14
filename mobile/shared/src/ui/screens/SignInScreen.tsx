/**
 * Signed out, or a session that ended (a password changed elsewhere, an admin's reset, this phone
 * signed out from another device): the app's brand and who you are, as the welcome draws them, over
 * every screen (the web's `SignInScreen`). The same person signing in again finds what they had not
 * sent yet; another person, an app emptied of the last one's records (`app/owner`). A temporary
 * password is replaced here before the app opens. Back leaves the app: nothing under it is shown.
 * « Un autre serveur » asks first, then empties what this phone holds of this one (`leaveServer`).
 */
import React, { useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { APPS, type AppId } from '@unlease/core/apps';
import { LOCALE_NAMES, t } from '@unlease/core/i18n';
import { ACCOUNT_WORDS } from '@unlease/core/services/accounts';
import { leaveServer } from '@shared/app/owner';
import { selectLocale, selectServer, setInterfaceLocale, useSettingsStore } from '@shared/app/store/settingsStore';
import { startSync } from '@shared/app/sync/syncManager';

import { AppText, Button, Dialog, EdgeScrollView, Ground } from '../components';
import { SignIn } from '../features/accounts/SignIn';
import { BrandMark } from '../icons/BrandMark';
import { useThemedStyles } from '../theme/ThemeProvider';
import type { Theme } from '../theme/theme';

export function SignInScreen({ app, onAnotherServer }: { app: AppId; onAnotherServer: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const server = useSettingsStore(selectServer);
  const locale = useSettingsStore(selectLocale);
  const other = locale === 'fr' ? 'en' : 'fr';
  const [leaving, setLeaving] = useState(false);

  // Nothing under it to go back to: Back leaves the app.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => subscription.remove();
  }, []);

  if (!server) return null;
  // Signed in with a password someone else chose: it is replaced first.
  const choosing = server.token !== '' && server.account?.mustChangePassword === true;
  const remembered = server.token === '' ? (server.account ?? null) : null;
  return (
    <KeyboardAvoidingView behavior="padding" style={[StyleSheet.absoluteFill, styles.screen]}>
      <Ground />
      <EdgeScrollView style={{ marginTop: insets.top }} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
        <View style={styles.language}>
          <Button kind="text" icon="globe" label={LOCALE_NAMES[other]} onPress={() => setInterfaceLocale(other)} />
        </View>
        <View style={styles.brand}>
          <BrandMark app={app} size={72} />
          <AppText variant="display">{APPS[app].name}</AppText>
          <AppText variant="body" style={styles.tagline}>
            {remembered ? ACCOUNT_WORDS.ended : server.url.replace(/^https?:\/\//, '')}
          </AppText>
        </View>
        <SignIn
          url={server.url}
          remembered={remembered}
          choosing={choosing}
          onDone={() => startSync()}
          foot={
            choosing ? null : (
              <Button
                kind="text"
                small
                icon="server"
                label={t('Another server')}
                onPress={() => setLeaving(true)}
                style={styles.centered}
              />
            )
          }
        />
      </EdgeScrollView>
      {/* Drawn in place, over the screen: what this phone holds of this server goes before the first run shows again. */}
      <Dialog
        visible={leaving}
        title={t('Leave this server?')}
        message={t('What this phone holds of this server goes, unsent changes included. Nothing changes on the server.')}
        confirmLabel={t('Leave')}
        danger
        onCancel={() => setLeaving(false)}
        onConfirm={() => {
          setLeaving(false);
          leaveServer();
          onAnotherServer();
        }}
      />
    </KeyboardAvoidingView>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    // Over every screen, as the app-off screen lies.
    screen: { backgroundColor: theme.color.wall },
    content: { paddingHorizontal: 24, paddingTop: 8, gap: 24, alignItems: 'center' },
    language: { alignSelf: 'flex-end', marginRight: -12 },
    brand: { alignItems: 'center', gap: 8 },
    tagline: { textAlign: 'center', color: theme.color.inkMuted, maxWidth: 320 },
    centered: { alignSelf: 'center' },
  });
