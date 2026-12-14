/**
 * « Partager » for a note or a collection, a list, an event, a page (the phone's `ShareSheet`): for
 * its owner, the people it is shared with, each « Peut modifier » or « Peut voir », the server's
 * other people to add, and « Arrêter le partage »; for a member, who shared it and with whom, their
 * own right, and « Quitter ». Saved on « Enregistrer »; what each person keeps to themselves (where
 * they pin, file or colour it) is said once, under the people.
 */
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';

import { t, tx } from '@unlease/core/i18n';
import type { Person } from '@unlease/core/sync/accounts';
import type { RecordRef } from '@unlease/core/sync/schema';
import { isShareableId, type ShareInfo, type ShareRole } from '@unlease/core/sync/sharing';

import { fetchDirectory } from '../../../app/accounts';
import { leaveShare, saveShare, stopSharing } from '../../../app/sharing';
import { selectAccount, selectServer, useSettingsStore } from '../../../app/store/settings';
import { useRootShares, useShareFor } from '../../../app/store/shares';
import { showError, showSnack } from '../../../app/store/ui';
import { flushNow } from '../../../app/sync/loop';
import { Button } from '../../components/Button';
import { CheckMark } from '../../components/Checkbox';
import { Confirm, DialogFrame } from '../../components/Dialog';
import { EmptyLine } from '../../components/EmptyLine';
import { Layer } from '../../components/Layer';
import type { MenuItem } from '../../components/Menu';
import layers from '../../components/layers.module.css';
import { PersonTile } from '../../components/PersonTile';
import { Segmented } from '../../components/Segmented';
import { GroupHead } from '../settings/GroupHead';
import settings from '../settings/settings.module.css';
import styles from './sharing.module.css';

const ROLE_WORDS: Record<ShareRole, string> = { editor: tx('Can edit'), viewer: tx('Can view') };

const failureOf = (failure: unknown): string => (failure instanceof Error ? failure.message : t('Server unreachable'));

export interface ShareDialogProps {
  readonly open: boolean;
  readonly root: RecordRef;
  /** What is shared, in words (« Courses », « Voyage à Lisbonne »). */
  readonly title: string;
  /** What each person keeps to themselves on it, in a sentence (the app's own). */
  readonly personal: string;
  readonly onClose: () => void;
}

export function ShareDialog({ open, root, title, personal, onClose }: ShareDialogProps) {
  return (
    <Layer open={open} onDismiss={onClose} labelledBy="share-title">
      <ShareBody root={root} title={title} personal={personal} onClose={onClose} />
    </Layer>
  );
}

function ShareBody({ root, title, personal, onClose }: Omit<ShareDialogProps, 'open'>) {
  const share = useShareFor(root);
  // Only the shared record itself is shared from here: a line inside a shared note is its note's.
  const own = share && (share.root.type !== root.type || share.root.id !== root.id) ? null : share;
  if (share && share.role !== 'owner') return <MemberView share={share} title={title} personal={personal} onClose={onClose} />;
  return <OwnerView root={root} share={own} title={title} personal={personal} onClose={onClose} />;
}

function OwnerView({ root, share, title, personal, onClose }: { root: RecordRef; share: ShareInfo | null; title: string; personal: string; onClose: () => void }) {
  const server = useSettingsStore(selectServer);
  const me = useSettingsStore(selectAccount);
  const [people, setPeople] = useState<readonly Person[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ReadonlyMap<string, ShareRole>>(() => new Map(share?.members.map(member => [member.person.id, member.role]) ?? []));
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const titleId = useId();

  useEffect(() => {
    if (!server?.token) return;
    let live = true;
    fetchDirectory(server).then(
      list => live && setPeople(list),
      failure => live && setFailed(failureOf(failure)),
    );
    return () => {
      live = false;
    };
  }, [server]);

  const others = useMemo(() => (people ?? []).filter(person => person.id !== me?.id), [people, me]);
  const members = others.filter(person => chosen.has(person.id));
  const rest = others.filter(person => !chosen.has(person.id));
  const changed = share === null ? chosen.size > 0 : chosen.size !== share.members.length || share.members.some(member => chosen.get(member.person.id) !== member.role);

  const toggle = (person: Person): void => {
    const next = new Map(chosen);
    if (next.has(person.id)) next.delete(person.id);
    else next.set(person.id, 'editor');
    setChosen(next);
  };
  const setRole = (person: Person, role: ShareRole): void => setChosen(new Map(chosen).set(person.id, role));

  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      // What was just made here reaches the server first: it shares what it holds.
      await flushNow().catch(() => undefined);
      // Someone no longer on the server (disabled, deleted) is left out, never sent again.
      const known = new Set(others.map(person => person.id));
      await saveShare(root, [...chosen].filter(([userId]) => known.has(userId)).map(([userId, role]) => ({ userId, role })), share);
      showSnack(chosen.size === 0 ? t('No longer shared') : t('Shared with {people}', { people: members.map(person => person.name).join(', ') }), undefined, { tone: 'success' });
      onClose();
    } catch (failure) {
      showError(failureOf(failure));
    } finally {
      setBusy(false);
    }
  };

  if (!me || me.serverKey) {
    return (
      <DialogFrame title={t('Share “{title}”', { title })} titleId="share-title" onClose={onClose} className={layers.dialog}>
        <p className="t-body">{t('Sign in with your account to share: each person of the server then finds it in their own apps.')}</p>
      </DialogFrame>
    );
  }

  return (
    <DialogFrame
      title={t('Share “{title}”', { title })}
      titleId="share-title"
      onClose={onClose}
      className={`${layers.dialog} ${styles.frame}`}
      kind="list"
      foot={
        <>
          {share ? (
            <Button kind="dangerText" className={styles.stop} onClick={() => setStopping(true)}>
              {t('Stop sharing')}
            </Button>
          ) : null}
          <Button kind="text" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button icon="people" busy={busy} disabled={!changed} onClick={() => void save()}>
            {share ? t('Save') : t('Share')}
          </Button>
        </>
      }
    >
      <p className={`${styles.lead} t-meta`} id={titleId}>
        {personal}
      </p>
      {people === null ? (
        <p className={`${styles.lead} t-meta`}>{failed ?? t('Reading who is here…')}</p>
      ) : others.length === 0 ? (
        <EmptyLine text={t('You are alone on this server: an admin adds people in the Administration.')} />
      ) : (
        <>
          {members.length > 0 ? <GroupHead title={t('Shared with')} /> : null}
          <ul className={styles.people}>
            {members.map(person => (
              <li key={person.id} className={styles.person}>
                <PersonTile person={person} size={36} />
                <span className={`${settings.rowText} t-body`}>{person.name}</span>
                <Segmented label={t('What {name} can do', { name: person.name })} value={chosen.get(person.id)!} onChange={role => setRole(person, role)} options={(['editor', 'viewer'] as const).map(role => ({ value: role, label: t(ROLE_WORDS[role]) }))} />
                <Button kind="text" small onClick={() => toggle(person)}>
                  {t('Remove')}
                </Button>
              </li>
            ))}
          </ul>
          {rest.length > 0 ? <GroupHead title={members.length > 0 ? t('Add someone') : t('People of the server')} /> : null}
          <ul className={styles.people}>
            {rest.map(person => (
              <li key={person.id}>
                <button type="button" role="checkbox" aria-checked={false} className={settings.row} onClick={() => toggle(person)}>
                  <PersonTile person={person} size={36} />
                  <span className={`${settings.rowText} t-body`}>{person.name}</span>
                  <CheckMark checked={false} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <Confirm
        open={stopping}
        title={t('Stop sharing “{title}”?', { title })}
        message={t('It leaves the others’ apps; it stays yours, as it is now.')}
        confirmLabel={t('Stop sharing')}
        danger
        onCancel={() => setStopping(false)}
        onConfirm={() => {
          setStopping(false);
          if (!share) return;
          stopSharing(share.id).then(
            () => {
              showSnack(t('No longer shared'), undefined, { tone: 'success' });
              onClose();
            },
            failure => showError(failureOf(failure)),
          );
        }}
      />
    </DialogFrame>
  );
}

function MemberView({ share, title, personal, onClose }: { share: ShareInfo; title: string; personal: string; onClose: () => void }) {
  const me = useSettingsStore(selectAccount);
  const [leaving, setLeaving] = useState(false);
  const others = share.members.filter(member => member.person.id !== me?.id);
  return (
    <DialogFrame
      title={title}
      titleId="share-title"
      onClose={onClose}
      className={`${layers.dialog} ${styles.frame}`}
      kind="list"
      foot={
        <>
          <Button kind="dangerText" className={styles.stop} onClick={() => setLeaving(true)}>
            {t('Leave')}
          </Button>
          <Button onClick={onClose}>{t('Done')}</Button>
        </>
      }
    >
      <p className={`${styles.lead} t-body`}>
        {share.role === 'viewer' ? t('{owner} shares it with you: you can view it.', { owner: share.owner.name }) : t('{owner} shares it with you: you can edit it.', { owner: share.owner.name })}
      </p>
      <p className={`${styles.lead} t-meta`}>{personal}</p>
      <ul className={styles.people}>
        <li className={styles.person}>
          <PersonTile person={share.owner} size={36} />
          <span className={`${settings.rowText} t-body`}>{share.owner.name}</span>
          <span className="t-meta">{t('Owner')}</span>
        </li>
        {others.map(member => (
          <li key={member.person.id} className={styles.person}>
            <PersonTile person={member.person} size={36} />
            <span className={`${settings.rowText} t-body`}>{member.person.name}</span>
            <span className="t-meta">{t(ROLE_WORDS[member.role])}</span>
          </li>
        ))}
      </ul>
      <Confirm
        open={leaving}
        title={t('Leave “{title}”?', { title })}
        message={t('It leaves your apps; {owner} keeps it, and can share it with you again.', { owner: share.owner.name })}
        confirmLabel={t('Leave')}
        danger
        onCancel={() => setLeaving(false)}
        onConfirm={() => {
          setLeaving(false);
          leaveShare(share.id).then(
            () => {
              showSnack(t('You left “{title}”', { title }), undefined, { tone: 'success' });
              onClose();
            },
            failure => showError(failureOf(failure)),
          );
        }}
      />
    </DialogFrame>
  );
}

/**
 * The faces of the others a record is shared with (its owner first for a member), small, at a card's
 * foot or in a bar: who else sees it, at a glance. Nothing when it is not shared.
 */
export function SharedFaces({ share, size = 22, max = 4 }: { share: ShareInfo | null; size?: number; max?: number }) {
  const me = useSettingsStore(selectAccount);
  if (!share) return null;
  const people = [share.owner, ...share.members.map(member => member.person)].filter(person => person.id !== me?.id);
  if (people.length === 0) return null;
  const shown = people.slice(0, max);
  const label = share.role === 'owner' ? t('Shared with {people}', { people: people.map(person => person.name).join(', ') }) : t('Shared by {owner}', { owner: share.owner.name });
  return (
    <span className={styles.faces} role="img" aria-label={label} data-tip={label}>
      {shown.map(person => (
        <PersonTile key={person.id} person={person} size={size} bare className={styles.face} />
      ))}
      {people.length > max ? <span className={`${styles.more} t-label-small`}>+{people.length - max}</span> : null}
    </span>
  );
}

/** The faces of a shared page, list, note or event on its row in a list or a tree; nothing when it is not shared itself. */
export function RootFaces({ type, id, size = 18, max = 2 }: { type: string; id: string; size?: number; max?: number }) {
  const share = useRootShares(type).get(id) ?? null;
  return share ? <SharedFaces share={share} size={size} max={max} /> : null;
}

/**
 * « Partager avec… » for an app's menu (a list's, an event's, a page's): its item, the dialog it
 * opens, and the share the record lies in. No item without an account (nothing to share with) or
 * for what cannot be shared (`root` null).
 */
export function useShareAction(root: RecordRef | null, title: string, personal: string): { readonly item: MenuItem | null; readonly dialog: ReactNode; readonly share: ShareInfo | null } {
  const [open, setOpen] = useState(false);
  const account = useSettingsStore(selectAccount);
  const share = useShareFor(root);
  // Inside something shared, the share is its holder's: a sub-page of a shared page is shared with it.
  const own = share && root && share.root.type === root.type && share.root.id === root.id ? share : null;
  const can = root !== null && isShareableId(root.id) && account !== null && !account.serverKey && (share === null || own !== null);
  const item: MenuItem | null = can ? { label: own ? t('Shared with…') : t('Share with people'), icon: 'people', onSelect: () => setOpen(true) } : null;
  const dialog = root && can ? <ShareDialog open={open} root={root} title={title} personal={personal} onClose={() => setOpen(false)} /> : null;
  return { item, dialog, share };
}
