/**
 * Saying who you are on a server (the phone's `SignIn`): the server's faces (unless an admin hid
 * them), yours chosen then your password; or the username typed; or, on a new server, its first
 * account made with the server key. A temporary password is replaced before anything else.
 *
 * It sits in the first run's sheet after the address, and alone on the sign-in screen once a session
 * ends or someone signs out. Signing in keeps the session as the browser's server token
 * (`app/accounts`), which every web app of this browser shares.
 */
import { useEffect, useId, useState, type ReactNode } from 'react';

import { t } from '@unlease/core/i18n';
import { ACCOUNT_WORDS, accountFieldHelp, accountProblem } from '@unlease/core/services/accounts';
import { usernameFrom, type AccountView, type Profile } from '@unlease/core/sync/accounts';

import { changePassword, claimServer, fetchProfiles, signIn } from '../../../app/accounts';
import { useSettingsStore } from '../../../app/store/settings';
import { SyncError } from '../../../app/sync/transport';
import { Button } from '../../components/Button';
import { FormMessage } from '../../components/FormMessage';
import { PersonTile } from '../../components/PersonTile';
import { TextField } from '../../components/TextField';
import { useForm } from '../../components/useForm';
import styles from './accounts.module.css';

type Stage =
  | { readonly kind: 'loading' }
  | { readonly kind: 'unreachable'; readonly message: string }
  | { readonly kind: 'claim' }
  | { readonly kind: 'faces'; readonly profiles: readonly Profile[] }
  | { readonly kind: 'typed'; readonly profiles: readonly Profile[] | null }
  | { readonly kind: 'choose' };

export interface SignInProps {
  /** The server's address, normalized. */
  readonly url: string;
  /** Who was signed in when the session ended: their face comes chosen. */
  readonly remembered?: AccountView | null;
  /** Signed in (and a temporary password replaced): the app goes on. */
  readonly onDone: (account: AccountView) => void;
  /** What sits at the panel's foot (the first run's way back to the address). */
  readonly foot?: ReactNode;
  /** Opens straight on replacing a temporary password (a browser that closed mid-way). */
  readonly choosing?: boolean;
}

const failureOf = (failure: unknown): string => (failure instanceof Error ? failure.message : t('Server unreachable'));

export function SignIn({ url, remembered = null, onDone, foot, choosing = false }: SignInProps) {
  const [stage, setStage] = useState<Stage>(choosing ? { kind: 'choose' } : { kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (choosing) return;
    let live = true;
    fetchProfiles(url).then(
      answer => {
        if (!live) return;
        if (answer.claim) setStage({ kind: 'claim' });
        else if (answer.profiles && answer.profiles.length > 0) setStage({ kind: 'faces', profiles: answer.profiles });
        else setStage({ kind: 'typed', profiles: null });
      },
      failure => {
        if (live) setStage({ kind: 'unreachable', message: failureOf(failure) });
      },
    );
    return () => {
      live = false;
    };
  }, [url, attempt, choosing]);

  const signedIn = (account: AccountView): void => {
    if (account.mustChangePassword) setStage({ kind: 'choose' });
    else onDone(account);
  };

  switch (stage.kind) {
    case 'loading':
      return <p className={`${styles.waiting} t-meta`}>{t('Asking the server who is here…')}</p>;
    case 'unreachable':
      return (
        <div className={styles.panel}>
          <p className="t-body">{stage.message}</p>
          <Button kind="tonal" icon="refresh" onClick={() => setAttempt(n => n + 1)}>
            {t('Try again')}
          </Button>
          {foot}
        </div>
      );
    case 'claim':
      return <Claim url={url} onDone={signedIn} foot={foot} />;
    case 'faces':
    case 'typed':
      return <Credentials url={url} stage={stage} remembered={remembered} onTyped={() => setStage({ kind: 'typed', profiles: stage.kind === 'faces' ? stage.profiles : stage.profiles })} onFaces={profiles => setStage({ kind: 'faces', profiles })} onDone={signedIn} foot={foot} />;
    case 'choose':
      return <ChoosePassword onDone={onDone} />;
  }
}

function Credentials({
  url,
  stage,
  remembered,
  onTyped,
  onFaces,
  onDone,
  foot,
}: {
  url: string;
  stage: Extract<Stage, { kind: 'faces' | 'typed' }>;
  remembered: AccountView | null;
  onTyped: () => void;
  onFaces: (profiles: readonly Profile[]) => void;
  onDone: (account: AccountView) => void;
  foot?: ReactNode;
}) {
  const faces = stage.kind === 'faces' ? stage.profiles : null;
  const only = faces?.length === 1 ? faces[0]!.id : null;
  const [chosen, setChosen] = useState<string | null>(remembered && faces?.some(face => face.id === remembered.id) ? remembered.id : only);
  const [username, setUsername] = useState(stage.kind === 'typed' && remembered ? remembered.username : '');
  const [password, setPassword] = useState('');
  const person = faces?.find(face => face.id === chosen) ?? null;
  const login = faces ? (person?.username ?? '') : username;
  const titleId = useId();
  const form = useForm({
    username: faces ? null : accountProblem('username', username),
    password: faces && !person ? null : accountProblem('password', password),
  });

  const submit = async (): Promise<boolean> => {
    if (faces && !person) {
      form.fail(null, t('Choose your face first.'));
      return false;
    }
    try {
      const signed = await signIn(url, login.trim().toLowerCase(), password);
      onDone(signed.account);
      return true;
    } catch (failure) {
      const message = failureOf(failure);
      // A wrong pair is said under the password, what was typed kept; anything else on the form.
      if (failure instanceof SyncError && (failure.status === 401 || failure.status === 429)) form.fail('password', message);
      else form.fail(null, message);
      return false;
    }
  };

  return (
    <form className={styles.panel} onSubmit={form.onSubmit(submit)} noValidate aria-labelledby={titleId}>
      <div className={styles.head}>
        <h2 id={titleId} className="t-title">
          {faces ? ACCOUNT_WORDS.who : ACCOUNT_WORDS.signIn}
        </h2>
        <p className="t-meta">{faces ? ACCOUNT_WORDS.whoLead : ACCOUNT_WORDS.typedLead}</p>
      </div>
      {faces ? (
        <div className={styles.faces} role="radiogroup" aria-labelledby={titleId}>
          {faces.map(face => {
            const on = face.id === chosen;
            return (
              <button
                key={face.id}
                type="button"
                role="radio"
                aria-checked={on}
                className={styles.face}
                onClick={() => {
                  setChosen(face.id);
                  setPassword('');
                  form.reset();
                }}
              >
                <PersonTile person={face} size={48} chosen={on} />
                <span className={`${styles.faceName} ${on ? 't-body-strong' : 't-body'}`}>{face.name}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <TextField label={ACCOUNT_WORDS.username} kind="username" value={username} onChange={setUsername} field={form.field('username')} autoFocus />
      )}
      {/* The name a password manager keeps beside the password, when it is not typed. */}
      {faces ? <input type="text" name="username" autoComplete="username" value={login} readOnly hidden /> : null}
      {!faces || person ? (
        <TextField
          key={person?.id ?? 'typed'}
          label={person ? t('{name}’s password', { name: person.name }) : ACCOUNT_WORDS.password}
          kind="password"
          value={password}
          onChange={setPassword}
          field={form.field('password')}
          autoFocus={faces !== null && chosen !== only}
          revealLabels={{ show: t('Show the password'), hide: t('Hide the password') }}
        />
      ) : null}
      <FormMessage form={form} />
      <Button type="submit" icon="key" busy={form.busy} stretch>
        {ACCOUNT_WORDS.signIn}
      </Button>
      <div className={styles.quiet}>
        {faces ? (
          <Button kind="text" small onClick={onTyped}>
            {ACCOUNT_WORDS.otherAccount}
          </Button>
        ) : stage.profiles ? (
          <Button kind="text" small onClick={() => onFaces(stage.profiles!)}>
            {ACCOUNT_WORDS.pickFace}
          </Button>
        ) : null}
        <p className="t-meta">{t('Forgotten password? An admin gives you a new one.')}</p>
      </div>
      {foot}
    </form>
  );
}

function Claim({ url, onDone, foot }: { url: string; onDone: (account: AccountView) => void; foot?: ReactNode }) {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [ownUsername, setOwnUsername] = useState(false);
  const [password, setPassword] = useState('');
  const [key, setKey] = useState(() => useSettingsStore.getState().server?.token ?? '');
  const shownUsername = ownUsername ? username : usernameFrom(name);
  const titleId = useId();
  const form = useForm({
    name: accountProblem('name', name),
    username: accountProblem('username', shownUsername),
    password: accountProblem('newPassword', password),
    key: accountProblem('serverKey', key),
  });

  const submit = async (): Promise<boolean> => {
    try {
      const signed = await claimServer(url, { serverKey: key.trim(), name: name.trim(), username: shownUsername.trim().toLowerCase(), password });
      onDone(signed.account);
      return true;
    } catch (failure) {
      const message = failureOf(failure);
      if (failure instanceof SyncError && failure.status === 401) form.fail('key', message);
      else if (failure instanceof SyncError && failure.status === 409 && /username/i.test(failure.message)) form.fail('username', message);
      else form.fail(null, message);
      return false;
    }
  };

  return (
    <form className={styles.panel} onSubmit={form.onSubmit(submit)} noValidate aria-labelledby={titleId}>
      <div className={styles.head}>
        <h2 id={titleId} className="t-title">
          {ACCOUNT_WORDS.claim}
        </h2>
        <p className="t-meta">{ACCOUNT_WORDS.claimLead}</p>
      </div>
      <TextField label={ACCOUNT_WORDS.yourName} kind="person" value={name} onChange={setName} field={form.field('name')} autoFocus />
      <TextField
        label={ACCOUNT_WORDS.username}
        kind="username"
        value={shownUsername}
        onChange={value => {
          setOwnUsername(true);
          setUsername(value);
        }}
        field={form.field('username')}
        help={accountFieldHelp('username')}
      />
      <TextField label={ACCOUNT_WORDS.password} kind="newPassword" value={password} onChange={setPassword} field={form.field('password')} help={accountFieldHelp('newPassword')} revealLabels={{ show: t('Show the password'), hide: t('Hide the password') }} />
      <TextField label={ACCOUNT_WORDS.serverKey} kind="secret" value={key} onChange={setKey} field={form.field('key')} help={accountFieldHelp('serverKey')} revealLabels={{ show: t('Show the key'), hide: t('Hide the key') }} />
      <FormMessage form={form} />
      <Button type="submit" icon="check" busy={form.busy} stretch>
        {ACCOUNT_WORDS.createAccount}
      </Button>
      {foot}
    </form>
  );
}

/** A temporary password replaced by one's own; the session that typed it needs no other. */
export function ChoosePassword({ onDone }: { onDone: (account: AccountView) => void }) {
  const [password, setPassword] = useState('');
  const titleId = useId();
  const form = useForm({ password: accountProblem('newPassword', password) });
  const submit = async (): Promise<boolean> => {
    const server = useSettingsStore.getState().server;
    if (!server) return false;
    try {
      await changePassword(server, password);
      const account = useSettingsStore.getState().server?.account;
      if (account) onDone(account);
      return true;
    } catch (failure) {
      form.fail('password', failureOf(failure));
      return false;
    }
  };
  return (
    <form className={styles.panel} onSubmit={form.onSubmit(submit)} noValidate aria-labelledby={titleId}>
      <div className={styles.head}>
        <h2 id={titleId} className="t-title">
          {ACCOUNT_WORDS.choose}
        </h2>
        <p className="t-meta">{ACCOUNT_WORDS.chooseLead}</p>
      </div>
      {/* The person's username, for the password manager that keeps the new password. */}
      <input type="text" name="username" autoComplete="username" value={useSettingsStore.getState().server?.account?.username ?? ''} readOnly hidden />
      <TextField label={ACCOUNT_WORDS.newPassword} kind="newPassword" value={password} onChange={setPassword} field={form.field('password')} help={accountFieldHelp('newPassword')} autoFocus revealLabels={{ show: t('Show the password'), hide: t('Hide the password') }} />
      <FormMessage form={form} />
      <Button type="submit" icon="check" busy={form.busy} stretch>
        {t('Save')}
      </Button>
    </form>
  );
}
