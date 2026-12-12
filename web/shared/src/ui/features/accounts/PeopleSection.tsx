/**
 * The Administration's « Personnes » (the phone's `PeopleSection`): who has an account, adding
 * someone (a temporary password said once, replaced at their first sign-in), and for each person
 * their role, a new temporary password, disabling and deleting with all they hold; and whether the
 * sign-in screen shows the faces. An admin's own account is changed from « Compte » instead.
 */
import { useCallback, useEffect, useId, useState } from 'react';

import { t } from '@unlease/core/i18n';
import { ACCOUNT_WORDS, accountFieldHelp, accountProblem, personMeta, ROLE_NAMES, temporaryPasswordLead } from '@unlease/core/services/accounts';
import { plural } from '@unlease/core/services/format';
import { ROLES, usernameFrom, type Role, type UserSummary } from '@unlease/core/sync/accounts';

import { createUser, deleteUser, fetchUsers, fetchUsersSettings, resetUserPassword, saveUsersSettings, updateUser } from '../../../app/accounts';
import { useMinute } from '../../../app/hooks/useMinute';
import { selectAccount, useSettingsStore, type ServerConfig } from '../../../app/store/settings';
import { showError, showSnack } from '../../../app/store/ui';
import { Button } from '../../components/Button';
import { SwitchMark } from '../../components/Checkbox';
import { Confirm, DialogFrame } from '../../components/Dialog';
import { FormMessage } from '../../components/FormMessage';
import { Icon } from '../../components/Icon';
import { IconButton } from '../../components/IconButton';
import { Layer } from '../../components/Layer';
import layers from '../../components/layers.module.css';
import { PersonTile } from '../../components/PersonTile';
import { Segmented } from '../../components/Segmented';
import { TextField } from '../../components/TextField';
import { useForm } from '../../components/useForm';
import { GroupHead } from '../settings/GroupHead';
import { StatusRow } from '../settings/Section';
import styles from '../settings/settings.module.css';
import accountStyles from './accounts.module.css';

const failureOf = (failure: unknown): string => (failure instanceof Error ? failure.message : t('Server unreachable'));

const ROLE_OPTIONS = () => ROLES.map(role => ({ value: role, label: ROLE_NAMES[role] }));

type Open = { readonly kind: 'add' } | { readonly kind: 'person'; readonly id: string } | { readonly kind: 'password'; readonly name: string; readonly password: string } | null;

export function PeopleSection({ server, onChange }: { server: ServerConfig; onChange?: () => void }) {
  const me = useSettingsStore(selectAccount);
  const now = useMinute();
  const [people, setPeople] = useState<readonly UserSummary[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [showProfiles, setShowProfiles] = useState<boolean | null>(null);
  const [open, setOpen] = useState<Open>(null);

  const load = useCallback((): void => {
    fetchUsers(server).then(
      list => {
        setPeople(list);
        setFailed(null);
      },
      failure => setFailed(failureOf(failure)),
    );
  }, [server]);
  useEffect(() => {
    load();
    fetchUsersSettings(server).then(
      settings => setShowProfiles(settings.showProfiles),
      () => setShowProfiles(null),
    );
  }, [server, load]);

  const changed = (): void => {
    load();
    onChange?.();
  };

  const toggleProfiles = (): void => {
    if (showProfiles === null) return;
    const next = !showProfiles;
    setShowProfiles(next);
    saveUsersSettings(server, next).then(
      settings => setShowProfiles(settings.showProfiles),
      failure => {
        setShowProfiles(!next);
        showError(failureOf(failure));
      },
    );
  };

  const person = open?.kind === 'person' ? (people?.find(one => one.id === open.id) ?? null) : null;

  if (people === null) {
    return failed ? (
      <StatusRow tone="danger" title={t('People unavailable')} meta={failed}>
        <Button kind="text" small onClick={load}>
          {t('Try again')}
        </Button>
      </StatusRow>
    ) : (
      <p className={`${styles.block} t-meta`}>{t('Reading who is here…')}</p>
    );
  }

  return (
    <>
      <StatusRow tone="ok" title={plural(people.length, 'person', 'people')} meta={t('Each with their own data')} />
      <ul className={accountStyles.list} aria-label={ACCOUNT_WORDS.people}>
        {people.map(one => (
          <li key={one.id}>
            <button type="button" className={styles.row} onClick={() => setOpen({ kind: 'person', id: one.id })} data-receded={one.disabled || undefined}>
              <PersonTile person={one} size={36} />
              <span className={styles.rowText}>
                <span className="t-body">
                  {one.name}
                  {one.id === me?.id ? <span className={accountStyles.you}> · {t('you')}</span> : null}
                </span>
                <span className="t-meta">{personMeta(one, now)}</span>
              </span>
              <Icon name="chevronRight" size={20} />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className={styles.row} onClick={() => setOpen({ kind: 'add' })}>
        <Icon name="personPlus" size={24} />
        <span className={styles.rowText}>
          <span className="t-body">{t('Add a person')}</span>
          <span className="t-meta">{t('Their own account and data; a temporary password to give them.')}</span>
        </span>
      </button>
      <GroupHead title={t('Signing in')} />
      <button type="button" role="switch" aria-checked={showProfiles === true} aria-disabled={showProfiles === null || undefined} className={styles.row} onClick={toggleProfiles}>
        <Icon name="people" size={24} />
        <span className={styles.rowText}>
          <span className="t-body">{t('Show the people at sign-in')}</span>
          <span className="t-meta">{showProfiles === false ? t('Hidden: each person types their username.') : t('Each device shows the faces: a tap, then the password.')}</span>
        </span>
        <SwitchMark checked={showProfiles === true} />
      </button>

      <Layer open={open?.kind === 'add'} onDismiss={() => setOpen(null)} labelledBy="add-person-title">
        <AddPerson
          server={server}
          onClose={() => setOpen(null)}
          onCreated={(name, password) => {
            changed();
            if (password) setOpen({ kind: 'password', name, password });
            else {
              setOpen(null);
              showSnack(t('{name} can sign in', { name }), undefined, { tone: 'success' });
            }
          }}
        />
      </Layer>
      <Layer open={open?.kind === 'person' && person !== null} onDismiss={() => setOpen(null)} labelledBy="person-title">
        {person ? (
          <PersonDialog
            server={server}
            person={person}
            self={person.id === me?.id}
            onClose={() => setOpen(null)}
            onChanged={changed}
            onPassword={password => setOpen({ kind: 'password', name: person.name, password })}
          />
        ) : null}
      </Layer>
      <Layer open={open?.kind === 'password'} onDismiss={() => setOpen(null)} labelledBy="temporary-title">
        {open?.kind === 'password' ? <TemporaryPassword name={open.name} password={open.password} onClose={() => setOpen(null)} /> : null}
      </Layer>
    </>
  );
}

function AddPerson({ server, onClose, onCreated }: { server: ServerConfig; onClose: () => void; onCreated: (name: string, temporaryPassword: string | null) => void }) {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [ownUsername, setOwnUsername] = useState(false);
  const [role, setRole] = useState<Role>('member');
  const shownUsername = ownUsername ? username : usernameFrom(name);
  const form = useForm({ name: accountProblem('name', name), username: accountProblem('username', shownUsername) });
  const save = async (): Promise<boolean> => {
    try {
      const created = await createUser(server, { name: name.trim(), username: shownUsername.trim().toLowerCase(), role });
      onCreated(created.user.name, created.temporaryPassword);
      return true;
    } catch (failure) {
      const message = failureOf(failure);
      form.fail(/username/i.test(message) || /utilisateur/i.test(message) ? 'username' : null, message);
      return false;
    }
  };
  return (
    <DialogFrame
      title={t('Add a person')}
      titleId="add-person-title"
      onClose={onClose}
      className={layers.dialog}
      onSubmit={form.onSubmit(save)}
      foot={
        <>
          <Button kind="text" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button type="submit" icon="personPlus" busy={form.busy}>
            {t('Add')}
          </Button>
        </>
      }
    >
      <TextField label={t('Name')} kind="person" value={name} onChange={setName} field={form.field('name')} autoFocus />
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
      <Segmented label={t('Role')} value={role} onChange={setRole} options={ROLE_OPTIONS()} />
      <p className="t-meta">{role === 'admin' ? t('An admin runs the server: its settings, its backups, the people.') : t('A member uses the apps with their own data, and shares what they choose.')}</p>
      <FormMessage form={form} />
    </DialogFrame>
  );
}

/** One person: their role, a new temporary password, disabling, deleting. */
function PersonDialog({ server, person, self, onClose, onChanged, onPassword }: { server: ServerConfig; person: UserSummary; self: boolean; onClose: () => void; onChanged: () => void; onPassword: (password: string) => void }) {
  const now = useMinute();
  const [asking, setAsking] = useState<'reset' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const act = async (work: () => Promise<unknown>, said?: string): Promise<void> => {
    setBusy(true);
    try {
      await work();
      onChanged();
      if (said) showSnack(said, undefined, { tone: 'success' });
    } catch (failure) {
      showError(failureOf(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <DialogFrame title={person.name} titleId="person-title" onClose={onClose} className={layers.dialog} kind="list">
      <div className={accountStyles.person}>
        <PersonTile person={person} size={56} />
        <div className={accountStyles.personText}>
          <span className="t-title" id={titleId}>
            {person.name}
          </span>
          <span className="t-meta">{personMeta(person, now)}</span>
        </div>
      </div>
      {self ? (
        <p className={`${styles.block} t-meta`}>{t('Your own account: change your name, colour and password in Settings, Account.')}</p>
      ) : (
        <>
          <div className={styles.block}>
            <Segmented label={t('Role')} value={person.role} onChange={role => void act(() => updateUser(server, person.id, { role }), t('{name} is now {role}', { name: person.name, role: ROLE_NAMES[role].toLocaleLowerCase() }))} options={ROLE_OPTIONS()} />
          </div>
          <button type="button" className={styles.row} disabled={busy} onClick={() => setAsking('reset')}>
            <Icon name="key" size={24} />
            <span className={styles.rowText}>
              <span className="t-body">{t('Give a new temporary password')}</span>
              <span className="t-meta">{t('Every device of theirs is signed out; they choose their own at the next sign-in.')}</span>
            </span>
          </button>
          <button type="button" role="switch" aria-checked={person.disabled} className={styles.row} disabled={busy} onClick={() => void act(() => updateUser(server, person.id, { disabled: !person.disabled }), person.disabled ? t('{name} can sign in again', { name: person.name }) : t('{name} is disabled', { name: person.name }))}>
            <Icon name="lock" size={24} />
            <span className={styles.rowText}>
              <span className="t-body">{t('Disabled')}</span>
              <span className="t-meta">{t('Signed out everywhere, and cannot sign in; their data stays.')}</span>
            </span>
            <SwitchMark checked={person.disabled} />
          </button>
          {person.founding ? null : (
            <button type="button" className={styles.row} disabled={busy} onClick={() => setAsking('delete')}>
              <Icon name="trash" size={24} />
              <span className={`${styles.rowText} ${styles.error} t-body`}>{t('Delete the account')}</span>
            </button>
          )}
        </>
      )}
      <Confirm
        open={asking === 'reset'}
        title={t('A new password for {name}?', { name: person.name })}
        message={t('Their devices are signed out at once. You will see the temporary password once, to give them.')}
        confirmLabel={t('Make one')}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          void act(async () => onPassword(await resetUserPassword(server, person.id)));
        }}
      />
      <Confirm
        open={asking === 'delete'}
        title={t('Delete {name}’s account?', { name: person.name })}
        message={t('Their notes, pages, contacts, events, tasks and files leave the server for good, and what they shared is no longer shared. Backups made before keep them.')}
        confirmLabel={t('Delete')}
        danger
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          void act(
            () => deleteUser(server, person.id),
            t('{name}’s account is deleted', { name: person.name }),
          ).then(onClose);
        }}
      />
    </DialogFrame>
  );
}

/** A temporary password, said once: large, selectable, with its copy button. */
function TemporaryPassword({ name, password, onClose }: { name: string; password: string; onClose: () => void }) {
  const copy = (): void => {
    void navigator.clipboard?.writeText(password).then(
      () => showSnack(t('Password copied'), undefined, { tone: 'success' }),
      () => showError(t('Copy refused by the browser')),
    );
  };
  return (
    <DialogFrame
      title={t('{name}’s temporary password', { name })}
      titleId="temporary-title"
      onClose={onClose}
      className={layers.dialog}
      foot={<Button onClick={onClose}>{t('Done')}</Button>}
    >
      <p className="t-body">{temporaryPasswordLead(name)}</p>
      <div className={accountStyles.secret}>
        <span>{password}</span>
        <IconButton icon="copy" label={t('Copy the password')} onClick={copy} />
      </div>
    </DialogFrame>
  );
}
