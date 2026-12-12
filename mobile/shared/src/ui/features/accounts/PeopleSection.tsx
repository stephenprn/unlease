/**
 * The Administration's « Personnes » (the web's `PeopleSection`): who has an account, adding someone
 * (a temporary password said once, replaced at their first sign-in), and for each person their role,
 * a new temporary password, disabling and deleting with all they hold; and whether the sign-in
 * screen shows the faces. An admin's own account is changed from « Compte » instead.
 *
 * Its sheets draw in place, so they live at the screen's root: the hook gives the section's body and
 * its overlays apart (`body`, `overlays`), the Administration lays each where it goes.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { ACCOUNT_WORDS, accountFieldHelp, accountProblem, personMeta, ROLE_NAMES, temporaryPasswordLead } from '@unlease/core/services/accounts';
import { plural } from '@unlease/core/services/format';
import { ROLES, usernameFrom, type Role, type UserSummary } from '@unlease/core/sync/accounts';
import { SHAPES } from '@unlease/design/shapes';
import { createUser, deleteUser, fetchUsers, fetchUsersSettings, resetUserPassword, saveUsersSettings, updateUser } from '@shared/app/accounts';
import { useMinute } from '@shared/app/hooks/useMinute';
import { selectAccount, useSettingsStore, type ServerConfig } from '@shared/app/store/settingsStore';
import { showSnack } from '@shared/app/store/uiStore';
import { copyText } from '@shared/platform/clipboard';

import { AppText, Button, FormFoot, Icon, IconButton, ListRow, Organic, PersonTile, Segmented, Sheet, SHEET_INSET, SheetScroll, TextField, useForm } from '../../components';
import { corners } from '../../theme/shape';
import { useTheme, useThemedStyles } from '../../theme/ThemeProvider';
import type { Theme } from '../../theme/theme';
import type { AdminOverlays } from '../admin/overlays';
import { StatusRow } from '../admin/StatusRow';
import { SwitchRow } from '../appearance/SwitchRow';
import { GroupHead } from '../settings/GroupHead';

const failureOf = (failure: unknown): string => (failure instanceof Error ? failure.message : t('Server unreachable'));

const roleOptions = () => ROLES.map(role => ({ value: role, label: ROLE_NAMES[role] }));

type Open = { readonly kind: 'add' } | { readonly kind: 'person'; readonly id: string } | { readonly kind: 'password'; readonly name: string; readonly password: string } | null;

export interface PeopleSection {
  /** The section's rows, in its sheet of the Administration. */
  readonly body: React.ReactNode;
  /** Its sheets, at the screen's root. */
  readonly overlays: React.ReactNode;
}

/** `active`: the section is shown; nothing is asked while it is not. `onChange`: the people changed (the home's count). */
export function usePeopleSection(server: ServerConfig | null, active: boolean, ask: AdminOverlays['ask'], onChange?: () => void): PeopleSection {
  const theme = useTheme();
  const me = useSettingsStore(selectAccount);
  const now = useMinute();
  const [people, setPeople] = useState<readonly UserSummary[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [showProfiles, setShowProfiles] = useState<boolean | null>(null);
  const [open, setOpen] = useState<Open>(null);
  // Kept after a sheet closes, so it plays its exit with what it showed.
  const [shownPerson, setShownPerson] = useState<string | null>(null);
  const [shownPassword, setShownPassword] = useState<{ readonly name: string; readonly password: string } | null>(null);

  const load = useCallback((): void => {
    if (!server) return;
    fetchUsers(server).then(
      list => {
        setPeople(list);
        setFailed(null);
      },
      failure => setFailed(failureOf(failure)),
    );
  }, [server]);
  useEffect(() => {
    if (!active || !server) return;
    load();
    fetchUsersSettings(server).then(
      settings => setShowProfiles(settings.showProfiles),
      () => setShowProfiles(null),
    );
  }, [active, server, load]);

  const changed = (): void => {
    load();
    onChange?.();
  };

  const toggleProfiles = (next: boolean): void => {
    if (showProfiles === null || !server) return;
    setShowProfiles(next);
    saveUsersSettings(server, next).then(
      settings => setShowProfiles(settings.showProfiles),
      failure => {
        setShowProfiles(!next);
        showSnack(failureOf(failure), undefined, { tone: 'error' });
      },
    );
  };

  const openPerson = (id: string): void => {
    setShownPerson(id);
    setOpen({ kind: 'person', id });
  };
  const showPassword = (name: string, password: string): void => {
    setShownPassword({ name, password });
    setOpen({ kind: 'password', name, password });
  };

  const person = shownPerson ? (people?.find(one => one.id === shownPerson) ?? null) : null;

  const body =
    people === null ? (
      failed ? (
        <StatusRow line={{ tone: 'danger', title: t('People unavailable'), meta: failed }}>
          <Button kind="text" small label={t('Try again')} onPress={load} />
        </StatusRow>
      ) : (
        <ListRow icon="people" title={t('Reading who is here…')} />
      )
    ) : (
      <>
        <StatusRow line={{ tone: 'ok', title: plural(people.length, 'person', 'people'), meta: t('Each with their own data') }} />
        {people.map(one => (
          <ListRow
            key={one.id}
            leading={
              <View style={one.disabled ? styles.receded : null}>
                <PersonTile person={one} size={36} />
              </View>
            }
            title={one.id === me?.id ? `${one.name} · ${t('you')}` : one.name}
            supporting={personMeta(one, now)}
            trailing={<Icon name="chevronRight" size={20} color={theme.color.inkMuted} />}
            onPress={() => openPerson(one.id)}
          />
        ))}
        <ListRow icon="personPlus" title={t('Add a person')} supporting={t('Their own account and data; a temporary password to give them.')} onPress={() => setOpen({ kind: 'add' })} />
        <GroupHead title={t('Signing in')} />
        <SwitchRow
          icon="people"
          title={t('Show the people at sign-in')}
          supporting={showProfiles === false ? t('Hidden: each person types their username.') : t('Each device shows the faces: a tap, then the password.')}
          value={showProfiles === true}
          disabled={showProfiles === null}
          onChange={toggleProfiles}
        />
      </>
    );

  const overlays = server ? (
    <>
      <AddPersonSheet
        visible={open?.kind === 'add'}
        server={server}
        onDismiss={() => setOpen(null)}
        onCreated={(name, password) => {
          changed();
          if (password) showPassword(name, password);
          else {
            setOpen(null);
            showSnack(t('{name} can sign in', { name }), undefined, { tone: 'success' });
          }
        }}
      />
      <PersonSheet
        visible={open?.kind === 'person' && person !== null}
        server={server}
        person={person}
        self={person !== null && person.id === me?.id}
        now={now}
        ask={ask}
        onDismiss={() => setOpen(null)}
        onChanged={changed}
        onPassword={password => person && showPassword(person.name, password)}
      />
      <TemporaryPasswordSheet visible={open?.kind === 'password'} shown={shownPassword} onDismiss={() => setOpen(null)} />
    </>
  ) : null;

  return { body, overlays };
}

function AddPersonSheet({ visible, server, onDismiss, onCreated }: { visible: boolean; server: ServerConfig; onDismiss: () => void; onCreated: (name: string, temporaryPassword: string | null) => void }) {
  const styles = useThemedStyles(makeStyles);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [ownUsername, setOwnUsername] = useState(false);
  const [role, setRole] = useState<Role>('member');
  const shownUsername = ownUsername ? username : usernameFrom(name);
  const form = useForm({ name: accountProblem('name', name), username: accountProblem('username', shownUsername) }, { order: ['name', 'username'] });

  // Each opening starts blank.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setName('');
      setUsername('');
      setOwnUsername(false);
      setRole('member');
      form.reset();
    }
  }

  const save = async (): Promise<boolean> => {
    try {
      const created = await createUser(server, { name: name.trim(), username: shownUsername.trim().toLowerCase(), role });
      onCreated(created.user.name, created.temporaryPassword);
      return true;
    } catch (failure) {
      const message = failureOf(failure);
      form.fail(/username|utilisateur/i.test(message) ? 'username' : null, message);
      return false;
    }
  };

  return (
    <Sheet visible={visible} onDismiss={onDismiss} title={t('Add a person')} tall>
      <SheetScroll contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <TextField label={t('Name')} kind="person" value={name} onChangeText={setName} field={form.field('name')} autoFocus />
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
        <View style={styles.field}>
          <AppText variant="metaStrong" style={styles.fieldLabel}>
            {t('Role')}
          </AppText>
          <Segmented label={t('Role')} value={role} onChange={setRole} options={roleOptions()} />
        </View>
        <AppText variant="meta">{role === 'admin' ? t('An admin runs the server: its settings, its backups, the people.') : t('A member uses the apps with their own data, and shares what they choose.')}</AppText>
      </SheetScroll>
      <FormFoot message={form.message}>
        <Button kind="text" label={t('Cancel')} onPress={onDismiss} />
        <Button icon="personPlus" label={t('Add')} busy={form.busy} onPress={() => void form.submit(save)} />
      </FormFoot>
    </Sheet>
  );
}

/** One person: their role, a new temporary password, disabling, deleting. */
function PersonSheet({
  visible,
  server,
  person,
  self,
  now,
  ask,
  onDismiss,
  onChanged,
  onPassword,
}: {
  visible: boolean;
  server: ServerConfig;
  person: UserSummary | null;
  self: boolean;
  now: number;
  ask: AdminOverlays['ask'];
  onDismiss: () => void;
  onChanged: () => void;
  onPassword: (password: string) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const [busy, setBusy] = useState(false);
  const act = async (work: () => Promise<unknown>, said?: string): Promise<boolean> => {
    setBusy(true);
    try {
      await work();
      onChanged();
      if (said) showSnack(said, undefined, { tone: 'success' });
      return true;
    } catch (failure) {
      showSnack(failureOf(failure), undefined, { tone: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet visible={visible} onDismiss={onDismiss} title={person?.name}>
      {person ? (
        <SheetScroll contentContainerStyle={styles.list}>
          <View style={styles.person}>
            <PersonTile person={person} size={56} />
            <View style={styles.personText}>
              <AppText variant="title">{person.name}</AppText>
              <AppText variant="meta">{personMeta(person, now)}</AppText>
            </View>
          </View>
          {self ? (
            <AppText variant="meta" style={styles.inset}>
              {t('Your own account: change your name, colour and password in Settings, Account.')}
            </AppText>
          ) : (
            <>
              <View style={styles.inset}>
                <Segmented
                  label={t('Role')}
                  value={person.role}
                  disabled={busy}
                  onChange={role => void act(() => updateUser(server, person.id, { role }), t('{name} is now {role}', { name: person.name, role: ROLE_NAMES[role].toLocaleLowerCase() }))}
                  options={roleOptions()}
                />
              </View>
              <ListRow
                icon="key"
                title={t('Give a new temporary password')}
                supporting={t('Every device of theirs is signed out; they choose their own at the next sign-in.')}
                disabled={busy}
                onPress={() =>
                  ask({
                    title: t('A new password for {name}?', { name: person.name }),
                    message: t('Their devices are signed out at once. You will see the temporary password once, to give them.'),
                    confirmLabel: t('Make one'),
                    run: () => void act(async () => onPassword(await resetUserPassword(server, person.id))),
                  })
                }
              />
              <SwitchRow
                icon="lock"
                title={t('Disabled')}
                supporting={t('Signed out everywhere, and cannot sign in; their data stays.')}
                value={person.disabled}
                disabled={busy}
                onChange={disabled => void act(() => updateUser(server, person.id, { disabled }), disabled ? t('{name} is disabled', { name: person.name }) : t('{name} can sign in again', { name: person.name }))}
              />
              {person.founding ? null : (
                <ListRow
                  icon="trash"
                  title={t('Delete the account')}
                  danger
                  disabled={busy}
                  onPress={() =>
                    ask({
                      title: t('Delete {name}’s account?', { name: person.name }),
                      message: t('Their notes, pages, contacts, events, tasks and files leave the server for good, and what they shared is no longer shared. Backups made before keep them.'),
                      confirmLabel: t('Delete'),
                      danger: true,
                      run: () =>
                        void act(
                          () => deleteUser(server, person.id),
                          t('{name}’s account is deleted', { name: person.name }),
                        ).then(done => done && onDismiss()),
                    })
                  }
                />
              )}
            </>
          )}
        </SheetScroll>
      ) : null}
    </Sheet>
  );
}

/** A temporary password, said once: large, tabular, selectable, with its copy button, on the well. */
function TemporaryPasswordSheet({ visible, shown, onDismiss }: { visible: boolean; shown: { readonly name: string; readonly password: string } | null; onDismiss: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const copy = (): void => {
    if (!shown) return;
    void copyText(shown.password).then(copied =>
      copied ? showSnack(t('Password copied'), undefined, { tone: 'success' }) : showSnack(t('Copy refused by the phone'), undefined, { tone: 'error' }),
    );
  };
  return (
    <Sheet visible={visible} onDismiss={onDismiss} title={shown ? t('{name}’s temporary password', { name: shown.name }) : undefined}>
      {shown ? (
        <SheetScroll contentContainerStyle={styles.body}>
          <AppText variant="body">{temporaryPasswordLead(shown.name)}</AppText>
          <Organic style={styles.secret}>
            <AppText variant="title" selectable style={styles.secretText}>
              {shown.password}
            </AppText>
            <IconButton icon="copy" label={t('Copy the password')} onPress={copy} />
          </Organic>
        </SheetScroll>
      ) : null}
      <FormFoot>
        <Button label={t('Done')} onPress={onDismiss} />
      </FormFoot>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  // A disabled person reads quieter.
  receded: { opacity: 0.5 },
});

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    body: { gap: 14, paddingHorizontal: SHEET_INSET, paddingBottom: 16 },
    list: { paddingBottom: 16, gap: 4 },
    inset: { paddingHorizontal: SHEET_INSET, paddingVertical: 8 },
    person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: SHEET_INSET - 8, paddingVertical: 8 },
    personText: { flex: 1, gap: 2 },
    field: { gap: 6 },
    fieldLabel: { marginLeft: 4 },
    secret: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingRight: 4, paddingVertical: 8, backgroundColor: theme.color.paperHigh, ...corners(SHAPES.small) },
    secretText: { flex: 1, fontVariant: ['tabular-nums'], letterSpacing: 0.5 },
  });
