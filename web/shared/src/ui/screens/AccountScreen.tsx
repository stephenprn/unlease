/**
 * « Compte », Réglages' page for the person signed in on this browser (the phone's `Account`
 * screen): who they are (their name and their tile's colour, as everyone on the server sees them),
 * their password, the devices they signed in on (each signed out from here), and signing out.
 *
 * A browser still holding the server key (connected before accounts) is the server's first account
 * without having signed in: the page says so and leads to signing in; a browser that keeps
 * everything to itself has no account, and leads to the Administration's server.
 */
import { useCallback, useEffect, useState } from 'react';

import { t } from '@unlease/core/i18n';
import { ACCOUNT_WORDS, accountFieldHelp, accountProblem, deviceWords, ROLE_NAMES, sessionMeta } from '@unlease/core/services/accounts';
import { plural } from '@unlease/core/services/format';
import type { SessionView } from '@unlease/core/sync/accounts';

import { changePassword, endSession, fetchMe, fetchSessions, refreshAccount, rememberServerKey, signOut, updateMe } from '../../app/accounts';
import { useMinute } from '../../app/hooks/useMinute';
import { storedFileIds } from '../../app/media/files';
import { countPending } from '../../app/store/records';
import { forgetSession, selectAccount, selectServer, useSettingsStore } from '../../app/store/settings';
import { showError, showSnack } from '../../app/store/ui';
import { flushNow } from '../../app/sync/loop';
import { Button } from '../components/Button';
import { Confirm, DialogFrame } from '../components/Dialog';
import { FormMessage } from '../components/FormMessage';
import { Icon } from '../components/Icon';
import { Layer } from '../components/Layer';
import { PersonTile } from '../components/PersonTile';
import { TextField } from '../components/TextField';
import { useForm } from '../components/useForm';
import layers from '../components/layers.module.css';
import { PersonColorPicker } from '../features/accounts/PersonColorPicker';
import accountStyles from '../features/accounts/accounts.module.css';
import { Section } from '../features/settings/Section';
import styles from '../features/settings/settings.module.css';
import { PageHead } from '../navigation/PageHead';
import { adminPath, navigate } from '../router';
import { useServerFeature } from '../../app/store/serverSettings';
import { fetchUsage } from '../../app/sync/transport';
import { formatUsd } from '../money';

const failureOf = (failure: unknown): string => (failure instanceof Error ? failure.message : t('Server unreachable'));

export function AccountScreen() {
  const server = useSettingsStore(selectServer);
  const account = useSettingsStore(selectAccount);

  // What the server says now (a name changed on another device, a role given).
  useEffect(() => {
    void refreshAccount();
  }, []);

  if (!server) {
    return (
      <div className={styles.page}>
        <PageHead title={ACCOUNT_WORDS.account} />
        <Section>
          <button type="button" className={styles.row} onClick={() => navigate(adminPath('server'))}>
            <Icon name="cloudOff" size={24} />
            <span className={styles.rowText}>
              <span className="t-body">{t('No account: everything stays in this browser')}</span>
              <span className="t-meta">{t('Connect a server to sign in, and find your data on your other devices.')}</span>
            </span>
            <Icon name="chevronRight" size={20} />
          </button>
        </Section>
      </div>
    );
  }

  if (!account || account.serverKey) return <ServerKeyPage />;

  return (
    <div className={styles.page}>
      <PageHead title={ACCOUNT_WORDS.account} />
      <Identity key={account.id} />
      <PasswordSection />
      <DevicesSection />
      <SignOutSection />
    </div>
  );
}

/** Their tile, name and colour: what everyone on the server sees of them. */
function Identity() {
  const server = useSettingsStore(selectServer)!;
  const account = useSettingsStore(selectAccount)!;
  const [name, setName] = useState(account.name);
  const form = useForm({ name: accountProblem('name', name) });
  // Said only where Claude has a key: nothing to count otherwise.
  const claude = useServerFeature('claude');
  const [spent, setSpent] = useState<number | null>(null);
  useEffect(() => {
    if (!claude) return;
    let live = true;
    void fetchUsage(server).then(usage => live && setSpent(usage?.mine?.costUsd ?? null));
    return () => {
      live = false;
    };
  }, [server, claude]);
  const saveName = async (): Promise<boolean> => {
    if (name.trim() === account.name) return true;
    try {
      await updateMe(server, { name: name.trim() });
      showSnack(t('Name saved'), undefined, { tone: 'success' });
      return true;
    } catch (failure) {
      form.fail('name', failureOf(failure));
      return false;
    }
  };
  return (
    <Section title={t('You')}>
      <div className={accountStyles.person}>
        <PersonTile person={{ ...account, name: name.trim() || account.name }} size={56} />
        <div className={accountStyles.personText}>
          <span className="t-title">{account.name}</span>
          <span className="t-meta">
            @{account.username} · {ROLE_NAMES[account.role]}
          </span>
          {/* What this person's own links, questions and subjects cost of the server's Claude this month. */}
          {spent !== null ? <span className="t-meta tabular">{t('Claude this month: {cost}', { cost: formatUsd(spent) })}</span> : null}
        </div>
      </div>
      <form className={styles.block} onSubmit={form.onSubmit(saveName)} noValidate>
        <TextField label={t('Name')} kind="person" value={name} onChange={setName} field={form.field('name')} onBlur={() => void form.submit(saveName)} help={t('As the people you share with see it.')} />
        <FormMessage form={form} />
      </form>
      <div className={styles.block}>
        <p className="t-meta-strong">{t('Colour')}</p>
        <PersonColorPicker
          label={t('Colour')}
          value={account.color}
          onChange={color => {
            void updateMe(server, { color }).catch(failure => showError(failureOf(failure)));
          }}
        />
      </div>
    </Section>
  );
}

function PasswordSection() {
  const [open, setOpen] = useState(false);
  return (
    <Section title={ACCOUNT_WORDS.password}>
      <button type="button" className={styles.row} onClick={() => setOpen(true)}>
        <Icon name="key" size={24} />
        <span className={styles.rowText}>
          <span className="t-body">{t('Change your password')}</span>
          <span className="t-meta">{t('Your other devices will be signed out.')}</span>
        </span>
      </button>
      <Layer open={open} onDismiss={() => setOpen(false)} labelledBy="password-title">
        <PasswordDialog onClose={() => setOpen(false)} />
      </Layer>
    </Section>
  );
}

function PasswordDialog({ onClose }: { onClose: () => void }) {
  const server = useSettingsStore(selectServer)!;
  const account = useSettingsStore(selectAccount)!;
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const form = useForm({ current: accountProblem('password', current), next: accountProblem('newPassword', next) });
  const save = async (): Promise<boolean> => {
    try {
      await changePassword(server, next, current);
      showSnack(t('Password changed: your other devices are signed out.'), undefined, { tone: 'success' });
      onClose();
      return true;
    } catch (failure) {
      const message = failureOf(failure);
      form.fail(/current/i.test(message) || (failure as { status?: number }).status === 401 ? 'current' : 'next', message);
      return false;
    }
  };
  return (
    <DialogFrame
      title={t('Change your password')}
      titleId="password-title"
      onClose={onClose}
      className={layers.dialog}
      onSubmit={form.onSubmit(save)}
      foot={
        <>
          <Button kind="text" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button type="submit" busy={form.busy}>
            {t('Change')}
          </Button>
        </>
      }
    >
      <input type="text" name="username" autoComplete="username" value={account.username} readOnly hidden />
      <TextField label={ACCOUNT_WORDS.currentPassword} kind="password" value={current} onChange={setCurrent} field={form.field('current')} autoFocus revealLabels={{ show: t('Show the password'), hide: t('Hide the password') }} />
      <TextField label={ACCOUNT_WORDS.newPassword} kind="newPassword" value={next} onChange={setNext} field={form.field('next')} help={accountFieldHelp('newPassword')} revealLabels={{ show: t('Show the password'), hide: t('Hide the password') }} />
      <FormMessage form={form} />
    </DialogFrame>
  );
}

/** The devices signed in: this one first, the others by their last request, each signed out from here. */
function DevicesSection() {
  const server = useSettingsStore(selectServer)!;
  const now = useMinute();
  const [sessions, setSessions] = useState<readonly SessionView[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [ending, setEnding] = useState<SessionView | null>(null);
  const load = useCallback((): void => {
    fetchSessions(server).then(
      list => {
        setSessions([...list].sort((a, b) => Number(b.current) - Number(a.current) || b.lastSeenAt - a.lastSeenAt));
        setFailed(null);
      },
      failure => setFailed(failureOf(failure)),
    );
  }, [server]);
  useEffect(load, [load]);
  return (
    <Section title={t('Your devices')} info={t('Every phone app and browser signed in to your account. Sign out one you lost or no longer use: it will ask for your password again.')}>
      {sessions === null ? (
        <p className={`${styles.block} t-meta`}>{failed ?? t('Reading your devices…')}</p>
      ) : (
        sessions.map(session => (
          <div key={session.id} className={styles.row}>
            <Icon name={session.app === 'web' ? 'globe' : 'phone'} size={24} />
            <span className={styles.rowText}>
              <span className="t-body">{deviceWords(session)}</span>
              <span className="t-meta">{sessionMeta(session, now)}</span>
            </span>
            {session.current ? null : (
              <Button kind="dangerText" small onClick={() => setEnding(session)}>
                {ACCOUNT_WORDS.signOut}
              </Button>
            )}
          </div>
        ))
      )}
      <Confirm
        open={ending !== null}
        title={t('Sign this device out?')}
        message={ending ? t('{device} will ask for your password again. What it has not sent yet stays on it until then.', { device: deviceWords(ending) }) : ''}
        confirmLabel={ACCOUNT_WORDS.signOut}
        danger
        onCancel={() => setEnding(null)}
        onConfirm={() => {
          const session = ending;
          setEnding(null);
          if (!session) return;
          endSession(server, session.id).then(load, failure => showError(failureOf(failure)));
        }}
      />
    </Section>
  );
}

function SignOutSection() {
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(0);
  const ask = async (): Promise<void> => {
    // What waits is sent first when the server answers; what is left is counted in the question.
    await flushNow().catch(() => undefined);
    // A photo or a file not sent yet is lost with the rest: counted too.
    const files = await storedFileIds().then(ids => ids.length, () => 0);
    setPending(countPending() + files);
    setAsking(true);
  };
  return (
    <Section>
      <button type="button" className={styles.row} onClick={() => void ask()}>
        <Icon name="cloudOff" size={24} />
        <span className={`${styles.rowText} ${styles.error} t-body`}>{ACCOUNT_WORDS.signOut}</span>
      </button>
      <Confirm
        open={asking}
        title={t('Sign out of this browser?')}
        message={
          pending > 0
            ? t('{changes} not sent yet will be lost. Your data stays on the server; this browser forgets it until you sign in again.', { changes: plural(pending, 'change') })
            : t('Your data stays on the server; this browser forgets it until you sign in again.')
        }
        confirmLabel={ACCOUNT_WORDS.signOut}
        danger
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          void signOut();
        }}
      />
    </Section>
  );
}

/** A browser connected with the server key, before accounts: the first account's, until it signs in. */
function ServerKeyPage() {
  const server = useSettingsStore(selectServer)!;
  const [busy, setBusy] = useState(false);
  const signInNow = async (): Promise<void> => {
    setBusy(true);
    try {
      // Whose records this browser holds (the first account's), so signing in as that person keeps them.
      await fetchMe(server).catch(() => null);
      rememberServerKey(server.url, server.token);
      forgetSession(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={styles.page}>
      <PageHead title={ACCOUNT_WORDS.account} />
      <Section>
        <div className={styles.row}>
          <Icon name="key" size={24} />
          <span className={styles.rowText}>
            <span className="t-body">{t('Connected with the server key')}</span>
            <span className="t-meta">{t('Your server has accounts now: sign in with yours, so each person keeps their own data and this browser can be signed out on its own.')}</span>
          </span>
        </div>
        <div className={styles.buttons}>
          <Button icon="key" busy={busy} onClick={() => void signInNow()}>
            {ACCOUNT_WORDS.signIn}
          </Button>
        </div>
      </Section>
    </div>
  );
}
