/**
 * One page of the knowledge base. On a phone-sized window it takes the phone's top bar: its title
 * there only once the page's own has gone up under the bar, then undo, redo and the page's menu.
 */
import { useContext, useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';

import { t } from '@unlease/core/i18n';
import { UNTITLED_PAGE } from '@unlease/pages/models/blocks';
import { isInBin } from '@unlease/pages/services/blocks';
import { isPrivatePage, lockingPage } from '@unlease/pages/services/pagesAsk';

import { closePagesAsk, openPagesAsk, usePagesAskSettings, usePagesAskStore } from '../../app/pagesAsk';
import { useBlocksStore } from '../../app/store/blocks';
import { canRedo, canUndo } from '../../app/store/pageHistory';
import { stepHistory } from '../features/pages/editing';
import styles from '../features/pages/pages.module.css';
import { WithPageAsk } from '../features/pages/AskPanel';
import { PageMenu } from '../features/pages/PageMenu';
import { PageView } from '../features/pages/PageView';
import { closeLock, useLockOpen } from '@shared/app/lock';
import { IconButton } from '@shared/ui/components/IconButton';
import { APP_HEADER_ID } from '@shared/ui/navigation/Header';
import { PageHeadSlot } from '@shared/ui/navigation/PageHead';
import shell from '@shared/ui/navigation/shell.module.css';
import { NotFound } from '@shared/ui/screens/NotFound';

/** Whether the page's title (`data-page-title`) has scrolled up under the top bar. */
function useTitleUnderBar(active: boolean, id: string): boolean {
  const [under, setUnder] = useState(false);
  useEffect(() => {
    if (!active || typeof IntersectionObserver === 'undefined') return;
    const title = document.querySelector('[data-page-title]');
    if (!title) return;
    const bar = document.getElementById(APP_HEADER_ID)?.getBoundingClientRect().bottom ?? 0;
    const observer = new IntersectionObserver(
      entries => {
        const entry = entries[entries.length - 1];
        if (entry) setUnder(!entry.isIntersecting && entry.boundingClientRect.top < bar);
      },
      { rootMargin: `${-Math.round(bar)}px 0px 0px 0px` },
    );
    observer.observe(title);
    return () => observer.disconnect();
  }, [active, id]);
  return active && under;
}

/**
 * The phone's top bar for a page, after its back pebble: the title (its emoji before it) once the
 * page's own has gone up, then « Annuler » and « Rétablir » (off at their ends, never hidden), the
 * lock while it is open, « Demander à Claude », and the page's menu. Behind the shut lock, the menu
 * alone; in the bin, nothing.
 */
function PageTopBar({ slot, id, menuAnchor, menuOpen, onMenu }: { slot: HTMLElement; id: string; menuAnchor: RefObject<HTMLButtonElement | null>; menuOpen: boolean; onMenu: () => void }) {
  const title = useBlocksStore(s => s.blocks[id]?.text.trim() || t(UNTITLED_PAGE));
  const icon = useBlocksStore(s => s.blocks[id]?.icon ?? null);
  const binned = useBlocksStore(s => isInBin(s.blocks, id));
  const titleUnder = useTitleUnderBar(true, id);
  const ask = usePagesAskSettings() !== null;
  const kept = useBlocksStore(s => isPrivatePage(s.blocks, id));
  const asking = usePagesAskStore(s => s.open === id);
  const locked = useBlocksStore(s => lockingPage(s.blocks, id) !== null);
  const lockOpen = useLockOpen();
  // Every change of the library may be a step taken or undone: the two arrows follow it.
  useBlocksStore(s => s.revision);
  const shut = locked && !lockOpen;
  return createPortal(
    <>
      {/* Behind the shut lock, never its title: the protected section's pages show nothing of themselves. */}
      <h1 className={`${shell.topBarTitle} t-title`} aria-hidden={!titleUnder || undefined} style={{ opacity: titleUnder ? 1 : 0, transition: 'opacity var(--duration-short) var(--ease-standard)' }}>
        {shut ? t('Protected page') : icon ? `${icon} ${title}` : title}
      </h1>
      {binned ? null : (
        // A press on the bar keeps the caret, and so the keyboard, in the page (`display: contents`: the buttons stay the bar's own).
        <span className={styles.barActions} onPointerDown={event => event.preventDefault()}>
          {shut ? null : (
            <>
              <IconButton icon="undo" label={t('Undo')} shape={1} disabled={!canUndo(id)} onClick={() => stepHistory(id, 'undo')} />
              <IconButton icon="undo" label={t('Redo')} shape={2} disabled={!canRedo(id)} className={styles.redo} onClick={() => stepHistory(id, 'redo')} />
              {locked ? <IconButton icon="lock" label={t('Lock')} shape={3} onClick={closeLock} /> : null}
              {ask && !kept ? <IconButton icon="sparkle" label={t('Ask Claude')} shape={3} pressed={asking} onClick={() => (asking ? closePagesAsk() : openPagesAsk(id))} /> : null}
            </>
          )}
          <IconButton ref={menuAnchor} icon="more" label={t('More actions')} hasPopup="menu" expanded={menuOpen} onClick={onMenu} />
        </span>
      )}
    </>,
    slot,
  );
}

export function PageScreen({ id }: { id: string }) {
  const exists = useBlocksStore(s => s.blocks[id]?.kind === 'page' && s.blocks[id]?.deletedAt === null);
  const binned = useBlocksStore(s => isInBin(s.blocks, id));
  const slot = useContext(PageHeadSlot);
  const [menu, setMenu] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  if (!exists) return <NotFound what={t('This page no longer exists.')} />;
  // A page in the bin keeps its banner's actions only.
  const withMenu = slot !== null && !binned;
  return (
    <>
      {slot ? <PageTopBar slot={slot} id={id} menuAnchor={more} menuOpen={menu} onMenu={() => setMenu(true)} /> : null}
      <WithPageAsk>
        <PageView id={id} menu={slot === null} />
      </WithPageAsk>
      {withMenu ? <PageMenu id={id} open={menu} anchor={more} onDismiss={() => setMenu(false)} /> : null}
    </>
  );
}
