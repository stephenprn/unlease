/**
 * Pages' places as the shell draws them: the home (the recent pages and the tree, or the search's
 * results), a page, the bin; its navigation (the home, then the tree), « Nouvelle page » beside the
 * search and as the pebble at the foot of a phone-sized home.
 */
import { useState } from 'react';

import { t } from '@unlease/core/i18n';
import { TRASH_RETENTION_DAYS } from '@unlease/notes/models/entities';
import { UNTITLED_PAGE } from '@unlease/pages/models/blocks';
import { spotKey } from '@unlease/core/services/spotlight';

import { useTrashedPages } from '../app/hooks/usePages';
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
import { openNewPage, PagesSection } from './features/pages/PageTree';
import styles from './features/pages/pages.module.css';
import { paths } from './routes';
import { PageScreen } from './screens/PageScreen';
import { PagesScreen } from './screens/PagesScreen';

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
    default:
      return null;
  }
}

function titleFor(state: BlocksState, route: Route): string | null {
  switch (route.name) {
    case 'page':
      return state.blocks[route.id]?.text.trim() || t(UNTITLED_PAGE);
    case 'pagesTrash':
      return t('Bin');
    default:
      return null;
  }
}

export const usePagesTitle = (page: Route): string | null => useBlocksStore(state => titleFor(state, page));

export function pagesPathOf(route: Route): string {
  switch (route.name) {
    case 'page':
      return paths.page(route.id);
    case 'pagesTrash':
      return paths.trash;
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

export function PagesNavFoot({ route, onNavigate }: { route: Route; onNavigate: () => void }) {
  return <NavRow to={paths.trash} label={t('Bin')} leading={<NavGlyph name="trash" />} current={route.name === 'pagesTrash'} onNavigate={onNavigate} />;
}

/** « Nouvelle page » beside the search, wide; the pages' home has its own in its head. */
export function PagesHeaderActions({ route }: { route: Route }) {
  if (route.name === 'pages') return null;
  return (
    <button type="button" className={`${shell.classify} paper`} onClick={() => openNewPage(null)} aria-label={t('New page')} data-tip={t('New page (P)')}>
      <Icon name="pagePlus" size={20} />
      <span className={shell.classifyLabel}>{t('New page')}</span>
    </button>
  );
}

/** A phone-sized window's pebble on the pages' home, floating at its foot: it makes a page. */
export function PagesBottomBar({ route }: { route: Route; enter: Arrival | null }) {
  return <FabMenu actions={[{ icon: 'plus', label: t('New page'), run: () => openNewPage(null) }]} visible={route.name === 'pages'} />;
}

