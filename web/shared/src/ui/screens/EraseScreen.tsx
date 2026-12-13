/**
 * « Effacer des données », Réglages' page (`/<app>/settings/erase`, the phone's `EraseScreen`;
 * `core/services/erase`): the app's parts, each ticked with how many things it holds (all of them
 * at first: the person unticks what they keep), a backup to S3 first when the server has one, then
 * the server's token typed again and the word typed in capitals, and one danger button counting what
 * goes. Pressed with a problem, it says it under its field; the server refusing the token says it
 * under the token. Then: what waits here is sent, the backup runs and must succeed, the tombstones go
 * in one batch, and the app opens on its home with a slip counting them.
 */
import { useState } from 'react';

import { APPS } from '@unlease/core/apps';
import { t } from '@unlease/core/i18n';
import { formatMoment } from '@unlease/core/services/admin';
import {
  ERASE_PROGRESS,
  eraseAction,
  eraseBackupWords,
  eraseDefaults,
  eraseLead,
  erasedMessage,
  erasePartsProblem,
  eraseTokenProblem,
  eraseTotal,
  eraseWord,
  eraseWordProblem,
  type EraseProgress,
} from '@unlease/core/services/erase';
import { connectFailureField, setupFieldHelp } from '@unlease/core/services/setup';
import { accountProblem } from '@unlease/core/services/accounts';
import type { AdminStatus } from '@unlease/core/sync/admin';
import type { GlyphName } from '@unlease/design/glyphs';

import { useMinute } from '../../app/hooks/useMinute';
import { purging, useRecordsRevision } from '../../app/store/records';
import { selectServerSettings, useServerSettingsStore } from '../../app/store/serverSettings';
import { selectServer, useAdminShown, useSettingsStore, type ServerConfig } from '../../app/store/settings';
import { showSnack } from '../../app/store/ui';
import { flushNow, requestSync } from '../../app/sync/loop';
import { checkPassword } from '../../app/accounts';
import { resetsByAccount } from '../../app/lock';
import { checkServer, fetchAdminStatus, startBackup, SyncError } from '../../app/sync/transport';
import { theApp } from '../../modules';
import { Button } from '../components/Button';
import { CheckMark, SwitchMark } from '../components/Checkbox';
import { EmptyLine } from '../components/EmptyLine';
import { FormMessage } from '../components/FormMessage';
import { Icon } from '../components/Icon';
import { TextField } from '../components/TextField';
import { useForm } from '../components/useForm';
import { Section, StatusRow } from '../features/settings/Section';
import { useAdmin } from '../features/settings/useAdmin';
import styles from '../features/settings/settings.module.css';
import { PageHead } from '../navigation/PageHead';
import { navigate, paths } from '../router';
import screens from './screens.module.css';

const wait = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

/** How long a backup may take before the erase gives up waiting (a first one sends every photo). */
const BACKUP_WAIT_MS = 30 * 60_000;

/** A backup to S3 now, waited for: null once it succeeded, else why not (nothing is erased then). */
async function backupFirst(server: ServerConfig): Promise<string | null> {
  const asked = Date.now();
  let status: AdminStatus | null;
  try {
    status = await startBackup(server);
    while (status?.backup.running) {
      if (Date.now() - asked > BACKUP_WAIT_MS) return t('The backup is taking too long: nothing was erased. Try again once it is done.');
      await wait(2_000);
      status = (await fetchAdminStatus(server)) ?? status;
    }
  } catch (failure) {
    return t('The backup could not start: {problem}. Nothing was erased.', { problem: failure instanceof Error ? t(failure.message) : t('Server unreachable') });
  }
  const last = status?.backup.last ?? null;
  if (last && last.ok && (last.finishedAt ?? 0) >= asked) return null;
  return t('The backup failed: {problem}. Nothing was erased.', { problem: last?.error ? t(last.error) : t('unknown reason') });
}

export function EraseScreen() {
  const app = theApp();
  const erase = app.erase;
  const name = APPS[app.id].name;
  const server = useSettingsStore(selectServer);
  const settings = useServerSettingsStore(selectServerSettings);
  const admin = useAdmin(server);
  const adminShown = useAdminShown();
  const now = useMinute();
  // The parts' counts, read again at every write (a sync may bring more).
  useRecordsRevision();
  const parts = erase?.parts() ?? [];
  const [ticked, setTicked] = useState<ReadonlySet<string> | null>(null);
  const chosen = ticked ?? eraseDefaults(parts);
  const [token, setToken] = useState('');
  const [word, setWord] = useState('');
  const [backup, setBackup] = useState(true);
  const [stage, setStage] = useState<EraseProgress | null>(null);
  const connected = server !== null;
  // A backup first is an admin's to run: a member's erase goes without it.
  const configured = settings?.backup.configured === true && adminShown;
  // Signed in, the person's own password confirms; a browser holding the server key types the key again.
  const byAccount = resetsByAccount();
  const total = eraseTotal(parts, chosen);
  const form = useForm({ token: connected ? (byAccount ? accountProblem('password', token) : eraseTokenProblem(token)) : null, word: eraseWordProblem(word) });

  if (!erase) {
    return (
      <div className={styles.page}>
        <PageHead title={t('Erase data')} />
        <Section label={t('Erase data')}>
          <div className={styles.block}>
            <EmptyLine size="body" text={t('This app has nothing to erase.')} />
          </div>
        </Section>
      </div>
    );
  }

  const toggle = (id: string): void => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setTicked(next);
  };

  const run = async (): Promise<boolean> => {
    const problem = erasePartsProblem(parts, chosen);
    if (problem) {
      form.fail(null, problem);
      return false;
    }
    try {
      if (server) {
        setStage('checking');
        try {
          if (byAccount) {
            if (!(await checkPassword(server, token))) {
              form.fail('token', t('This is not your password'));
              return false;
            }
          } else await checkServer({ url: server.url, token: token.trim() });
        } catch (failure) {
          const message = failure instanceof Error ? t(failure.message) : t('Server unreachable');
          if (failure instanceof SyncError && connectFailureField(failure.kind, failure.status) === 'token') form.fail('token', message);
          else form.fail(null, t('{problem}: nothing was erased.', { problem: message }));
          return false;
        }
        // What waits on this device goes first, so the server holds everything the tombstones cover.
        setStage('syncing');
        await flushNow();
        if (configured && backup) {
          setStage('backup');
          const failed = await backupFirst(server);
          if (failed) {
            form.fail(null, failed);
            return false;
          }
        }
      }
      setStage('erasing');
      // What other people shared with this one is never erased from here (`purging`).
      const count = purging(() => erase.run(chosen));
      requestSync();
      showSnack(erasedMessage(count), undefined, { tone: 'success' });
      navigate(paths.home);
      return true;
    } finally {
      setStage(null);
    }
  };

  const backupWords = eraseBackupWords(configured, admin.status?.backup.lastSuccessAt ?? null, at => formatMoment(at, now));

  return (
    <div className={styles.page}>
      <PageHead title={t('Erase data')} />
      <p className={`${screens.eraseLead} t-body`}>{eraseLead(name, connected)}</p>

      <Section title={t('What will be erased')}>
        {parts.map(part => {
          const empty = part.count === 0;
          const on = !empty && chosen.has(part.id);
          return (
            <button key={part.id} type="button" role="checkbox" aria-checked={on} aria-disabled={empty || undefined} className={styles.row} onClick={() => !empty && toggle(part.id)}>
              <CheckMark checked={on} />
              <span className={styles.rowText}>
                <span className="t-body">{part.title}</span>
                <span className="t-meta">{empty ? t('Nothing to erase') : part.detail}</span>
              </span>
              <Icon name={part.glyph as GlyphName} size={22} />
            </button>
          );
        })}
      </Section>

      {connected ? (
        <Section title={t('Before erasing')}>
          {configured ? (
            <button type="button" role="switch" aria-checked={backup} className={styles.row} onClick={() => setBackup(!backup)}>
              <span className={styles.rowText}>
                <span className="t-body">{backupWords.title}</span>
                <span className="t-meta">{backupWords.meta}</span>
              </span>
              <SwitchMark checked={backup} />
            </button>
          ) : (
            <StatusRow tone="waiting" title={backupWords.title} meta={backupWords.meta} />
          )}
        </Section>
      ) : null}

      <Section title={t('Confirm')}>
        <form className={styles.block} onSubmit={form.onSubmit(run)} noValidate>
          {connected && byAccount ? (
            <TextField label={t('Your password')} kind="password" value={token} onChange={setToken} field={form.field('token')} help={t('The one you sign in with.')} revealLabels={{ show: t('Show the password'), hide: t('Hide the password') }} />
          ) : connected ? (
            <TextField
              label={t('Server token')}
              kind="serverToken"
              value={token}
              onChange={setToken}
              field={form.field('token')}
              help={t('The same one you connect with. {where}', { where: setupFieldHelp('token') })}
              revealLabels={{ show: t('Show the token'), hide: t('Hide the token') }}
            />
          ) : null}
          <TextField label={t('To confirm, type {word}', { word: eraseWord() })} kind="confirmWord" value={word} onChange={setWord} field={form.field('word')} />
          <FormMessage form={form} />
          <div className={styles.buttons}>
            <Button type="submit" kind="danger" icon="eraser" busy={form.busy}>
              {eraseAction(total)}
            </Button>
            <Button kind="text" disabled={form.busy} onClick={() => navigate(paths.settings)}>
              {t('Cancel')}
            </Button>
          </div>
          {stage ? (
            <p className="t-meta" role="status" aria-live="polite">
              {t(ERASE_PROGRESS[stage])}
            </p>
          ) : null}
        </form>
      </Section>
    </div>
  );
}
