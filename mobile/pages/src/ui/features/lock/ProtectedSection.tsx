/**
 * Réglages' rows for Pages' protected section, as Carnet's: the section on or off (on every device: it
 * is the lock's record), the password changed, and on a phone that can, the fingerprint. Turned on
 * with no password yet, the password is chosen first. Turned off while it holds pages, the lock must
 * be open (its password is asked in the confirmation), and the pages go back where they were in the
 * tree in the same batch as the switch. A page protected keeps the section on (`pagesSectionShown`).
 *
 * The rows stand in Réglages' section; the sheets and the dialog they open are drawn in place (never
 * a native Modal), so they go at the screen's root, out of the section that clips its rows:
 * `const protectedSection = useProtectedSection()`, then `{protectedSection.rows}` in the section and
 * `{protectedSection.overlays}` last in the screen.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { protectedPageIds } from '@unlease/pages/services/protectedPages';
import { isLockOpen, openLock, setPagesSection, useLockState } from '@shared/app/lock';
import { showSnack } from '@shared/app/store/uiStore';
import { Dialog, ListRow, TextField } from '@shared/ui/components';
import { SwitchRow } from '@shared/ui/features/appearance/SwitchRow';
import { FingerprintRow, LockPasswordSheet } from '@shared/ui/features/lock';
import { useLibraryStore } from '@app/store/libraryStore';
import { unprotectAllChanges } from '@app/store/pages';

export interface ProtectedSection {
  /** The switch and the rows under it, for the settings' section. */
  readonly rows: React.ReactNode;
  /** The password's sheets and the confirmation, for the screen's root. */
  readonly overlays: React.ReactNode;
}

export function useProtectedSection(): ProtectedSection {
  const { check, pagesSection } = useLockState();
  const count = useLibraryStore(s => protectedPageIds(s.blocks).length);
  const on = pagesSection || count > 0;
  const [choosing, setChoosing] = useState(false);
  const [changing, setChanging] = useState(false);
  const [turningOff, setTurningOff] = useState(false);
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  // Asked once the dialog opens: the lock may have shut since the row was drawn.
  const [askPassword, setAskPassword] = useState(false);

  const turn = (next: boolean): void => {
    if (next) {
      if (check) setPagesSection(true);
      else setChoosing(true);
      return;
    }
    if (protectedPageIds(useLibraryStore.getState().blocks).length === 0) {
      setPagesSection(false);
      return;
    }
    setPassword('');
    setProblem(null);
    setAskPassword(!isLockOpen());
    setTurningOff(true);
  };

  const turnOff = async (): Promise<void> => {
    if (askPassword) {
      if (!password.trim()) {
        setProblem(t('Type the password.'));
        return;
      }
      if (!(await openLock(password))) {
        setProblem(t('This password doesn’t open the lock.'));
        return;
      }
    }
    const changes = unprotectAllChanges();
    setPagesSection(false, changes);
    setTurningOff(false);
    showSnack(changes.length > 1 ? t('Pages back among your pages') : t('Page back among your pages'), undefined, { tone: 'success' });
  };

  const rows = (
    <>
      <SwitchRow icon="lock" title={t('Protected section')} value={on} onChange={turn} />
      {check ? <ListRow icon="key" title={t('Change the password')} onPress={() => setChanging(true)} /> : null}
      <FingerprintRow openFirst={t('Open a protected page with the password first.')} />
    </>
  );

  const overlays = (
    <>
      <LockPasswordSheet visible={choosing} reason={t('Choose the password that keeps your protected pages.')} onDismiss={() => setChoosing(false)} onSaved={() => setPagesSection(true)} />
      <LockPasswordSheet visible={changing} onDismiss={() => setChanging(false)} />
      <Dialog
        visible={turningOff}
        title={t('Turn off the protected section?')}
        message={t('Its pages go back where they were among your others, where anyone holding this device sees them.')}
        confirmLabel={t('Turn off')}
        onCancel={() => setTurningOff(false)}
        onConfirm={() => void turnOff()}
      >
        {askPassword ? (
          <View style={styles.field}>
            <TextField
              label={t('Password')}
              kind="secret"
              revealLabels={{ show: t('Show the password'), hide: t('Hide the password') }}
              value={password}
              onChangeText={value => {
                setPassword(value);
                setProblem(null);
              }}
              error={problem}
              autoFocus
              returnKeyType="go"
              onSubmitEditing={() => void turnOff()}
            />
          </View>
        ) : null}
      </Dialog>
    </>
  );

  return { rows, overlays };
}

const styles = StyleSheet.create({
  field: { paddingTop: 4 },
});
