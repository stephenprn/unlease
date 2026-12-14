/**
 * One of the person's own settings kept on the server (the web's `/<app>/settings/own/<id>`): their
 * week and holidays, their published calendar, the calendar they share, their Immich library. Theirs
 * alone and the same on all their devices, so it is opened from Réglages (« Sur tous vos appareils »)
 * by anyone signed in, never from the Administration (the server's, for everyone). The screen is the
 * Administration's section screen: « how it works » behind the bar's « i », then its sheet.
 */
import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

import type { AppId } from '@unlease/core/apps';
import { t } from '@unlease/core/i18n';
import { useAdmin } from '@shared/app/hooks/useAdmin';
import { selectSignedServer, useSettingsStore } from '@shared/app/store/settingsStore';

import { AppText, Dialog, EdgeScrollView, Ground, ListRow, TopBar } from '../components';
import type { AdminOverlays, Confirmation } from '../features/admin/overlays';
import { ownSetting } from '../features/admin/ownSettings';
import { InfoBubble, InfoButton, useInfoBubble } from '../features/settings/InfoBubble';
import { Section } from '../features/settings/Section';
import { useThemedStyles } from '../theme/ThemeProvider';
import type { Theme } from '../theme/theme';
import type { AppAdminSection } from './AdminScreen';

export interface OwnSettingScreenProps {
  /** The app this phone is. */
  readonly app: AppId;
  /** The setting's address (`OWN_SETTINGS`); one this app has none of sends back to Réglages (`onLost`). */
  readonly section: string | null;
  readonly onBack: () => void;
  /** No setting of that name here (an address mistyped): Réglages, in this screen's place. */
  readonly onLost: () => void;
  /** The app's own sections: those marked `personal` are its own settings. */
  readonly appSections?: readonly AppAdminSection[];
}

export function OwnSettingScreen({ app, section, onBack, onLost, appSections }: OwnSettingScreenProps) {
  const styles = useThemedStyles(makeStyles);
  const server = useSettingsStore(selectSignedServer);
  const focused = useIsFocused();
  // The settings alone: the server's live status is its admins'.
  const admin = useAdmin(server, focused, { status: false });
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const bubble = useInfoBubble();
  const place = section ? ownSetting(app, section, appSections) : null;
  const lost = place === null;
  // Sent once, whatever draws the screen again before the navigator has taken it away.
  const left = useRef(false);
  useEffect(() => {
    if (!lost || left.current) return;
    left.current = true;
    onLost();
  }, [lost, onLost]);
  if (!place) return null;

  // A person's own setting restores nothing and opens no snapshot: only its confirmations are asked here.
  const overlays: AdminOverlays = { ask: setConfirmation, openSnapshot: () => undefined, restore: () => undefined };
  const unavailable = <ListRow icon="info" title={t('Server settings unavailable')} supporting={admin.unavailable ? t('The server isn’t answering for now.') : t('Reading the server’s settings…')} onPress={admin.reload} />;

  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={place.title} onBack={onBack} actions={place.info ? <InfoButton open={bubble.open} label={bubble.open ? t('Hide the explanation') : t('How it works')} onPress={bubble.toggle} /> : undefined} />
      {/* The app is edge to edge: without this the lower fields (Immich's key) stay under the keyboard. */}
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <EdgeScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {place.info && bubble.open ? <InfoBubble text={t(place.info)} /> : null}
          <Section>
            {!server ? (
              <View style={styles.block}>
                <AppText variant="body">{t('This setting is kept on a server, for all your devices: this phone has none.')}</AppText>
              </View>
            ) : admin.settings ? (
              place.render({ server, admin, overlays, unavailable })
            ) : (
              unavailable
            )}
          </Section>
        </EdgeScrollView>
      </KeyboardAvoidingView>

      <Dialog
        visible={confirmation !== null}
        title={confirmation?.title ?? ''}
        message={confirmation?.message}
        confirmLabel={confirmation?.confirmLabel ?? ''}
        danger={confirmation?.danger}
        onCancel={() => setConfirmation(null)}
        onConfirm={() => {
          const run = confirmation?.run;
          setConfirmation(null);
          run?.();
        }}
      />
    </View>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    fill: { flex: 1 },
    content: { padding: 12, paddingBottom: 48, gap: 20 },
    // On the panel's column (16 in), as a section's fields.
    block: { paddingHorizontal: 16, paddingVertical: 12 },
  });
