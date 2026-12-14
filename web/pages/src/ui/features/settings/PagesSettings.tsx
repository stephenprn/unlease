/**
 * Pages' part of the Réglages, as Carnet's: its own section first (« Pages »: the protected section
 * and its password). On, the section is a place in the navigation on every device, behind the suite's
 * one password (chosen first if there is none yet); off while it holds pages, its pages go back where
 * they were in the tree, in the same batch, the password asked first when the lock is shut.
 */
import { useId, useState } from 'react';

import { APPS } from '@unlease/core/apps';
import { t } from '@unlease/core/i18n';
import { APP_NAME } from '@unlease/pages/brand';
import { protectedPageIds } from '@unlease/pages/services/protectedPages';
import { PAGES_PROTECTED_INFO, PAGES_SETTINGS_SECTION } from '@unlease/pages/services/settingsPlaces';

import { useBlocksStore } from '../../../app/store/blocks';
import { unprotectAllChanges } from '../../../app/store/pages';
import { isLockOpen, openLock, setPagesSection, useLockState } from '@shared/app/lock';
import { showSnack } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { SwitchMark } from '@shared/ui/components/Checkbox';
import { DialogFrame } from '@shared/ui/components/Dialog';
import { FormMessage } from '@shared/ui/components/FormMessage';
import { Icon } from '@shared/ui/components/Icon';
import { Layer } from '@shared/ui/components/Layer';
import { TextField } from '@shared/ui/components/TextField';
import { useForm } from '@shared/ui/components/useForm';
import { LockPasswordDialog } from '@shared/ui/features/lock/LockPasswordDialog';
import { Section } from '@shared/ui/features/settings/Section';
import styles from '@shared/ui/features/settings/settings.module.css';
import type { SettingsSection } from '@shared/modules';

/** Turning the section off while it holds pages: they go back in the tree, in the same batch; the lock shut, its password first. */
function TurnOffForm({ count, onClose }: { count: number; onClose: () => void }) {
  const titleId = useId();
  const shut = !isLockOpen();
  const [password, setPassword] = useState('');
  const form = useForm({ password: shut && !password.trim() ? t('Type the password.') : null });
  const turnOff = async (): Promise<boolean> => {
    if (shut && !(await openLock(password))) {
      form.fail('password', t('This password doesn’t open the lock.'));
      return false;
    }
    setPagesSection(false, unprotectAllChanges());
    onClose();
    showSnack(count > 1 ? t('Pages back among your pages') : t('Page back among your pages'), undefined, { tone: 'success' });
    return true;
  };
  return (
    <DialogFrame
      title={t('Turn off the protected section?')}
      titleId={titleId}
      onClose={onClose}
      onSubmit={form.onSubmit(turnOff)}
      foot={
        <>
          <FormMessage form={form} />
          <Button kind="text" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button kind="danger" type="submit" busy={form.busy}>
            {t('Turn off')}
          </Button>
        </>
      }
    >
      <p className="t-body">{t('Its pages go back where they were among your others, where anyone holding this device sees them.')}</p>
      {shut ? <TextField label={t('Password')} kind="secret" revealLabels={{ show: t('Show the password'), hide: t('Hide the password') }} autoFocus value={password} onChange={setPassword} field={form.field('password')} /> : null}
    </DialogFrame>
  );
}

function ProtectedRows() {
  const { check, pagesSection } = useLockState();
  const count = useBlocksStore(s => protectedPageIds(s.blocks).length);
  // A page protected keeps the section shown (`pagesSectionShown`): the switch says so.
  const on = pagesSection || count > 0;
  const [dialog, setDialog] = useState<'choose' | 'change' | 'off' | null>(null);
  const close = (): void => setDialog(null);
  const toggle = (): void => {
    if (on) {
      if (count > 0) setDialog('off');
      else setPagesSection(false);
    } else if (check === null) setDialog('choose');
    else setPagesSection(true);
  };
  return (
    <>
      <button type="button" role="switch" aria-checked={on} className={styles.row} onClick={toggle}>
        <Icon name="lock" size={24} />
        <span className={styles.rowText}>
          <span className="t-body">{t('Protected section')}</span>
        </span>
        <SwitchMark checked={on} />
      </button>
      {check !== null ? (
        <button type="button" className={styles.row} onClick={() => setDialog('change')}>
          <Icon name="key" size={24} />
          <span className={styles.rowText}>
            <span className="t-body">{t('Change the password')}</span>
          </span>
          <Icon name="chevronRight" size={20} />
        </button>
      ) : null}
      <LockPasswordDialog open={dialog === 'choose'} reason={t('Choose the password that keeps your protected pages.')} onClose={close} onSaved={() => setPagesSection(true)} />
      <LockPasswordDialog open={dialog === 'change'} onClose={close} />
      <Layer open={dialog === 'off'} onDismiss={close} label={t('Turn off the protected section?')}>
        {dialog === 'off' ? <TurnOffForm count={count} onClose={close} /> : null}
      </Layer>
    </>
  );
}

/** Réglages' first section, as Carnet's: the protected section, what it hides and its one password said in the « i ». */
export function PagesSettingsSection() {
  const info = `${t(PAGES_PROTECTED_INFO)} ${t('One password opens your protected notes in {notes} and your protected pages in {pages}, on every device.', { notes: APPS.notes.name, pages: APPS.pages.name })}`;
  return (
    <Section title={APP_NAME} info={info} id={PAGES_SETTINGS_SECTION}>
      <ProtectedRows />
    </Section>
  );
}

export const PAGES_SETTINGS: readonly SettingsSection[] = [{ id: PAGES_SETTINGS_SECTION, Body: PagesSettingsSection }];
