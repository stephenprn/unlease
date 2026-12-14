/**
 * « Compte », Réglages' screen for the person signed in on this app (the web's `AccountScreen`): who
 * they are (their name and their tile's colour, as everyone on the server sees them), their password
 * (a sheet), the devices they signed in on (each signed out from here), and signing out, asked first
 * with what is not sent yet counted.
 *
 * A phone still holding the server key (connected before accounts) is the server's first account
 * without having signed in: the screen says so and leads to signing in; a phone that keeps
 * everything to itself has no account, and leads to the Administration's server.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { ACCOUNT_WORDS, accountFieldHelp, accountProblem, deviceWords, ROLE_NAMES, sessionMeta } from '@unlease/core/services/accounts';
import { plural } from '@unlease/core/services/format';
import type { SessionView } from '@unlease/core/sync/accounts';
import { isLineColor } from '@unlease/design/colors';
import { changePassword, endSession, fetchMe, fetchSessions, refreshAccount, rememberServerKey, signOut, updateMe } from '@shared/app/accounts';
import { useMinute } from '@shared/app/hooks/useMinute';
import { forgetSession, selectAccount, selectServer, useSettingsStore } from '@shared/app/store/settingsStore';
import { showSnack } from '@shared/app/store/uiStore';
import { flushNow, pendingCount } from '@shared/app/sync/syncManager';
import { fetchUsage } from '@shared/app/sync/transport';
import { useServerFeature } from '@shared/app/hooks/useServerFeature';
import { formatUsd } from '@unlease/core/services/format';

import { AppText, Button, Dialog, EdgeScrollView, FormFoot, Ground, Icon, LineColorPicker, ListRow, PersonTile, Sheet, SHEET_INSET, SheetScroll, TextField, TopBar, useForm } from '../components';
import { Section } from '../features/settings/Section';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider';
import type { Theme } from '../theme/theme';

const failureOf = (failure: unknown): string => (failure instanceof Error ? failure.message : t('Server unreachable'));
const SHOW_PASSWORD = () => ({ show: t('Show the password'), hide: t('Hide the password') });

export interface AccountScreenProps {
  readonly onBack: () => void;
  /** No server: the Administration's server, to connect one. */
  readonly onServer: () => void;
}

export function AccountScreen({ onBack, onServer }: AccountScreenProps) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const server = useSettingsStore(selectServer);
  const account = useSettingsStore(selectAccount);
  // The overlays draw in place: at the screen's root, over every section.
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [ending, setEnding] = useState<SessionView | null>(null);
  const [devicesVersion, setDevicesVersion] = useState(0);
  const [signingOut, setSigningOut] = useState<number | null>(null);

  // What the server says now (a name changed on another device, a role given).
  useEffect(() => {
    void refreshAccount();
  }, []);

  const askSignOut = async (): Promise<void> => {
    // What waits is sent first when the server answers; what is left is counted in the question.
    await flushNow().catch(() => undefined);
    setSigningOut(pendingCount());
  };

  const body = (): React.ReactNode => {
    if (!server) {
      return (
        <Section>
          <ListRow
            icon="cloudOff"
            title={t('No account: everything stays on this phone')}
            supporting={t('Connect a server to sign in, and find your data on your other devices.')}
            trailing={<Icon name="chevronRight" size={20} color={theme.color.inkMuted} />}
            onPress={onServer}
          />
        </Section>
      );
    }
    if (!account || account.serverKey) return <ServerKeySection />;
    return (
      <>
        <Identity key={account.id} />
        <Section title={ACCOUNT_WORDS.password}>
          <ListRow icon="key" title={t('Change your password')} supporting={t('Your other devices will be signed out.')} onPress={() => setPasswordOpen(true)} />
        </Section>
        <DevicesSection version={devicesVersion} onEnd={setEnding} />
        <Section>
          <ListRow icon="cloudOff" title={ACCOUNT_WORDS.signOut} danger onPress={() => void askSignOut()} />
        </Section>
      </>
    );
  };

  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={ACCOUNT_WORDS.account} onBack={onBack} />
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <EdgeScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {body()}
        </EdgeScrollView>
      </KeyboardAvoidingView>

      <PasswordSheet visible={passwordOpen} onDismiss={() => setPasswordOpen(false)} />
      <Dialog
        visible={ending !== null}
        title={t('Sign this device out?')}
        message={ending ? t('{device} will ask for your password again. What it has not sent yet stays on it until then.', { device: deviceWords(ending) }) : ''}
        confirmLabel={ACCOUNT_WORDS.signOut}
        danger
        onCancel={() => setEnding(null)}
        onConfirm={() => {
          const session = ending;
          setEnding(null);
          if (!session || !server) return;
          endSession(server, session.id).then(
            () => setDevicesVersion(n => n + 1),
            failure => showSnack(failureOf(failure), undefined, { tone: 'error' }),
          );
        }}
      />
      <Dialog
        visible={signingOut !== null}
        title={t('Sign out of this app?')}
        message={
          signingOut
            ? t('{changes} not sent yet will be lost. Your data stays on the server; this app forgets it until you sign in again.', { changes: plural(signingOut, 'change') })
            : t('Your data stays on the server; this app forgets it until you sign in again.')
        }
        confirmLabel={ACCOUNT_WORDS.signOut}
        danger
        onCancel={() => setSigningOut(null)}
        onConfirm={() => {
          setSigningOut(null);
          void signOut();
        }}
      />
    </View>
  );
}

/** Their tile, name and colour: what everyone on the server sees of them. */
function Identity() {
  const styles = useThemedStyles(makeStyles);
  const server = useSettingsStore(selectServer)!;
  const account = useSettingsStore(selectAccount)!;
  const [name, setName] = useState(account.name);
  const form = useForm({ name: accountProblem('name', name) }, { sendOnDone: () => saveName() });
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
  async function saveName(): Promise<boolean> {
    if (name.trim() === account.name) return true;
    try {
      await updateMe(server, { name: name.trim() });
      showSnack(t('Name saved'), undefined, { tone: 'success' });
      return true;
    } catch (failure) {
      form.fail('name', failureOf(failure));
      return false;
    }
  }
  return (
    <Section title={t('You')}>
      <View style={styles.person}>
        <PersonTile person={{ ...account, name: name.trim() || account.name }} size={56} />
        <View style={styles.personText}>
          <AppText variant="title">{account.name}</AppText>
          <AppText variant="meta">{`@${account.username} · ${ROLE_NAMES[account.role]}`}</AppText>
          {/* What this person's own links, questions and subjects cost of the server's Claude this month. */}
          {spent !== null ? (
            <AppText variant="meta" style={styles.figure}>
              {t('Claude this month: {cost}', { cost: formatUsd(spent) })}
            </AppText>
          ) : null}
        </View>
      </View>
      <View style={styles.fields}>
        <TextField label={t('Name')} kind="person" value={name} onChangeText={setName} field={form.field('name')} onBlur={() => void form.submit(saveName)} help={t('As the people you share with see it.')} />
        <View style={styles.field}>
          <AppText variant="metaStrong" style={styles.fieldLabel}>
            {t('Colour')}
          </AppText>
          <LineColorPicker
            accessibilityLabel={t('Colour')}
            value={isLineColor(account.color) ? account.color : null}
            onChange={color => {
              if (!color) return;
              updateMe(server, { color }).catch(failure => showSnack(failureOf(failure), undefined, { tone: 'error' }));
            }}
          />
        </View>
      </View>
    </Section>
  );
}

/** The current password, then the new one; every other device of theirs is signed out. */
function PasswordSheet({ visible, onDismiss }: { visible: boolean; onDismiss: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const server = useSettingsStore(selectServer);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const form = useForm({ current: accountProblem('password', current), next: accountProblem('newPassword', next) }, { order: ['current', 'next'] });
  const close = (): void => {
    setCurrent('');
    setNext('');
    form.reset();
    onDismiss();
  };
  const save = async (): Promise<boolean> => {
    if (!server) return false;
    try {
      await changePassword(server, next, current);
      showSnack(t('Password changed: your other devices are signed out.'), undefined, { tone: 'success' });
      close();
      return true;
    } catch (failure) {
      const message = failureOf(failure);
      form.fail(/current|actuel/i.test(message) || (failure as { status?: number }).status === 401 ? 'current' : 'next', message);
      return false;
    }
  };
  return (
    <Sheet visible={visible} onDismiss={close} title={t('Change your password')}>
      <SheetScroll contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
        <TextField label={ACCOUNT_WORDS.currentPassword} kind="password" value={current} onChangeText={setCurrent} field={form.field('current')} autoFocus revealLabels={SHOW_PASSWORD()} />
        <TextField label={ACCOUNT_WORDS.newPassword} kind="newPassword" value={next} onChangeText={setNext} field={form.field('next')} help={accountFieldHelp('newPassword')} revealLabels={SHOW_PASSWORD()} />
      </SheetScroll>
      <FormFoot message={form.message}>
        <Button kind="text" label={t('Cancel')} onPress={close} />
        <Button label={t('Change')} busy={form.busy} onPress={() => void form.submit(save)} />
      </FormFoot>
    </Sheet>
  );
}

/** The devices signed in: this one first, the others by their last request, each signed out from here (`onEnd` asks first). */
function DevicesSection({ version, onEnd }: { version: number; onEnd: (session: SessionView) => void }) {
  const server = useSettingsStore(selectServer)!;
  const now = useMinute();
  const [sessions, setSessions] = useState<readonly SessionView[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const load = useCallback((): void => {
    fetchSessions(server).then(
      list => {
        setSessions([...list].sort((a, b) => Number(b.current) - Number(a.current) || b.lastSeenAt - a.lastSeenAt));
        setFailed(null);
      },
      failure => setFailed(failureOf(failure)),
    );
  }, [server]);
  useEffect(load, [load, version]);
  return (
    <Section title={t('Your devices')} info={t('Every phone app and browser signed in to your account. Sign out one you lost or no longer use: it will ask for your password again.')}>
      {sessions === null ? (
        <ListRow icon="info" title={failed ?? t('Reading your devices…')} onPress={failed ? load : undefined} />
      ) : (
        sessions.map(session => (
          <ListRow
            key={session.id}
            icon={session.app === 'web' ? 'globe' : 'phone'}
            title={deviceWords(session)}
            supporting={sessionMeta(session, now)}
            trailing={session.current ? undefined : <Button kind="dangerText" small label={ACCOUNT_WORDS.signOut} onPress={() => onEnd(session)} />}
          />
        ))
      )}
    </Section>
  );
}

/** A phone connected with the server key, before accounts: the first account's, until it signs in. */
function ServerKeySection() {
  const styles = useThemedStyles(makeStyles);
  const server = useSettingsStore(selectServer)!;
  const [busy, setBusy] = useState(false);
  const signInNow = async (): Promise<void> => {
    setBusy(true);
    try {
      // Whose records this phone holds (the first account's), so signing in as that person keeps them.
      await fetchMe(server).catch(() => null);
      // The key this phone held, offered if the first account is still to be made (never a session's token).
      rememberServerKey(server.url, server.token);
      forgetSession(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section>
      <ListRow icon="key" title={t('Connected with the server key')} supporting={t('Your server has accounts now: sign in with yours, so each person keeps their own data and this phone can be signed out on its own.')} />
      <View style={styles.buttons}>
        <Button icon="key" label={ACCOUNT_WORDS.signIn} busy={busy} onPress={() => void signInNow()} />
      </View>
    </Section>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    // An amount, in tabular figures.
    figure: { fontVariant: ['tabular-nums'] },
    fill: { flex: 1 },
    content: { padding: 12, paddingBottom: 48, gap: 20 },
    person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingVertical: 8 },
    personText: { flex: 1, gap: 2 },
    fields: { gap: 14, paddingHorizontal: 16, paddingBottom: 12 },
    field: { gap: 6 },
    fieldLabel: { marginLeft: 4 },
    buttons: { flexDirection: 'row', paddingHorizontal: 16, paddingBottom: 12 },
    sheetBody: { gap: 14, paddingHorizontal: SHEET_INSET, paddingBottom: 16 },
  });
