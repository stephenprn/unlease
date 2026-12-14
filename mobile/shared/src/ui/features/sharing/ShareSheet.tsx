/**
 * « Partager » for a note or a collection, a list, an event, a page (the web's `ShareDialog`): for its
 * owner, the people it is shared with, each « Peut modifier » or « Peut voir », the server's other
 * people to add, and « Arrêter le partage »; for a member, who shared it and with whom, their own
 * right, and « Quitter ». Saved on « Partager » or « Enregistrer »; what each person keeps to
 * themselves (where they pin, file or colour it) is said once, under the title.
 *
 * Like every sheet it draws in place: the screen mounts it (and its confirmations) at its root,
 * through `useShareAction`, which also gives the menu's item and the member's « Quitter ».
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t, tx } from '@unlease/core/i18n';
import type { Person } from '@unlease/core/sync/accounts';
import type { RecordRef } from '@unlease/core/sync/schema';
import { isShareableId, type ShareInfo, type ShareRole } from '@unlease/core/sync/sharing';
import { SHAPES } from '@unlease/design/shapes';
import { fetchDirectory } from '@shared/app/accounts';
import { isRootOf, leaveShare, saveShare, stopSharing, useShareFor } from '@shared/app/sharing';
import { selectAccount, selectServer, useSettingsStore } from '@shared/app/store/settingsStore';
import { useRootShares } from '@shared/app/store/sharesStore';
import { showSnack } from '@shared/app/store/uiStore';
import { flushNow } from '@shared/app/sync/syncManager';

import { AppText, Button, CheckMark, Dialog, EmptyLine, FormFoot, ListRow, PersonTile, Segmented, Sheet, SHEET_INSET, SheetScroll, Tappable, type MenuItem } from '../../components';
import { corners } from '../../theme/shape';
import { useTheme, useThemedStyles } from '../../theme/ThemeProvider';
import { GroupHead } from '../settings/GroupHead';

const ROLE_WORDS: Record<ShareRole, string> = { editor: tx('Can edit'), viewer: tx('Can view') };
const ROLES: readonly ShareRole[] = ['editor', 'viewer'];

const failureOf = (failure: unknown): string => (failure instanceof Error ? failure.message : t('Server unreachable'));

export interface ShareSheetProps {
  readonly visible: boolean;
  readonly root: RecordRef;
  /** What is shared, in words (« Courses », « Voyage à Lisbonne »). */
  readonly title: string;
  /** What each person keeps to themselves on it, in a sentence (the app's own). */
  readonly personal: string;
  readonly onDismiss: () => void;
  /** A member asked to leave it (their « Quitter »): the screen confirms, through `useShareAction`. */
  readonly onLeave: () => void;
}

export function ShareSheet({ visible, root, title, personal, onDismiss, onLeave }: ShareSheetProps) {
  const share = useShareFor(root);
  const me = useSettingsStore(selectAccount);
  const [stopping, setStopping] = useState(false);
  // Only the shared record itself is shared from here: a line inside a shared note is its note's.
  const own = isRootOf(share, root) ? share : null;
  const member = share !== null && share.role !== 'owner';
  const signedIn = me !== null && !me.serverKey;
  const stop = (): void => {
    setStopping(false);
    if (!own) return;
    stopSharing(own.id).then(
      () => {
        showSnack(t('No longer shared'), undefined, { tone: 'success' });
        onDismiss();
      },
      failure => showSnack(failureOf(failure), undefined, { tone: 'error' }),
    );
  };
  return (
    <>
      <Sheet visible={visible} onDismiss={onDismiss} title={member ? title : t('Share “{title}”', { title })} tall={signedIn && !member}>
        {() =>
          !signedIn ? (
            <NotSignedIn onDismiss={onDismiss} />
          ) : member ? (
            <MemberView share={share} personal={personal} onDismiss={onDismiss} onLeave={onLeave} />
          ) : (
            <OwnerView visible={visible} root={root} share={own} personal={personal} onDismiss={onDismiss} onStop={() => setStopping(true)} />
          )
        }
      </Sheet>
      {/* At the screen's root with the sheet, over it. */}
      <Dialog visible={stopping} title={t('Stop sharing “{title}”?', { title })} message={t('It leaves the others’ apps; it stays yours, as it is now.')} confirmLabel={t('Stop sharing')} danger onCancel={() => setStopping(false)} onConfirm={stop} />
    </>
  );
}

function NotSignedIn({ onDismiss }: { onDismiss: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <>
      <SheetScroll contentContainerStyle={styles.body}>
        <AppText variant="body">{t('Sign in with your account to share: each person of the server then finds it in their own apps.')}</AppText>
      </SheetScroll>
      <FormFoot>
        <Button label={t('Done')} onPress={onDismiss} />
      </FormFoot>
    </>
  );
}

function OwnerView({ visible, root, share, personal, onDismiss, onStop }: { visible: boolean; root: RecordRef; share: ShareInfo | null; personal: string; onDismiss: () => void; onStop: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const server = useSettingsStore(selectServer);
  const me = useSettingsStore(selectAccount);
  const [people, setPeople] = useState<readonly Person[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ReadonlyMap<string, ShareRole>>(() => new Map(share?.members.map(member => [member.person.id, member.role]) ?? []));
  const [busy, setBusy] = useState(false);

  // Each opening starts from the share as it stands.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setChosen(new Map(share?.members.map(member => [member.person.id, member.role]) ?? []));
  }

  useEffect(() => {
    if (!visible || !server?.token) return;
    let live = true;
    fetchDirectory(server).then(
      list => {
        if (!live) return;
        setPeople(list);
        setFailed(null);
      },
      failure => live && setFailed(failureOf(failure)),
    );
    return () => {
      live = false;
    };
  }, [visible, server]);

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
    // Who is on the server is not known yet: nobody is taken for gone.
    if (people === null) return;
    setBusy(true);
    try {
      // What was just made here reaches the server first: it shares what it holds.
      await flushNow().catch(() => undefined);
      // Someone no longer on the server (disabled, deleted) is left out, never sent again.
      const known = new Set(others.map(person => person.id));
      await saveShare(root, [...chosen].filter(([userId]) => known.has(userId)).map(([userId, role]) => ({ userId, role })), share);
      showSnack(chosen.size === 0 ? t('No longer shared') : t('Shared with {people}', { people: members.map(person => person.name).join(', ') }), undefined, { tone: 'success' });
      onDismiss();
    } catch (failure) {
      showSnack(failureOf(failure), undefined, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SheetScroll contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <AppText variant="meta" style={styles.lead}>
          {personal}
        </AppText>
        {people === null ? (
          <ListRow icon={failed ? 'cloudOff' : 'people'} title={failed ?? t('Reading who is here…')} />
        ) : others.length === 0 ? (
          <EmptyLine glyph="people" text={t('You are alone on this server: an admin adds people in the Administration.')} style={styles.lead} />
        ) : (
          <>
            {members.length > 0 ? <GroupHead title={t('Shared with')} /> : null}
            {members.map(person => (
              <View key={person.id} style={styles.member}>
                <View style={styles.memberHead}>
                  <PersonTile person={person} size={36} />
                  <AppText variant="body" numberOfLines={1} style={styles.grow}>
                    {person.name}
                  </AppText>
                  <Button kind="text" small label={t('Remove')} onPress={() => toggle(person)} />
                </View>
                <View style={styles.role}>
                  <Segmented label={t('What {name} can do', { name: person.name })} value={chosen.get(person.id)!} onChange={role => setRole(person, role)} options={ROLES.map(role => ({ value: role, label: t(ROLE_WORDS[role]) }))} />
                </View>
              </View>
            ))}
            {rest.length > 0 ? <GroupHead title={members.length > 0 ? t('Add someone') : t('People of the server')} /> : null}
            {rest.map(person => (
              <ListRow
                key={person.id}
                leading={<PersonTile person={person} size={36} />}
                title={person.name}
                trailing={<CheckMark checked={false} />}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: false }}
                onPress={() => toggle(person)}
              />
            ))}
          </>
        )}
      </SheetScroll>
      <FormFoot>
        {share ? <Button kind="dangerText" label={t('Stop sharing')} onPress={onStop} style={styles.apart} /> : null}
        <Button kind="text" label={t('Cancel')} onPress={onDismiss} />
        <Button icon="people" label={share ? t('Save') : t('Share')} busy={busy} disabled={!changed || people === null} onPress={() => void save()} />
      </FormFoot>
    </>
  );
}

function MemberView({ share, personal, onDismiss, onLeave }: { share: ShareInfo; personal: string; onDismiss: () => void; onLeave: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const me = useSettingsStore(selectAccount);
  const others = share.members.filter(member => member.person.id !== me?.id);
  const role = (words: string) => (
    <AppText variant="meta" color={theme.color.inkMuted}>
      {words}
    </AppText>
  );
  return (
    <>
      <SheetScroll contentContainerStyle={styles.list}>
        <AppText variant="body" style={styles.lead}>
          {share.role === 'viewer' ? t('{owner} shares it with you: you can view it.', { owner: share.owner.name }) : t('{owner} shares it with you: you can edit it.', { owner: share.owner.name })}
        </AppText>
        <AppText variant="meta" style={styles.lead}>
          {personal}
        </AppText>
        <ListRow leading={<PersonTile person={share.owner} size={36} />} title={share.owner.name} trailing={role(t('Owner'))} />
        {others.map(member => (
          <ListRow key={member.person.id} leading={<PersonTile person={member.person} size={36} />} title={member.person.name} trailing={role(t(ROLE_WORDS[member.role]))} />
        ))}
      </SheetScroll>
      <FormFoot>
        <Button kind="dangerText" label={t('Leave')} onPress={onLeave} style={styles.apart} />
        <Button label={t('Done')} onPress={onDismiss} />
      </FormFoot>
    </>
  );
}

/**
 * The faces of the others a record is shared with (its owner first for a member), small and
 * overlapping, at a card's foot or in a bar: who else sees it, at a glance. Nothing when it is not
 * shared. `ring`: the paper they lie on (a note's colour), which parts each face from the next.
 */
export function SharedFaces({ share, size = 22, max = 4, ring }: { share: ShareInfo | null; size?: number; max?: number; ring?: string }) {
  const theme = useTheme();
  const me = useSettingsStore(selectAccount);
  if (!share) return null;
  const people = [share.owner, ...share.members.map(member => member.person)].filter(person => person.id !== me?.id);
  if (people.length === 0) return null;
  const shown = people.slice(0, max);
  return (
    <View style={styles.faces} accessible accessibilityLabel={sharedLabel(share, people)}>
      {shown.map((person, index) => (
        <PersonTile key={person.id} person={person} size={size} bare ring={ring ?? theme.color.paper} style={index > 0 ? { marginLeft: -Math.round(size * 0.28) } : null} />
      ))}
      {people.length > max ? (
        <AppText variant="labelSmall" color={theme.color.inkMuted} style={styles.more}>
          +{people.length - max}
        </AppText>
      ) : null}
    </View>
  );
}

/** The faces of a shared page, list, note or event on its row in a list or a tree; nothing when it is not shared itself. */
export function RootFaces({ type, id, size = 18, max = 2, ring }: { type: string; id: string; size?: number; max?: number; ring?: string }) {
  const share = useRootShares(type).get(id) ?? null;
  return share ? <SharedFaces share={share} size={size} max={max} ring={ring} /> : null;
}

/** « Partagé avec Léa, Tom » for its owner, « Partagé par Léa » for the others. */
function sharedLabel(share: ShareInfo, people: readonly Pick<Person, 'name'>[]): string {
  return share.role === 'owner' ? t('Shared with {people}', { people: people.map(person => person.name).join(', ') }) : t('Shared by {owner}', { owner: share.owner.name });
}

/** The faces as a button opening the sheet (a note's bar, a page's, a list's head). */
export function SharedFacesButton({ share, onPress, ring }: { share: ShareInfo | null; onPress: () => void; ring?: string }) {
  const me = useSettingsStore(selectAccount);
  if (!share || [share.owner, ...share.members.map(member => member.person)].every(person => person.id === me?.id)) return null;
  return (
    <Tappable onPress={onPress} style={styles.facesButton} accessibilityRole="button" accessibilityLabel={share.role === 'owner' ? t('Shared with…') : t('Shared by {owner}', { owner: share.owner.name })}>
      <SharedFaces share={share} ring={ring} />
    </Tappable>
  );
}

export interface ShareAction {
  /** « Partager avec des personnes » or « Partagé avec… »; null without an account, or for what cannot be shared from here. */
  readonly item: MenuItem | null;
  /** « Quitter » for a member of this very record (in place of its « Supprimer »); null otherwise. */
  readonly leave: MenuItem | null;
  /** The sheet and its confirmation, mounted at the screen's root. */
  readonly sheet: React.ReactNode;
  /** The share the record lies in (itself, or what holds it). */
  readonly share: ShareInfo | null;
  /** Opens the sheet (the faces' button). */
  readonly open: () => void;
}

/**
 * « Partager avec… » for an app's menu (a note's, a list's, an event's, a page's): its item, the sheet
 * it opens, the member's « Quitter » with its confirmation, and the share the record lies in. No item
 * without an account (nothing to share with) or for what cannot be shared (`root` null), nor inside
 * something shared by its holder (a sub-page of a shared page is shared with it). `onLeft`: what was
 * left is no longer here (the screen goes back).
 */
export function useShareAction(root: RecordRef | null, title: string, personal: string, options: { readonly onLeft?: () => void; readonly leaveLabel?: string } = {}): ShareAction {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const account = useSettingsStore(selectAccount);
  const share = useShareFor(root);
  const own = isRootOf(share, root) ? share : null;
  const can = root !== null && isShareableId(root.id) && account !== null && !account.serverKey && (share === null || own !== null);
  const member = own !== null && own.role !== 'owner';
  const item: MenuItem | null = can ? { label: own ? t('Shared with…') : t('Share with people'), icon: 'people', onPress: () => setOpen(true) } : null;
  const leave: MenuItem | null = member ? { label: options.leaveLabel ?? t('Leave'), icon: 'trash', danger: true, separatorBefore: true, onPress: () => setLeaving(true) } : null;
  const left = (): void => {
    setLeaving(false);
    setOpen(false);
    if (!own) return;
    leaveShare(own.id).then(
      () => {
        showSnack(t('You left “{title}”', { title }), undefined, { tone: 'success' });
        options.onLeft?.();
      },
      failure => showSnack(failureOf(failure), undefined, { tone: 'error' }),
    );
  };
  const sheet =
    root && (can || member) ? (
      <>
        {can ? <ShareSheet visible={open} root={root} title={title} personal={personal} onDismiss={() => setOpen(false)} onLeave={() => setLeaving(true)} /> : null}
        <Dialog
          visible={leaving}
          title={t('Leave “{title}”?', { title })}
          message={own ? t('It leaves your apps; {owner} keeps it, and can share it with you again.', { owner: own.owner.name }) : undefined}
          confirmLabel={t('Leave')}
          danger
          onCancel={() => setLeaving(false)}
          onConfirm={left}
        />
      </>
    ) : null;
  return { item, leave, sheet, share, open: () => setOpen(true) };
}

const styles = StyleSheet.create({
  faces: { flexDirection: 'row', alignItems: 'center' },
  more: { marginLeft: 4 },
  // 48 under a finger, the faces on its middle.
  facesButton: { minHeight: 48, minWidth: 48, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', ...corners(SHAPES.chip) },
});

const makeStyles = () =>
  StyleSheet.create({
    body: { gap: 14, paddingHorizontal: SHEET_INSET, paddingBottom: 16 },
    list: { paddingBottom: 16, gap: 4 },
    lead: { paddingHorizontal: SHEET_INSET, paddingBottom: 4 },
    member: { paddingVertical: 6, gap: 8 },
    memberHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: SHEET_INSET - 8, paddingRight: 4 },
    // Its choice on the names' column, under the name.
    role: { paddingLeft: SHEET_INSET - 8 + 58 + 12, paddingRight: SHEET_INSET },
    grow: { flex: 1, minWidth: 0 },
    // The quiet way out sits at the foot's start, apart from Cancel and the primary.
    apart: { marginRight: 'auto' },
  });
