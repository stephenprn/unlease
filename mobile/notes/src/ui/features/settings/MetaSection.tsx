/**
 * "Instagram et Facebook": Meta's access token, tried by the server (the Instagram professional
 * account it reaches, an account looked up through it) before it is kept; with it, Instagram and
 * Facebook links are read through Meta's API. The token never comes back, only its last
 * characters, its account and its expiry. The web's MetaSection.
 */
import React, { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { around, t } from '@unlease/core/i18n';
import { META_DEVELOPERS, type SettingsPatch } from '@unlease/core/sync/settings';
import { metaLine } from '@unlease/notes/services/admin';
import type { AdminState } from '@shared/app/hooks/useAdmin';
import type { ServerConfig } from '@shared/app/store/settingsStore';
import { showSnack } from '@shared/app/store/uiStore';
import { saveServerSettings } from '@shared/app/sync/transport';
import { AppText, Button, FormMessage, TextField, useForm } from '@shared/ui/components';
import type { AdminOverlays } from '@shared/ui/features/admin/overlays';
import { StatusRow } from '@shared/ui/features/admin/StatusRow';
import { useTheme } from '@shared/ui/theme/ThemeProvider';

/** The server's refusals that are the token's own, shown under its field; anything else on the whole form. */
const TOKEN_REFUSALS = new Set(['Invalid token', 'Token refused by Meta']);

export function MetaSection({ server, admin, overlays }: { server: ServerConfig; admin: AdminState; overlays: AdminOverlays }) {
  const meta = admin.settings!.meta;
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const on = meta.tokenHint !== null;
  const form = useForm({ token: token.trim() ? null : t('Paste an access token from Meta.') }, { order: ['token'], sendOnDone: () => saveToken() });

  /** Saves; the server's refusal of the token comes back on its form, anything else on a slip. */
  async function save(patch: SettingsPatch, what: 'save' | 'remove', done: string): Promise<boolean> {
    setBusy(what);
    try {
      admin.setSettings(await saveServerSettings(server, patch));
      showSnack(done, undefined, { tone: 'success' });
      return true;
    } catch (failure) {
      const said = failure instanceof Error ? failure.message : 'Setting refused';
      if (what === 'save') form.fail(TOKEN_REFUSALS.has(said) ? 'token' : null, t(said));
      else showSnack(t(said), undefined, { tone: 'error' });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function saveToken(): Promise<boolean> {
    if (!(await save({ meta: { token: token.trim() } }, 'save', on ? t('Token replaced') : t('Instagram and Facebook linked: their links are read through Meta.')))) return false;
    setToken('');
    form.reset();
    return true;
  }

  return (
    <View>
      <StatusRow line={metaLine(meta)}>
        {on ? (
          <Button
            kind="dangerText"
            small
            label={t('Remove the token')}
            busy={busy === 'remove'}
            disabled={busy !== null}
            onPress={() =>
              overlays.ask({
                title: t('Remove Meta’s token?'),
                message: t('Instagram and Facebook links are read from their pages again. Links already read keep what they hold.'),
                confirmLabel: t('Remove'),
                danger: true,
                run: () => void save({ meta: null }, 'remove', t('Token removed')),
              })
            }
          />
        ) : null}
      </StatusRow>
      <View style={styles.fields}>
        <TextField
          label={on ? t('Replace the token') : t('Meta access token')}
          kind="secret"
          value={token}
          onChangeText={setToken}
          field={form.field('token')}
          help={<TokenHelp />}
          revealLabels={{ show: t('Show the token'), hide: t('Hide the token') }}
        />
        <FormMessage message={form.message} />
        <View style={styles.row}>
          <Button label={t('Test and save')} icon="server" busy={form.busy} disabled={busy !== null && busy !== 'save'} onPress={() => void form.submit(saveToken)} />
        </View>
      </View>
    </View>
  );
}

/** Where the token is made, the developers' site a link that opens in the browser (nested in the field's help line). */
function TokenHelp() {
  const theme = useTheme();
  const [before, after] = around(
    t('Made on {site}, for a system user of your Meta app (it never expires), with instagram_basic, pages_show_list and pages_read_engagement, your Page and its Instagram account assigned. It is checked, then kept on your server.'),
    'site',
  );
  return (
    <>
      {before}
      <AppText variant="metaStrong" color={theme.color.link} accessibilityRole="link" onPress={() => void Linking.openURL(META_DEVELOPERS.url)}>
        {META_DEVELOPERS.name}
      </AppText>
      {after}
    </>
  );
}

const styles = StyleSheet.create({
  fields: { gap: 14, paddingHorizontal: 16, paddingBottom: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
});
