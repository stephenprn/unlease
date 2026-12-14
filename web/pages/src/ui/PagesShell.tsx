/**
 * Pages' places as the shell draws them: the home (the recent pages and the tree, or the search's
 * results), a page, the bin, the protected section; its navigation (the home, then the tree; at its
 * foot the protected section while it shows, its pages under it while the lock is open, then the
 * bin), « Nouvelle page » beside the search and as the pebble at the foot of a phone-sized home.
 */
import { useState } from 'react';

import { t } from '@unlease/core/i18n';
import { TRASH_RETENTION_DAYS } from '@unlease/notes/models/entities';
import { UNTITLED_PAGE } from '@unlease/pages/models/blocks';
import { spotKey } from '@unlease/core/services/spotlight';

import { usePagesSectionShown, useTrashedPages } from '../app/hooks/usePages';
import { isLockedPage } from '@unlease/pages/services/protectedPages';
import { useLockOpen } from '@shared/app/lock';
import { useBlocksStore, type BlocksState } from '../app/store/blocks';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { FabMenu } from '@shared/ui/components/FabMenu';
import { Icon } from '@shared/ui/components/Icon';
import { NavGlyph, NavRow, NavStill } from '@shared/ui/navigation/NavParts';
import { PageHead } from '@shared/ui/navigation/PageHead';
import shell from '@shared/ui/navigation/shell.module.css';
import type { Arrival, Route } from '@shared/ui/router';
import settings from '@shared/ui/features/settings/settings.module.css';
import { EmptyPagesBinDialog, PagesBinSection } from './features/pages/PagesBin';
import { openNewPage, PagesSection, ProtectedTree } from './features/pages/PageTree';
import styles from './features/pages/pages.module.css';
import { paths } from './routes';
import { PageScreen } from './screens/PageScreen';
import { PagesScreen } from './screens/PagesScreen';
import { ProtectedScreen } from './screens/ProtectedScreen';

/** The pages in the bin: each comes back whole, or goes for good; « Vider la corbeille » takes them all (asked first). */
function PagesTrashScreen() {
  const binned = useTrashedPages().length;
  const [emptying, setEmptying] = useState(false);
  return (
    <div className={settings.page}>
      {/* The title and, while it holds pages, how long they stay, as Carnet's bin says it right under its own (empty, the empty place says it). */}
      <div>
        <PageHead title={t('Bin')} action={binned > 0 ? { icon: 'broom', label: t('Empty the bin'), onClick: () => setEmptying(true) } : undefined} />
        {binned > 0 ? <p className={`${styles.binNote} t-meta`}>{t('Pages in the bin are deleted after {days} days.', { days: TRASH_RETENTION_DAYS })}</p> : null}
      </div>
      {binned === 0 ? <EmptyState scene="trash" title={t('The bin is empty')} text={t('Deleted pages stay there for {days} days, in case you change your mind.', { days: TRASH_RETENTION_DAYS })} /> : <PagesBinSection />}
      <EmptyPagesBinDialog open={emptying} onClose={() => setEmptying(false)} />
    </div>
  );
}

export function PagesShellScreen({ route }: { route: Route }) {
  switch (route.name) {
    case 'pages':
      return <PagesScreen />;
    case 'page':
      return <PageScreen key={route.id} id={route.id} />;
    case 'pagesTrash':
      return <PagesTrashScreen />;
    case 'pagesProtected':
      return <ProtectedScreen />;
    default:
      return null;
  }
}

function titleFor(state: BlocksState, route: Route, lockOpen: boolean): string | null {
  switch (route.name) {
    case 'page':
      // In the protected section, its title only while the lock is open (`lockOpen`): the tab says nothing of it otherwise.
      if (!lockOpen && isLockedPage(state.blocks, route.id)) return t('Protected page');
      return state.blocks[route.id]?.text.trim() || t(UNTITLED_PAGE);
    case 'pagesTrash':
      return t('Bin');
    case 'pagesProtected':
      return t('Protected');
    default:
      return null;
  }
}

export function usePagesTitle(page: Route): string | null {
  const lockOpen = useLockOpen();
  return useBlocksStore(state => titleFor(state, page, lockOpen));
}

export function pagesPathOf(route: Route): string {
  switch (route.name) {
    case 'page':
      return paths.page(route.id);
    case 'pagesTrash':
      return paths.trash;
    case 'pagesProtected':
      return paths.protected;
    default:
      return paths.pages;
  }
}

/** A page is still there to go back to (not in the bin). */
export function pagesStillThere(route: Route): boolean {
  if (route.name !== 'page') return true;
  const page = useBlocksStore.getState().blocks[route.id];
  return !!page && page.kind === 'page' && page.trashedAt === null;
}

export const pagesOpened = (route: Route): string | null => (route.name === 'page' ? spotKey('page', route.id) : null);

export function PagesNav({ route, onNavigate }: { route: Route; onNavigate: () => void }) {
  return (
    <>
      <NavRow to={paths.pages} label={t('All pages')} leading={<NavGlyph name="book" />} current={route.name === 'pages'} onNavigate={onNavigate} />
      <NavStill title={t('Pages')}>
        <PagesSection route={route} onNavigate={onNavigate} />
      </NavStill>
    </>
  );
}

/** At the navigation's foot: the protected section while it shows (its pages under it, the lock open), then the bin. */
export function PagesNavFoot({ route, onNavigate }: { route: Route; onNavigate: () => void }) {
  const section = usePagesSectionShown();
  const open = useLockOpen();
  // A page of the section on screen: the section's row says where it is, as the tree's row would.
  const pageWithin = useBlocksStore(s => route.name === 'page' && isLockedPage(s.blocks, route.id));
  return (
    <>
      {section ? (
        <>
          <NavRow to={paths.protected} label={t('Protected')} leading={<NavGlyph name="lock" />} current={route.name === 'pagesProtected'} within={pageWithin} onNavigate={onNavigate} />
          {open ? <ProtectedTree route={route} onNavigate={onNavigate} /> : null}
        </>
      ) : null}
      <NavRow to={paths.trash} label={t('Bin')} leading={<NavGlyph name="trash" />} current={route.name === 'pagesTrash'} onNavigate={onNavigate} />
    </>
  );
}

/** « Nouvelle page » beside the search, wide; the pages' home and the protected section have their own in their head. */
export function PagesHeaderActions({ route }: { route: Route }) {
  if (route.name === 'pages' || route.name === 'pagesProtected') return null;
  return (
    <button type="button" className={`${shell.classify} paper`} onClick={() => openNewPage(null)} aria-label={t('New page')} data-tip={t('New page (P)')}>
      <Icon name="pagePlus" size={20} />
      <span className={shell.classifyLabel}>{t('New page')}</span>
    </button>
  );
}

/** A phone-sized window's pebble on the pages' home, floating at its foot: it makes a page (in the protected section, open, a protected one). */
export function PagesBottomBar({ route }: { route: Route; enter: Arrival | null }) {
  const open = useLockOpen();
  return <FabMenu actions={[{ icon: 'plus', label: t('New page'), run: () => openNewPage(null) }]} visible={route.name === 'pages' || (route.name === 'pagesProtected' && open)} />;
}

