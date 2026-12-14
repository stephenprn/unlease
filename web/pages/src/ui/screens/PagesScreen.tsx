/**
 * The pages' home, where a day starts: the create strip, then the pages changed last (at any depth)
 * as sheets pinned to the wall, as the collections are (none while the pages are few enough to see
 * at a glance), then every top-level page as a row, in the tree's order. While there are only a few
 * pages, a line says what one can hold. The pages in the bin are in the Corbeille with the notes;
 * one quiet line here leads there. On a phone-sized window it is the phone's home: every page a row
 * (a recent one with its first words), a row held down opening the page's actions as a sheet.
 */
import { memo, useState, type MouseEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { t, tx } from '@unlease/core/i18n';
import { searchSummary } from '@unlease/core/services/searchWords';
import { APP_WORDS } from '@unlease/core/appWords';
import { RICH_KINDS, UNTITLED_PAGE } from '@unlease/pages/models/blocks';
import { ancestorPages } from '@unlease/pages/services/blocks';
import { isLockedPage } from '@unlease/pages/services/pagesAsk';
import { formatEdited, plural } from '@unlease/core/services/format';
import { markupToPlain } from '@unlease/core/services/richText';
import { dateWords } from '@unlease/core/services/dates';

import { useMinute } from '@shared/app/hooks/useMinute';
import { childPagesOf, livePageIds, mentionLabel, pageEdited, useChildPages, useRecentPages, useTrashedPages } from '../../app/hooks/usePages';
import { useBlocksStore, type BlocksState } from '../../app/store/blocks';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { Icon } from '@shared/ui/components/Icon';
import { OutlineEdge } from '@shared/ui/components/Outline';
import { ComposerStrip } from '@notes/ui/features/board/Composer';
import lineStyles from '@notes/ui/features/lines/lines.module.css';
import { TileSlot } from '@notes/ui/features/lines/TileSlot';
import { openNewPage, trashWithUndo } from '../features/pages/PageTree';
import { ActionSheet } from '../features/pages/ActionSheet';
import { duplicateBlocks } from '../../app/store/pages';
import { navigate } from '@shared/ui/router';
import styles from '../features/pages/pages.module.css';
import { SyncNotice } from '@shared/ui/navigation/Header';
import { Link } from '@shared/ui/router';
import { paths } from '../routes';
import { useQuery } from '@shared/app/store/search';
import screens from '@shared/ui/screens/screens.module.css';
import { settingsFound, SettingsMatches } from '@shared/ui/features/settings/SettingsMatches';
import { usePageSearch } from '../../app/hooks/usePageSearch';
import { pageHitPath, PageResults } from '../features/pages/PageResults';
import { Highlight } from '@shared/ui/components/Highlight';
import type { PageSearchHit, PageSearchScope } from '@unlease/pages/services/pageSearch';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import { RootFaces } from '@shared/ui/features/sharing/ShareDialog';

/** Under this many pages "Toutes les pages" already shows them at a glance: no "Récentes" to repeat them. */
const RECENT_FROM = 5;
/** A desktop's recent sheets: one row of three while the pages are few, two rows past it; a phone's: four rows. */
const RECENT = { few: 3, many: 6, phone: 4 } as const;
const MANY_PAGES = 8;

/** A page's first words (its own content's, a sub-page's are its own) and the pages above it. */
function pageGlance(s: BlocksState, id: string): { readonly preview: string; readonly path: string; readonly locked: boolean } {
  let preview = '';
  // Behind the lock: none of its words, whether the lock is open or not (the home is glanced at).
  const locked = isLockedPage(s.blocks, id);
  const walk = (parent: string, depth: number): void => {
    for (const childId of s.blocksByParent[parent] ?? []) {
      const block = s.blocks[childId];
      if (preview || depth > 200 || !block || block.kind === 'page') continue;
      if (RICH_KINDS.has(block.kind)) preview = markupToPlain(block.text, mentionLabel, dateWords).trim().slice(0, 240);
      if (!preview) walk(childId, depth + 1);
    }
  };
  if (!locked) walk(id, 0);
  const path = ancestorPages(s.blocks, id)
    .map(page => page.text.trim() || t(UNTITLED_PAGE))
    .join(' › ');
  return { preview, path, locked };
}

const PageMark = memo(function PageMark({ icon, size }: { icon: string | null; size: number }) {
  return icon ? <span className={styles.emoji}>{icon}</span> : <Icon name="page" size={size} />;
});

const RecentTile = memo(function RecentTile({ id, now }: { id: string; now: number }) {
  const page = useBlocksStore(s => s.blocks[id]);
  const shown = useBlocksStore(useShallow(s => pageGlance(s, id)));
  const edited = useBlocksStore(s => pageEdited(s, id));
  if (!page) return null;
  const title = page.text.trim() || t(UNTITLED_PAGE);
  return (
    <TileSlot>
      {d => (
        <Link to={paths.page(id)} className={`${lineStyles.tile} paper`} ariaLabel={title}>
          <span className={`${lineStyles.tileMark} ${styles.tileIcon} ${styles.tileEmoji}`}>
            <PageMark icon={page.icon} size={36} />
          </span>
          <span className={`${lineStyles.tileName} t-body-strong`}>
            {title} <RootFaces type="block" id={id} size={16} />
          </span>
          <span className={`${lineStyles.tileHint} t-meta`}>{shown.locked ? t('Protected by a password') : shown.preview || t('Empty page')}</span>
          {/* Where it sits and when it changed, one line. */}
          <span className={`${styles.tileFoot} t-meta`}>{[shown.path || null, formatEdited(edited, now)].filter(Boolean).join(' · ')}</span>
          <OutlineEdge d={d} />
        </Link>
      )}
    </TileSlot>
  );
});

/** A recent page on a phone, as the phone's row: its title, its first words, then where it sits and when it changed. */
const RecentRow = memo(function RecentRow({ id, now, onActions }: { id: string; now: number; onActions: (id: string) => void }) {
  const page = useBlocksStore(s => s.blocks[id]);
  const glance = useBlocksStore(useShallow(s => pageGlance(s, id)));
  const edited = useBlocksStore(s => pageEdited(s, id));
  if (!page) return null;
  const title = page.text.trim() || t(UNTITLED_PAGE);
  const facts = [glance.path || null, formatEdited(edited, now)].filter(Boolean).join(' · ');
  const line = glance.locked ? t('Protected by a password') : glance.preview;
  return (
    <li onContextMenu={held(id, onActions)}>
      <Link to={paths.page(id)} className={styles.pageRow}>
        <span className={styles.pageRowIcon}>
          <PageMark icon={page.icon} size={24} />
        </span>
        <span className={`${styles.pageRowTitle} t-body-strong`}>
          {title} <RootFaces type="block" id={id} size={16} />
        </span>
        {line ? <span className={`${styles.pageRowFacts} t-meta`}>{line}</span> : null}
        <span className={`${styles.pageRowFacts} t-meta`}>{facts}</span>
      </Link>
    </li>
  );
});

export const PageRow = memo(function PageRow({ id, now, narrow, onActions }: { id: string; now: number; narrow: boolean; onActions: (id: string) => void }) {
  const page = useBlocksStore(s => s.blocks[id]);
  const subPages = useBlocksStore(s => childPagesOf(s, id).length);
  const edited = useBlocksStore(s => pageEdited(s, id));
  if (!page) return null;
  const title = page.text.trim() || t(UNTITLED_PAGE);
  const facts = [subPages > 0 ? plural(subPages, 'sub-page') : null, formatEdited(edited, now)].filter(Boolean).join(' · ');
  return (
    <li onContextMenu={held(id, onActions)}>
      <Link to={paths.page(id)} className={styles.pageRow}>
        <span className={styles.pageRowIcon}>
          <PageMark icon={page.icon} size={narrow ? 24 : 22} />
        </span>
        <span className={`${styles.pageRowTitle} t-body-strong`}>
          {title} <RootFaces type="block" id={id} size={16} />
        </span>
        <span className={`${styles.pageRowFacts} t-meta`}>{facts}</span>
      </Link>
    </li>
  );
});

/**
 * On a phone-sized window a row held down (the browser's context menu) opens the page's actions, as
 * the phone's row does; wider, the browser keeps its own menu (open in a new tab).
 */
const held =
  (id: string, onActions: (id: string) => void) =>
  (event: MouseEvent): void => {
    if (!window.matchMedia(NARROW).matches) return;
    event.preventDefault();
    onActions(id);
  };

/** A page's actions, from its row held down: a sub-page, a copy, the bin (its slip takes it back). */
export function PageActionsSheet({ id, onDismiss }: { id: string | null; onDismiss: () => void }) {
  // Kept while the sheet leaves, so its title does not change on the way out.
  const [shown, setShown] = useState(id);
  if (id && id !== shown) setShown(id);
  const title = useBlocksStore(s => (shown ? s.blocks[shown]?.text.trim() || t(UNTITLED_PAGE) : ''));
  const rows = shown
    ? [
        { key: 'sub', label: t('Add a sub-page'), icon: 'pagePlus' as const, onSelect: () => openNewPage(shown) },
        {
          key: 'copy',
          label: t('Duplicate'),
          icon: 'copy' as const,
          onSelect: () => {
            const [copy] = duplicateBlocks(null, [shown]);
            if (copy) navigate(paths.page(copy));
          },
        },
        { key: 'bin', label: t('Move to bin'), icon: 'trash' as const, danger: true, onSelect: () => trashWithUndo(shown) },
      ]
    : [];
  return <ActionSheet open={id !== null} onDismiss={onDismiss} title={title} rows={rows} />;
}

/** Under a keyboard, the keys that fill the pages. */
const PAGE_KEYS = [
  { key: 'C', label: tx('new page') },
  { key: '/', label: tx('blocks, in a page') },
  { key: '?', label: tx('shortcuts') },
] as const;

const EMPTY_TEXT = tx('A page holds headings, lists, tables, code, images, and your notes, collections and links.');

/**
 * A page found, on a phone-sized window: the phone's row, the words that matched under its title
 * (else its first words), then where it sits and when it changed; it opens at the block that matched.
 */
const FoundRow = memo(function FoundRow({ hit, query, now }: { hit: PageSearchHit; query: string; now: number }) {
  const page = useBlocksStore(s => s.blocks[hit.pageId]);
  const glance = useBlocksStore(useShallow(s => pageGlance(s, hit.pageId)));
  const edited = useBlocksStore(s => pageEdited(s, hit.pageId));
  if (!page) return null;
  const title = page.text.trim() || t(UNTITLED_PAGE);
  const facts = [glance.path || null, formatEdited(edited, now)].filter(Boolean).join(' · ');
  // A protected page is found only in its section, the lock open: its words matched, or none under its title.
  const line = hit.snippet || (glance.locked ? '' : glance.preview);
  return (
    <li>
      <Link to={pageHitPath(hit)} className={styles.pageRow}>
        <span className={styles.pageRowIcon}>
          <PageMark icon={page.icon} size={24} />
        </span>
        <span className={`${styles.pageRowTitle} t-body-strong`}>
          <Highlight text={title} query={query} />
        </span>
        {line ? (
          <span className={`${styles.pageRowFacts} t-meta`}>
            <Highlight text={line} query={query} />
          </span>
        ) : null}
        <span className={`${styles.pageRowFacts} t-meta`}>{facts}</span>
      </Link>
    </li>
  );
});

/**
 * What the header's search found: the pages (on a phone-sized window, every one as the phone's rows);
 * in the protected section, its own pages alone, and no settings.
 */
export function PagesSearch({ query, scope = 'live' }: { query: string; scope?: PageSearchScope }) {
  const hits = usePageSearch(query, scope);
  const narrow = useMedia(NARROW);
  const now = useMinute();
  const found = hits.length;
  const outside = scope === 'live';
  const summary = searchSummary(query, found, outside ? settingsFound(query) : 0);
  return (
    <div className={styles.home}>
      {/* As on the phone: the settings the words name, above the pages. */}
      {outside ? <SettingsMatches query={query} /> : null}
      {/* The count, a line of meta over the results; nothing found, the empty state says it (and what the
          search looks through, as in every app), and this line stays for a screen reader alone, still
          announcing as words are typed. */}
      <h1 className={found === 0 ? 'sr-only' : `${screens.resultCount} t-meta`} aria-live="polite">
        {summary}
      </h1>
      {found === 0 ? <EmptyState scene="search" title={summary} text={APP_WORDS.pages.searchHint} /> : null}
      {narrow ? (
        <ul className={styles.allPages}>
          {hits.map(hit => (
            <FoundRow key={hit.pageId} hit={hit} query={query} now={now} />
          ))}
        </ul>
      ) : (
        <PageResults hits={hits} query={query} />
      )}
    </div>
  );
}

/**
 * The pages' home, laid out as the notes' is: the create strip on top (the bar at the foot on a
 * phone-sized window), then its sections or the same empty place in the same spot. A search in the
 * header shows its results here.
 */
export function PagesScreen() {
  const query = useQuery();
  return query.trim() ? <PagesSearch query={query} /> : <PagesHome />;
}

function PagesHome() {
  const roots = useChildPages(null);
  const narrow = useMedia(NARROW);
  const count = useBlocksStore(s => livePageIds(s).length);
  const recent = useRecentPages(narrow ? RECENT.phone : count <= MANY_PAGES ? RECENT.few : RECENT.many);
  const binned = useTrashedPages().length;
  const now = useMinute();
  /** The page whose actions are open (its row held down). */
  const [acting, setActing] = useState<string | null>(null);

  return (
    <div className={styles.home}>
      {narrow ? <SyncNotice /> : null}
      <h1 className="sr-only">{t('Pages')}</h1>
      <ComposerStrip label={t('Create a page…')} shortcut="C" onCreate={() => openNewPage(null)} />
      {roots.length === 0 ? (
        <EmptyState
          scene="notes"
          title={t('No pages yet')}
          // Wide, the create strip right above (its C at its end) and the keys under say how one is made; on a phone the pebble at the foot is out of the way, so a line points to it, as the phone's says.
          text={narrow ? t('The + button, at the bottom, makes one.') : t(EMPTY_TEXT)}
          keys={narrow ? undefined : PAGE_KEYS.map(item => ({ ...item, label: t(item.label) }))}
        />
      ) : (
        <>
          {count >= RECENT_FROM ? (
            <section className={styles.homeSection} aria-labelledby="pages-recent">
              <h2 id="pages-recent" className={`${styles.homeHead} t-section`}>
                {t('Recent')}
              </h2>
              {narrow ? (
                <ul className={styles.allPages}>
                  {recent.map(id => (
                    <RecentRow key={id} id={id} now={now} onActions={setActing} />
                  ))}
                </ul>
              ) : (
                <ul className={styles.recent}>
                  {recent.map(id => (
                    <RecentTile key={id} id={id} now={now} />
                  ))}
                </ul>
              )}
            </section>
          ) : null}
          <section className={styles.homeSection} aria-labelledby="pages-all">
            <h2 id="pages-all" className={`${styles.homeHead} t-section`}>
              {t('All pages')}
            </h2>
            <ul className={styles.allPages}>
              {roots.map(id => (
                <PageRow key={id} id={id} now={now} narrow={narrow} onActions={setActing} />
              ))}
            </ul>
          </section>
        </>
      )}
      {binned > 0 ? (
        <Link to={paths.trash} className={`${styles.binLink} t-meta`}>
          <Icon name="trash" size={18} />
          {t('{count} in the bin', { count: plural(binned, 'page') })}
        </Link>
      ) : null}
      {narrow ? <PageActionsSheet id={acting} onDismiss={() => setActing(null)} /> : null}
    </div>
  );
}
