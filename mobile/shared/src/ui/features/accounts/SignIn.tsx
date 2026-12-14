/**
 * Saying who you are on a server (the web's `SignIn`): the server's faces (unless an admin hid
 * them), yours chosen then your password; or the username typed; or, on a new server, its first
 * account made with the server key. A temporary password is replaced before anything else. A server
 * from before accounts (no profiles to show) asks its token, as it always did.
 *
 * It sits in the first run after the address, and alone on the sign-in screen once a session ends
 * or someone signs out. Signing in keeps the session as this app's server token (`app/accounts`).
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { ACCOUNT_WORDS, accountFieldHelp, accountProblem } from '@unlease/core/services/accounts';
import { connectFailureField, connectFailureMessage, setupFieldHelp } from '@unlease/core/services/setup';
import { usernameFrom, type AccountView, type Profile } from '@unlease/core/sync/accounts';
import { SHAPES } from '@unlease/design/shapes';
import { changePassword, claimServer, fetchProfiles, heldServerKey, signIn } from '@shared/app/accounts';
import { setServer, useSettingsStore } from '@shared/app/store/settingsStore';
import { checkServer, SyncError } from '@shared/app/sync/transport';

import { AppText, Button, FormMessage, PersonTile, Tappable, TextField, useForm } from '../../components';
import { corners } from '../../theme/shape';
import { useThemedStyles } from '../../theme/ThemeProvider';
import type { Theme } from '../../theme/theme';

type Stage =
  | { readonly kind: 'loading' }
  | { readonly kind: 'unreachable'; readonly message: string }
  | { readonly kind: 'claim' }
  | { readonly kind: 'faces'; readonly profiles: readonly Profile[] }
  | { readonly kind: 'typed'; readonly profiles: readonly Profile[] | null }
  | { readonly kind: 'choose' }
  | { readonly kind: 'legacy' };

export interface SignInProps {
  /** The server's address, normalized. */
  readonly url: string;
  /** Who was signed in when the session ended: their face comes chosen. */
  readonly remembered?: AccountView | null;
  /** Signed in (and a temporary password replaced): the app goes on. Null from a server before accounts, connected with its token. */
  readonly onDone: (account: AccountView | null) => void;
  /** What sits at the foot (the way back to the address, or to another server). */
  readonly foot?: React.ReactNode;
  /** Opens straight on replacing a temporary password (an app that closed mid-way). */
  readonly choosing?: boolean;
}

const failureOf = (failure: unknown): string => (failure instanceof Error ? failure.message : t('Server unreachable'));
const SHOW_PASSWORD = () => ({ show: t('Show the password'), hide: t('Hide the password') });

export function SignIn({ url, remembered = null, onDone, foot, choosing = false }: SignInProps) {
  const styles = useThemedStyles(makeStyles);
  const [stage, setStage] = useState<Stage>(choosing ? { kind: 'choose' } : { kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (choosing) return undefined;
    let live = true;
    fetchProfiles(url).then(
      answer => {
        if (!live) return;
        if (answer.claim) setStage({ kind: 'claim' });
        else if (answer.profiles && answer.profiles.length > 0) setStage({ kind: 'faces', profiles: answer.profiles });
        else setStage({ kind: 'typed', profiles: null });
      },
      failure => {
        if (!live) return;
        // A server from before accounts knows no profiles: its token, as before.
        if (failure instanceof SyncError && failure.status === 404) setStage({ kind: 'legacy' });
        else setStage({ kind: 'unreachable', message: failureOf(failure) });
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
      return (
        <View style={styles.panel}>
          <AppText variant="meta" style={styles.center}>
            {t('Asking the server who is here…')}
          </AppText>
          {foot}
        </View>
      );
    case 'unreachable':
      return (
        <View style={styles.panel}>
          <AppText variant="body">{stage.message}</AppText>
          <Button kind="tonal" icon="refresh" label={t('Try again')} onPress={() => setAttempt(n => n + 1)} style={styles.stretch} />
          {foot}
        </View>
      );
    case 'claim':
      return <Claim url={url} onDone={signedIn} foot={foot} />;
    case 'faces':
    case 'typed':
      return (
        <Credentials
          url={url}
          stage={stage}
          remembered={remembered}
          onTyped={() => setStage({ kind: 'typed', profiles: stage.profiles })}
          onFaces={profiles => setStage({ kind: 'faces', profiles })}
          onDone={signedIn}
          foot={foot}
        />
      );
    case 'choose':
      return <ChoosePassword onDone={onDone} />;
    case 'legacy':
      return <ServerToken url={url} onDone={() => onDone(null)} foot={foot} />;
  }
}

function Head({ title, lead }: { title: string; lead: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.head}>
      <AppText variant="title" accessibilityRole="header">
        {title}
      </AppText>
      <AppText variant="meta">{lead}</AppText>
    </View>
  );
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
  foot?: React.ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  const faces = stage.kind === 'faces' ? stage.profiles : null;
  const only = faces?.length === 1 ? faces[0]!.id : null;
  const [chosen, setChosen] = useState<string | null>(remembered && faces?.some(face => face.id === remembered.id) ? remembered.id : only);
  const [username, setUsername] = useState(stage.kind === 'typed' && remembered ? remembered.username : '');
  const [password, setPassword] = useState('');
  const person = faces?.find(face => face.id === chosen) ?? null;
  const login = faces ? (person?.username ?? '') : username;
  const form = useForm(
    {
      username: faces ? null : accountProblem('username', username),
      password: faces && !person ? null : accountProblem('password', password),
    },
    { order: ['username', 'password'], sendOnDone: () => submit() },
  );

  async function submit(): Promise<boolean> {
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
  }

  return (
    <View style={styles.panel}>
      <Head title={faces ? ACCOUNT_WORDS.who : ACCOUNT_WORDS.signIn} lead={faces ? ACCOUNT_WORDS.whoLead : ACCOUNT_WORDS.typedLead} />
      {faces ? (
        <View style={styles.faces} accessibilityRole="radiogroup" accessibilityLabel={ACCOUNT_WORDS.who}>
          {faces.map(face => (
            <Face
              key={face.id}
              face={face}
              chosen={face.id === chosen}
              onPress={() => {
                setChosen(face.id);
                setPassword('');
                form.reset();
              }}
            />
          ))}
        </View>
      ) : (
        <TextField label={ACCOUNT_WORDS.username} kind="username" value={username} onChangeText={setUsername} field={form.field('username')} />
      )}
      {!faces || person ? (
        <TextField
          key={person?.id ?? 'typed'}
          label={person ? t('{name}’s password', { name: person.name }) : ACCOUNT_WORDS.password}
          kind="password"
          value={password}
          onChangeText={setPassword}
          field={form.field('password')}
          autoFocus={faces !== null && chosen !== only}
          revealLabels={SHOW_PASSWORD()}
        />
      ) : null}
      <FormMessage message={form.message} />
      <Button icon="key" label={ACCOUNT_WORDS.signIn} busy={form.busy} onPress={() => void form.submit(submit)} style={styles.stretch} />
      <View style={styles.quiet}>
        {faces ? (
          <Button kind="text" small label={ACCOUNT_WORDS.otherAccount} onPress={onTyped} />
        ) : stage.profiles ? (
          <Button kind="text" small label={ACCOUNT_WORDS.pickFace} onPress={() => onFaces(stage.profiles!)} />
        ) : null}
        <AppText variant="meta" style={styles.center}>
          {t('Forgotten password? An admin gives you a new one.')}
        </AppText>
      </View>
      {foot}
    </View>
  );
}

/** A face to choose: the tile (48) over the name, two lines at most; the chosen one on the primary's wash. */
function Face({ face, chosen, onPress }: { face: Profile; chosen: boolean; onPress: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Tappable accessibilityRole="radio" accessibilityLabel={face.name} accessibilityState={{ selected: chosen, checked: chosen }} onPress={onPress} style={styles.face}>
      <PersonTile person={face} size={48} chosen={chosen} />
      <AppText variant={chosen ? 'bodyStrong' : 'body'} numberOfLines={2} style={[styles.faceName, chosen ? styles.faceChosen : null]}>
        {face.name}
      </AppText>
    </Tappable>
  );
}

function Claim({ url, onDone, foot }: { url: string; onDone: (account: AccountView) => void; foot?: React.ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [ownUsername, setOwnUsername] = useState(false);
  const [password, setPassword] = useState('');
  // Only a key this app held before accounts, for this very server: never a session's token.
  const [key, setKey] = useState(() => heldServerKey(url));
  const shownUsername = ownUsername ? username : usernameFrom(name);
  const form = useForm(
    {
      name: accountProblem('name', name),
      username: accountProblem('username', shownUsername),
      password: accountProblem('newPassword', password),
      key: accountProblem('serverKey', key),
    },
    { order: ['name', 'username', 'password', 'key'] },
  );

  const submit = async (): Promise<boolean> => {
    try {
      const signed = await claimServer(url, { serverKey: key.trim(), name: name.trim(), username: shownUsername.trim().toLowerCase(), password });
      onDone(signed.account);
      return true;
    } catch (failure) {
      const message = failureOf(failure);
      if (failure instanceof SyncError && failure.status === 401) form.fail('key', message);
      else if (failure instanceof SyncError && failure.status === 409 && /username|utilisateur/i.test(message)) form.fail('username', message);
      else form.fail(null, message);
      return false;
    }
  };

  return (
    <View style={styles.panel}>
      <Head title={ACCOUNT_WORDS.claim} lead={ACCOUNT_WORDS.claimLead} />
      <TextField label={ACCOUNT_WORDS.yourName} kind="person" value={name} onChangeText={setName} field={form.field('name')} />
      <TextField
        label={ACCOUNT_WORDS.username}
        kind="username"
        value={shownUsername}
        onChangeText={value => {
          setOwnUsername(true);
          setUsername(value);
        }}
        field={form.field('username')}
        help={accountFieldHelp('username')}
      />
      <TextField label={ACCOUNT_WORDS.password} kind="newPassword" value={password} onChangeText={setPassword} field={form.field('password')} help={accountFieldHelp('newPassword')} revealLabels={SHOW_PASSWORD()} />
      <TextField label={ACCOUNT_WORDS.serverKey} kind="secret" value={key} onChangeText={setKey} field={form.field('key')} help={accountFieldHelp('serverKey')} revealLabels={{ show: t('Show the key'), hide: t('Hide the key') }} />
      <FormMessage message={form.message} />
      <Button icon="check" label={ACCOUNT_WORDS.createAccount} busy={form.busy} onPress={() => void form.submit(submit)} style={styles.stretch} />
      {foot}
    </View>
  );
}

/** A temporary password replaced by one's own; the session that typed it needs no other. */
export function ChoosePassword({ onDone }: { onDone: (account: AccountView) => void }) {
  const styles = useThemedStyles(makeStyles);
  const [password, setPassword] = useState('');
  const form = useForm({ password: accountProblem('newPassword', password) }, { sendOnDone: () => submit() });
  async function submit(): Promise<boolean> {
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
  }
  return (
    <View style={styles.panel}>
      <Head title={ACCOUNT_WORDS.choose} lead={ACCOUNT_WORDS.chooseLead} />
      <TextField label={ACCOUNT_WORDS.newPassword} kind="newPassword" value={password} onChangeText={setPassword} field={form.field('password')} help={accountFieldHelp('newPassword')} autoFocus revealLabels={SHOW_PASSWORD()} />
      <FormMessage message={form.message} />
      <Button icon="check" label={t('Save')} busy={form.busy} onPress={() => void form.submit(submit)} style={styles.stretch} />
    </View>
  );
}

/** A server from before accounts: its token, typed as before. */
function ServerToken({ url, onDone, foot }: { url: string; onDone: () => void; foot?: React.ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  const [token, setToken] = useState('');
  const form = useForm({ token: token.trim() ? null : t('Enter your server’s token.') }, { sendOnDone: () => submit() });
  async function submit(): Promise<boolean> {
    try {
      const config = { url, token: token.trim() };
      await checkServer(config);
      setServer(config);
      onDone();
      return true;
    } catch (failure) {
      const message = failure instanceof Error ? t(failure.message) : t('Server unreachable');
      if (failure instanceof SyncError) form.fail(connectFailureField(failure.kind, failure.status) === 'token' ? 'token' : null, connectFailureMessage(failure.kind, message));
      else form.fail(null, message);
      return false;
    }
  }
  return (
    <View style={styles.panel}>
      <TextField label={t('Token')} kind="serverToken" value={token} onChangeText={setToken} field={form.field('token')} help={setupFieldHelp('token')} revealLabels={{ show: t('Show the token'), hide: t('Hide the token') }} />
      <FormMessage message={form.message} />
      <Button icon="server" label={t('Connect')} busy={form.busy} onPress={() => void form.submit(submit)} style={styles.stretch} />
      {foot}
    </View>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    panel: { alignSelf: 'stretch', gap: 16 },
    head: { gap: 4 },
    // The faces in a wrapping grid, each a tile over its name.
    faces: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4 },
    face: { width: 96, alignItems: 'center', gap: 4, paddingVertical: 6, ...corners(SHAPES.tab) },
    faceName: { textAlign: 'center', color: theme.color.inkMuted },
    faceChosen: { color: theme.color.ink },
    stretch: { alignSelf: 'stretch' },
    quiet: { alignItems: 'center', gap: 2 },
    center: { textAlign: 'center' },
  });
