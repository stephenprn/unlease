/**
 * Pages' protected section (`pages/services/protectedPages`), as Carnet's: the lock over the shapes
 * of pages while it is shut, and nothing else; open, the create strip (a page made here is born
 * protected), then the protected pages nothing above protects, by title, each a row as on the
 * home (its sub-pages are in it). The header's search looks through these pages alone.
 */
import { useState } from 'react';

import { t } from '@unlease/core/i18n';

import { useMinute } from '@shared/app/hooks/useMinute';
import { closeLock, useLockOpen } from '@shared/app/lock';
import { useQuery } from '@shared/app/store/search';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { LockedPlace } from '@shared/ui/features/lock/LockedPlace';
import { SyncNotice } from '@shared/ui/navigation/Header';
import { PageHead } from '@shared/ui/navigation/PageHead';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import { ComposerStrip } from '@notes/ui/features/board/Composer';
import { useProtectedRoots } from '../../app/hooks/usePages';
import { openNewPage } from '../features/pages/PageTree';
import styles from '../features/pages/pages.module.css';
import { PageActionsSheet, PageRow, PagesSearch } from './PagesScreen';

export function ProtectedScreen() {
  const query = useQuery();
  const open = useLockOpen();
  if (open && query.trim()) return <PagesSearch query={query} scope="protected" />;
  return <ProtectedHome open={open} />;
}

function ProtectedHome({ open }: { open: boolean }) {
  const roots = useProtectedRoots();
  const narrow = useMedia(NARROW);
  const now = useMinute();
  /** The page whose actions are open (its row held down). */
  const [acting, setActing] = useState<string | null>(null);
  return (
    <div className={styles.home}>
      {narrow ? <SyncNotice /> : null}
      <PageHead title={t('Protected')} action={open ? { icon: 'lock', label: t('Lock'), onClick: closeLock } : undefined} />
      {!open ? (
        <LockedPlace ghosts="page" what={t('Your protected pages open with the password.')} />
      ) : (
        <>
          <ComposerStrip label={t('Create a protected page…')} shortcut="C" onCreate={() => openNewPage(null, { locked: true })} />
          {roots.length === 0 ? (
            <EmptyState scene="archive" title={t('No protected pages')} text={t('Protect a page from its menu: it then shows only here, behind the password.')} />
          ) : (
            <ul className={styles.allPages}>
              {roots.map(id => (
                <PageRow key={id} id={id} now={now} narrow={narrow} onActions={setActing} />
              ))}
            </ul>
          )}
        </>
      )}
      {narrow && open ? <PageActionsSheet id={acting} onDismiss={() => setActing(null)} /> : null}
    </div>
  );
}
