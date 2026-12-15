/**
 * "Instagram et Facebook": Meta's access token, tried by the server (the Instagram professional
 * account it reaches, an account looked up through it) before it is kept; with it, Instagram and
 * Facebook links are read through Meta's API. The token never comes back, only its last
 * characters, its account and its expiry. The phone's MetaSection.
 */
import { useState } from 'react';

import { around, t, tx } from '@unlease/core/i18n';
import { META_DEVELOPERS, type MetaSettings, type SettingsPatch } from '@unlease/core/sync/settings';
import { metaLine } from '@unlease/notes/services/admin';

import { setServerSettings } from '@shared/app/store/serverSettings';
import type { ServerConfig } from '@shared/app/store/settings';
import { showError, showSnack } from '@shared/app/store/ui';
import { saveServerSettings } from '@shared/app/sync/transport';
import { Button } from '@shared/ui/components/Button';
import { Confirm } from '@shared/ui/components/Dialog';
import { FormMessage } from '@shared/ui/components/FormMessage';
import { TextField } from '@shared/ui/components/TextField';
import { useForm } from '@shared/ui/components/useForm';
import { StatusRow } from '@shared/ui/features/settings/Section';
import styles from '@shared/ui/features/settings/settings.module.css';

/** The server's refusals that are the token's own, shown under its field; anything else on the whole form. */
const TOKEN_REFUSALS = new Set(['Invalid token', 'Token refused by Meta']);

export function MetaSection({ server, meta }: { server: ServerConfig; meta: MetaSettings }) {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const on = meta.tokenHint !== null;
  const line = metaLine(meta);
  const form = useForm({ token: token.trim() ? null : t('Paste an access token from Meta.') });

  /** Saves; the server's refusal of the token comes back on its form, anything else on a slip. */
  const save = async (patch: SettingsPatch, what: 'save' | 'remove', done: string): Promise<boolean> => {
    setBusy(what);
    try {
      setServerSettings(await saveServerSettings(server, patch));
      showSnack(done, undefined, { tone: 'success' });
      return true;
    } catch (failure) {
      const said = failure instanceof Error ? failure.message : tx('Setting refused');
      if (what === 'save') form.fail(TOKEN_REFUSALS.has(said) ? 'token' : null, t(said));
      else showError(t(said));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const saveToken = async (): Promise<boolean> => {
    if (!(await save({ meta: { token: token.trim() } }, 'save', on ? t('Token replaced') : t('Instagram and Facebook linked: their links are read through Meta.')))) return false;
    setToken('');
    form.reset();
    return true;
  };

  return (
    <>
      <StatusRow tone={line.tone} title={line.title} meta={line.meta}>
        {on ? (
          <Button kind="dangerText" small busy={busy === 'remove'} onClick={() => setConfirmRemove(true)}>
            {t('Remove the token')}
          </Button>
        ) : null}
      </StatusRow>

      <form className={styles.block} onSubmit={form.onSubmit(saveToken)} noValidate>
        <TextField
          label={on ? t('Replace the token') : t('Meta access token')}
          kind="secret"
          value={token}
          onChange={setToken}
          field={form.field('token')}
          help={<TokenHelp />}
          revealLabels={{ show: t('Show the token'), hide: t('Hide the token') }}
        />
        <FormMessage form={form} />
        <div className={styles.buttons}>
          <Button type="submit" icon="server" busy={form.busy} disabled={busy !== null && busy !== 'save'}>
            {t('Test and save')}
          </Button>
        </div>
      </form>

      <Confirm
        open={confirmRemove}
        title={t('Remove Meta’s token?')}
        message={t('Instagram and Facebook links are read from their pages again. Links already read keep what they hold.')}
        confirmLabel={t('Remove')}
        danger
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() => {
          setConfirmRemove(false);
          void save({ meta: null }, 'remove', t('Token removed'));
        }}
      />
    </>
  );
}

/** Where the token is made, the developers' site a link that opens beside the app. */
function TokenHelp() {
  const [before, after] = around(t('Made on {site}, for a system user of your Meta app (it never expires), with instagram_basic, pages_show_list and pages_read_engagement, your Page and its Instagram account assigned. It is checked, then kept on your server.'), 'site');
  return (
    <>
      {before}
      <a href={META_DEVELOPERS.url} target="_blank" rel="noopener noreferrer" className={styles.inlineLink}>
        {META_DEVELOPERS.name}
      </a>
      {after}
    </>
  );
}
