/**
 * A page's own menu, « Plus d’actions » in its head (in the phone's top bar under 720px): Claude
 * when the Administration offers it, a sub-page, a move to another page, a copy, its address, its
 * Markdown, its past versions, keeping it away from Claude, its password, and the bin, last. Behind
 * the shut lock, only what its title allows: a move, its address, its protection, the bin.
 */
import { useState, type RefObject } from 'react';

import { t } from '@unlease/core/i18n';
import { UNTITLED_PAGE } from '@unlease/pages/models/blocks';
import { ancestorPages, containingPage, isWithin } from '@unlease/pages/services/blocks';
import { isPrivatePage, lockingPage } from '@unlease/pages/services/pagesAsk';

import { useBlocksStore } from '../../../app/store/blocks';
import { duplicateBlocks, movePage, setPageLocked, setPagePrivate } from '../../../app/store/pages';
import { openPagesAsk, usePagesAskSettings } from '../../../app/pagesAsk';
import { expandAll } from '../../../app/store/pagesUi';
import { lockState, useLockOpen } from '@shared/app/lock';
import { askLeave, showError, showSnack } from '@shared/app/store/ui';
import { LockPasswordDialog } from '@shared/ui/features/lock/LockPasswordDialog';
import { Menu, type MenuItem } from '@shared/ui/components/Menu';
import { browserPath, navigate } from '@shared/ui/router';
import { paths } from '../../routes';
import { pageMarkdown } from './clipboard';
import { flushAll } from './editorStore';
import { MovePageDialog } from './MovePageDialog';
import { openNewPage, trashWithUndo } from './PageTree';
import { VersionHistory } from './VersionHistory';
import { useShareAction } from '@shared/ui/features/sharing/ShareDialog';

/** The page's address, to paste anywhere. */
function copyLink(id: string): void {
  const url = new URL(browserPath(paths.page(id)), window.location.origin).href;
  if (!navigator.clipboard) {
    showError(t('Couldn’t copy the link'));
    return;
  }
  void navigator.clipboard.writeText(url).then(
    () => showSnack(t('Link copied'), undefined, { tone: 'success' }),
    () => showError(t('Couldn’t copy the link')),
  );
}

const REFUSED = '/\\?%*:|"<>';

/** A title as a file's name: no character a file system refuses. */
function fileName(title: string): string {
  const safe = [...title].map(char => (char.charCodeAt(0) < 32 || char === '\u007f' || REFUSED.includes(char) ? '-' : char)).join('');
  return safe.replace(/\s+/g, ' ').trim().slice(0, 120) || t(UNTITLED_PAGE);
}

/** The page as a Markdown file, saved to this computer. */
function exportMarkdown(id: string): void {
  flushAll();
  const title = useBlocksStore.getState().blocks[id]?.text.trim() || t(UNTITLED_PAGE);
  const url = URL.createObjectURL(new Blob([pageMarkdown(id)], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName(title)}.md`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Moved in the tree's terms: the pages above it open, so it shows there. */
function moved(id: string, message: string): void {
  expandAll(ancestorPages(useBlocksStore.getState().blocks, id).map(page => page.id));
  showSnack(message, undefined, { tone: 'success' });
}

export function PageMenu({ id, open, anchor, onDismiss }: { id: string; open: boolean; anchor: RefObject<HTMLElement | null>; onDismiss: () => void }) {
  const [moving, setMoving] = useState(false);
  const [history, setHistory] = useState(false);
  // A fresh history at each opening: it starts on its list, loading.
  const [historyKey, setHistoryKey] = useState(0);
  const parent = useBlocksStore(s => containingPage(s.blocks, id));
  const ask = usePagesAskSettings() !== null;
  // Kept away by itself (its own switch), or by a page above it (nothing to switch here).
  const own = useBlocksStore(s => s.blocks[id]?.private === true);
  const kept = useBlocksStore(s => isPrivatePage(s.blocks, id));
  // Behind the lock by itself (its own switch), or by a page above it (nothing to switch here).
  const locker = useBlocksStore(s => lockingPage(s.blocks, id));
  const lockOpen = useLockOpen();
  const shut = locker !== null && !lockOpen;
  const [choosing, setChoosing] = useState(false);
  // A page shared with everything under it; where it sits in each person's pages is theirs.
  const title = useBlocksStore(s => s.blocks[id]?.text ?? '');
  const sharing = useShareAction({ type: 'block', id }, title.trim() || t('Untitled'), t('Each person keeps the page where they like among their own.'));
  const member = sharing.share !== null && sharing.share.role !== 'owner' && sharing.share.root.id === id;
  // Shared to view (itself, or a page above it): read, exported and linked, never changed; where the shared page sits is still this person's.
  const viewing = sharing.share?.role === 'viewer';
  const inside = viewing && !member;
  const leave = (): void => {
    if (sharing.share) askLeave([sharing.share]);
  };
  const protect = (): void => {
    flushAll();
    setPageLocked(id, true);
    showSnack(t('Page protected: it opens with the password'), undefined, { tone: 'success' });
  };
  const lockItems: MenuItem[] =
    locker === null
      ? [{ label: t('Protect with a password'), icon: 'lock', onSelect: () => (lockState().check ? protect() : setChoosing(true)) }]
      : locker === id && lockOpen
        ? [
            {
              label: t('Remove the protection'),
              icon: 'unlock',
              onSelect: () => {
                setPageLocked(id, false);
                showSnack(t('This page no longer asks for the password'), undefined, { tone: 'success' });
              },
            },
          ]
        : [];
  const items: MenuItem[] = shut
    ? [
        { label: t('Move to…'), icon: 'transfer', onSelect: () => setMoving(true) },
        { label: t('Copy link'), icon: 'link', onSelect: () => copyLink(id) },
        ...lockItems,
        member ? { label: t('Leave'), icon: 'trash', danger: true, separatorBefore: true, onSelect: leave } : { label: t('Move to bin'), icon: 'trash', danger: true, separatorBefore: true, onSelect: () => trashWithUndo(id) },
      ]
    : [
    ...(ask && !kept ? [{ label: t('Ask Claude'), icon: 'sparkle' as const, onSelect: () => openPagesAsk(id) }] : []),
    ...(viewing
      ? []
      : [
          {
            label: t('Add a sub-page'),
            separatorBefore: ask && !kept,
            icon: 'pagePlus' as const,
            onSelect: () => {
              flushAll();
              openNewPage(id);
            },
          },
        ]),
    ...(inside ? [] : [{ label: t('Move to…'), icon: 'transfer' as const, onSelect: () => setMoving(true) }]),
    {
      label: t('Duplicate'),
      icon: 'copy',
      onSelect: () => {
        flushAll();
        const [copy] = duplicateBlocks(null, [id]);
        if (copy) navigate(paths.page(copy));
      },
    },
    { label: t('Copy link'), icon: 'link', onSelect: () => copyLink(id) },
    { label: t('Export as Markdown'), icon: 'upload', onSelect: () => exportMarkdown(id) },
    ...(viewing
      ? []
      : [
          {
            label: t('Version history'),
            icon: 'clock' as const,
            onSelect: () => {
              flushAll();
              setHistoryKey(key => key + 1);
              setHistory(true);
            },
          },
        ]),
    ...(ask && !viewing && (own || !kept)
      ? [
          own
            ? { label: t('Show to Claude'), icon: 'eye' as const, onSelect: () => setPagePrivate(id, false) }
            : {
                label: t('Keep away from Claude'),
                icon: 'eyeOff' as const,
                onSelect: () => {
                  setPagePrivate(id, true);
                  showSnack(t('This page and its sub-pages will no longer be sent to Claude'), undefined, { tone: 'success' });
                },
              },
        ]
      : []),
    ...(inside ? [] : lockItems),
    ...(sharing.item ? [sharing.item] : []),
    // A member never bins a shared page: they leave it (asked first), and its owner keeps it whole.
    ...(member
      ? [{ label: t('Leave'), icon: 'trash' as const, danger: true, separatorBefore: true, onSelect: leave }]
      : inside
        ? []
        : [
            {
              label: t('Move to bin'),
              icon: 'trash' as const,
              danger: true,
              separatorBefore: true,
              onSelect: () => {
                flushAll();
                trashWithUndo(id);
              },
            },
          ]),
  ];
  return (
    <>
      <Menu open={open} anchor={anchor} onDismiss={onDismiss} items={items} label={t('Page actions')} />
      {sharing.dialog}
      <VersionHistory key={historyKey} id={id} open={history && !shut} onDismiss={() => setHistory(false)} />
      <LockPasswordDialog open={choosing} reason={t('Choose the password that will protect this page.')} onClose={() => setChoosing(false)} onSaved={() => setPageLocked(id, true)} />
      <MovePageDialog
        open={moving}
        current={parent}
        exclude={other => isWithin(useBlocksStore.getState().blocks, other, id)}
        onDismiss={() => setMoving(false)}
        onPick={target => {
          flushAll();
          if (movePage(id, { into: target })) moved(id, t('Page moved to {page}', { page: useBlocksStore.getState().blocks[target]?.text.trim() || t(UNTITLED_PAGE) }));
        }}
        onTop={() => {
          flushAll();
          if (movePage(id, { into: null })) moved(id, t('Page moved to the top level'));
        }}
      />
    </>
  );
}
