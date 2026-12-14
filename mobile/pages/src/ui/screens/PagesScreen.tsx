/**
 * Pages' home on the phone, laid out as Carnet's board is: the search strip (the pages alone), then
 * the pages changed last and every top-level page as rows, and the bottom bar whose pebble makes a
 * page. While there are only a few pages, a line says what one can hold; with none, the same empty
 * place as the board's. One quiet line leads to the pages in the bin. Back leaves the app.
 */
import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Dimensions, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';
import { useShallow } from 'zustand/react/shallow';

import { GEOMETRY } from '@unlease/design/palette';
import { SHAPES } from '@unlease/design/shapes';
import { APP_WORDS } from '@unlease/core/appWords';
import { t } from '@unlease/core/i18n';
import { RICH_KINDS, UNTITLED_PAGE } from '@unlease/pages/models/blocks';
import { ancestorPages } from '@unlease/pages/services/blocks';
import { isLockedPage } from '@unlease/pages/services/pagesAsk';
import { formatEdited, plural } from '@unlease/core/services/format';
import { matchRanges } from '@unlease/core/services/search';
import { searchSummary } from '@unlease/core/services/searchWords';
import { buildPageDocuments, searchPageDocuments, type PageSearchScope } from '@unlease/pages/services/pageSearch';
import { PAGES_SETTINGS_PLACES } from '@unlease/pages/services/settingsPlaces';
import { markupToPlain } from '@unlease/core/services/richText';
import { dateWords } from '@unlease/core/services/dates';
import { useMinute } from '@shared/app/hooks/useMinute';
import { childPagesOf, livePageIds, mentionLabel, pageEdited, useChildPages, usePagesSectionShown, useProtectedRoots, useRecentPages, useTrashedPages } from '@app/hooks/usePages';
import { useLibraryStore, type LibraryState } from '@app/store/libraryStore';
import { createPage, duplicateBlocks, trashPage } from '@app/store/pages';
import { requestTitleFocus, setExpanded } from '@app/store/pagesUi';
import { lockByHand, useFingerprintOn, useLockOpen, useSecureWhile } from '@shared/app/lock';
import { useShareFor } from '@shared/app/sharing';
import { useRootShares } from '@shared/app/store/sharesStore';
import { askLeave, selectDrawerOpen, setDrawerOpen, showSnack, useUiStore } from '@shared/app/store/uiStore';

import { AppText, Button, EdgeScrollView, EmptyState, FAB_CLEARANCE, FabMenu, Ground, Icon, ListRow, SearchHeader, Sheet, SHEET_INSET, SyncLine, Tappable, useArrivals, usePaced, usePullToSync } from '@shared/ui/components';
import { settingsFound, SettingsMatches, settingsScreenOf, type PhoneSettingsPlace } from '@shared/ui/features/settings/SettingsMatches';
import { RootFaces } from '@shared/ui/features/sharing/ShareSheet';
import { LockPanel } from '@shared/ui/features/lock';
import { Drawer } from '../navigation/Drawer';
import type { PagesView, ScreenProps } from '../navigation/types';
import { listIn, listMove, listOut, listPressDelay } from '@shared/ui/theme/motion';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

/** Under this many pages « Toutes les pages » already shows them at a glance: no « Récentes » to repeat them. */
const RECENT_FROM = 5;
const RECENT = 4;
/** A long list of pages opens with a screenful of rows and draws the rest right after (`usePaced`). */
const FIRST_ROWS = Math.ceil(Dimensions.get('window').height / 64) + 2;
const NO_GLANCE = { preview: '', path: '' } as const;
const NO_ROOTS: string[] = [];

/** A page's first words (its own content's, a sub-page's are its own) and the pages above it. */
function pageGlance(s: LibraryState, id: string): { readonly preview: string; readonly path: string } {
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
  // A protected page is listed only in its section, the lock open: its words stay out of a glance all the same.
  if (locked) preview = '';
  else walk(id, 0);
  const path = ancestorPages(s.blocks, id)
    .map(page => page.text.trim() || t(UNTITLED_PAGE))
    .join(' › ');
  return { preview, path };
}

function PageMark({ icon }: { icon: string | null }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  return <View style={styles.mark}>{icon ? <AppText style={styles.emoji}>{icon}</AppText> : <Icon name="page" size={24} color={theme.color.ink} />}</View>;
}

/**
 * A page as a row: its mark, its title, then where it sits or what it holds and when it changed.
 * Held down, it opens the page's actions, as its row in the drawer's tree does. Found by a search,
 * the words that matched are marked, as everywhere. A page shared itself shows who else has it, their
 * faces after its title.
 */
const PageRow = memo(function PageRow({ id, now, recent, onOpen, onActions, snippet, query }: { id: string; now: number; recent: boolean; onOpen: (id: string) => void; onActions?: (id: string) => void; snippet?: string; query?: string }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const page = useLibraryStore(s => s.blocks[id]);
  const share = useRootShares('block').get(id) ?? null;
  // A recent page shows where it sits and its first words; any other its sub-pages: each row works out only what it shows.
  const glance = useLibraryStore(useShallow(s => (recent ? pageGlance(s, id) : NO_GLANCE)));
  const subPages = useLibraryStore(s => (recent ? 0 : childPagesOf(s, id).length));
  const edited = useLibraryStore(s => pageEdited(s, id));
  if (!page) return null;
  const title = page.text.trim() || t(UNTITLED_PAGE);
  const facts = [recent ? glance.path || null : subPages > 0 ? plural(subPages, 'sub-page') : null, formatEdited(edited, now)].filter(Boolean).join(' · ');
  const line = snippet ?? (recent ? glance.preview : '');
  return (
    <Tappable
      unstable_pressDelay={listPressDelay}
      onPress={() => onOpen(id)}
      onLongPress={onActions ? () => onActions(id) : undefined}
      style={styles.row}
      accessibilityRole="link"
      accessibilityLabel={[title, share ? (share.role === 'owner' ? t('Shared with {people}', { people: share.members.map(member => member.person.name).join(', ') }) : t('Shared by {owner}', { owner: share.owner.name })) : null, line, facts].filter(Boolean).join(', ')}
      accessibilityActions={onActions ? [{ name: 'actions', label: t('More actions') }] : undefined}
      onAccessibilityAction={onActions ? () => onActions(id) : undefined}
    >
      <PageMark icon={page.icon} />
      <View style={styles.rowText}>
        <View style={styles.titleLine}>
          <AppText variant="bodyStrong" numberOfLines={1} highlight={query ? matchRanges(title, query) : undefined} style={styles.titleWords}>
            {title}
          </AppText>
          {/* On the ground: the faces' edge is the wall's. */}
          <RootFaces type="block" id={id} size={16} ring={theme.color.wall} />
        </View>
        {line ? (
          <AppText variant="meta" numberOfLines={1} highlight={query ? matchRanges(line, query) : undefined}>
            {line}
          </AppText>
        ) : null}
        <AppText variant="meta" numberOfLines={1}>
          {facts}
        </AppText>
      </View>
    </Tappable>
  );
});

/**
 * A page's actions, from its row in the drawer's tree held down: the web tree's « + » and menu (a
 * sub-page, a copy, the bin, the bin's slip taking it back). What someone shares with this person
 * offers only what they may do: to view, no sub-page (and the sheet says why, once); inside a share
 * viewed, no copy beside it nor the bin; a member's shared page is left (« Quitter », asked by the
 * shell), never binned.
 */
function PageActionsSheet({ id, onDismiss, onOpen, onNewPage }: { id: string | null; onDismiss: () => void; onOpen: (id: string) => void; onNewPage: (parentId: string) => void }) {
  const styles = useThemedStyles(makeStyles);
  // Kept while the sheet leaves, so its title does not change on the way out.
  const [shown, setShown] = useState(id);
  if (id && id !== shown) setShown(id);
  const title = useLibraryStore(s => (shown ? s.blocks[shown]?.text.trim() || t(UNTITLED_PAGE) : ''));
  const share = useShareFor(shown ? { type: 'block', id: shown } : null);
  const viewing = share?.role === 'viewer';
  const member = share !== null && share.role !== 'owner' && share.root.id === shown ? share : null;
  const inside = viewing && member === null;
  const act = (run: (page: string) => void) => () => {
    onDismiss();
    if (id) run(id);
  };
  return (
    <Sheet visible={id !== null} onDismiss={onDismiss} title={title}>
      {viewing && share ? (
        <AppText variant="meta" style={styles.viewing}>
          {t('{owner} shares this page with you: you can view it.', { owner: share.owner.name })}
        </AppText>
      ) : null}
      {viewing ? null : <ListRow icon="pagePlus" title={t('Add a sub-page')} onPress={act(onNewPage)} />}
      {inside ? null : (
        <ListRow
          icon="copy"
          title={t('Duplicate')}
          onPress={act(page => {
            const [copy] = duplicateBlocks(null, [page]);
            // Nothing was copied when the write was refused: nowhere to go.
            if (copy && useLibraryStore.getState().blocks[copy]) onOpen(copy);
          })}
        />
      )}
      {member ? (
        <ListRow icon="trash" title={t('Leave')} danger onPress={act(() => askLeave([member]))} />
      ) : inside ? null : (
        <ListRow
          icon="trash"
          title={t('Move to bin')}
          danger
          onPress={act(page => {
            const undo = trashPage(page);
            showSnack(t('Page moved to the bin'), { label: t('Undo'), run: undo }, { tone: 'success' });
          })}
        />
      )}
    </Sheet>
  );
}

/** The pages a query finds, the best first, with the words that matched: outside the protected section, or in it (`protected`), the lock open. */
function usePageResults(query: string, scope: PageSearchScope) {
  const revision = useLibraryStore(s => s.revision);
  const lockOpen = useLockOpen();
  return useMemo(() => {
    const wanted = query.trim();
    if (!wanted || (scope === 'protected' && !lockOpen)) return [];
    const { blocks, blocksByParent } = useLibraryStore.getState();
    return searchPageDocuments(buildPageDocuments(blocks, blocksByParent, mentionLabel, scope), wanted);
    // The revision stands for every change of the library.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, revision, scope, lockOpen]);
}

export function PagesScreen({ navigation, route }: ScreenProps<'Pages'>) {
  // A setting a search found: its screen, with its section where that screen takes one (the import's and the erase's take none).
  const openSettingsPlace = (place: PhoneSettingsPlace): void => {
    const screen = settingsScreenOf(place);
    if (screen === 'Import' || screen === 'Erase') navigation.navigate(screen);
    else navigation.navigate(screen, place.section ? { section: place.section } : undefined);
  };
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  // The pages, or the protected section's (`pages/services/protectedPages`), as Carnet's board shows its own: its pages only
  // once the lock is open, nothing captured of the screen meanwhile, a page made there born protected.
  const [view, setView] = useState<PagesView>(route.params?.view ?? 'pages');
  const inSection = view === 'protected';
  const lockOpen = useLockOpen();
  const fingerprint = useFingerprintOn();
  const sectionShown = usePagesSectionShown();
  const shut = inSection && !lockOpen;
  useSecureWhile(inSection && lockOpen);
  const results = usePageResults(query, inSection ? 'protected' : 'live');
  const protectedRoots = useProtectedRoots();
  const pageRoots = useChildPages(null);
  const roots = inSection ? (lockOpen ? protectedRoots : NO_ROOTS) : pageRoots;
  const { count: shownRoots } = usePaced(roots.length, FIRST_ROWS);
  const { count: shownResults } = usePaced(results.length, FIRST_ROWS, 40, query);
  const count = useLibraryStore(s => livePageIds(s).length);
  const recent = useRecentPages(RECENT);
  // What arrives while the home is shown settles in; back from a search, the lists are shown whole.
  const arrivedRecent = useArrivals(recent, searching ? 'search' : 'home');
  const arrivedRoots = useArrivals(roots, searching ? 'search' : 'home');
  const binned = useTrashedPages().length;
  const drawerOpen = useUiStore(selectDrawerOpen);
  const now = useMinute();
  const pullToSync = usePullToSync();

  const showView = (next: PagesView): void => {
    setQuery('');
    setView(next);
  };
  // Asked from elsewhere (a page's « Protégées » crumb): that view, then the param is cleared.
  const askedView = route.params?.view;
  useEffect(() => {
    if (!askedView) return;
    navigation.setParams({ view: undefined });
    showView(askedView);
    // Only the param should trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedView]);
  // The section turned off from another device while shown: back to the pages.
  useEffect(() => {
    if (inSection && !sectionShown) showView('pages');
  }, [inSection, sectionShown]);

  // Back ends a search, then leaves the protected section, before it leaves the app.
  useFocusEffect(
    useCallback(() => {
      if (!searching && !inSection) return undefined;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (searching) setQuery('');
        else setView('pages');
        return true;
      });
      return () => subscription.remove();
    }, [searching, inSection]),
  );

  const openPage = useCallback((id: string) => navigation.navigate('Page', { id }), [navigation]);
  // A page found opens at the block that matched, as on the web.
  const openFound = (id: string, block: string | null): void => navigation.navigate('Page', block ? { id, block } : { id });
  const newPage = (parentId: string | null = null): void => {
    // Made at the top of the protected section: born protected.
    const id = createPage({ parentId, locked: parentId === null && inSection });
    if (parentId) setExpanded(parentId, true);
    requestTitleFocus(id);
    openPage(id);
  };
  /** The page whose actions are open (its tree row held down). */
  const [acting, setActing] = useState<string | null>(null);

  // A search asked for from the launcher's shortcut: the strip takes the keyboard.
  const [searchFocus, setSearchFocus] = useState(0);
  // The launcher's shortcuts arrive as a `capture` param: act once, then clear it.
  const capture = route.params?.capture;
  useEffect(() => {
    if (!capture) return;
    navigation.setParams({ capture: undefined });
    if (capture === 'page') newPage(null);
    if (capture === 'search') setSearchFocus(n => n + 1);
    // Only the param should trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capture]);

  return (
    <View style={styles.screen}>
      <Ground />
      <SearchHeader
        query={query}
        onQuery={setQuery}
        onMenu={() => setDrawerOpen(true)}
        placeholder={inSection ? t('Search in “{view}”', { view: t('Protected') }) : APP_WORDS.pages.search}
        focusKey={searchFocus}
        onServer={() => navigation.navigate('Admin', { section: 'server' })}
        localText={t('No server: pages stay on this phone.')}
      />
      <EdgeScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: FAB_CLEARANCE + insets.bottom }}
        refreshControl={pullToSync}
      >
        <SyncLine />
        {inSection && !searching ? (
          <View style={styles.viewTitle}>
            <AppText variant="title" accessibilityRole="header" style={styles.viewTitleText}>
              {t('Protected')}
            </AppText>
            {lockOpen ? (
              <Button
                kind="text"
                small
                icon="lock"
                label={t('Lock')}
                onPress={() => {
                  setQuery('');
                  lockByHand();
                }}
              />
            ) : null}
          </View>
        ) : null}
        {shut ? (
          // Shut: the lock over the shapes of what it keeps, in place of the pages.
          <LockPanel ghosts="page" what={fingerprint ? t('Your protected pages open with your fingerprint or the password.') : t('Your protected pages open with the password.')} />
        ) : searching ? (
          <View>
            {/* The settings the words name, above the pages (the protected section's search looks through its pages alone). */}
            {inSection ? null : (
              <SettingsMatches
                query={query}
                own={PAGES_SETTINGS_PLACES}
                onOpen={place => openSettingsPlace(place)}
              />
            )}
            {/* The count over the results; as in every app, nothing found is the search's empty state: what it looks through under the count. */}
            {results.length === 0 ? (
              <EmptyState scene="search" title={searchSummary(query, 0, inSection ? 0 : settingsFound(query, PAGES_SETTINGS_PLACES))} text={APP_WORDS.pages.searchHint} />
            ) : (
              <AppText variant="meta" style={styles.notice}>
                {searchSummary(query, results.length)}
              </AppText>
            )}
            {results.slice(0, shownResults).map(hit => (
              <PageRow key={hit.pageId} id={hit.pageId} now={now} recent onOpen={id => openFound(id, hit.blockId)} onActions={setActing} snippet={hit.snippet || undefined} query={query} />
            ))}
          </View>
        ) : inSection ? (
          roots.length === 0 ? (
            <EmptyState scene="archive" title={t('No protected pages')} text={t('Protect a page from its menu: it then shows only here, behind the password.')} />
          ) : (
            <LayoutAnimationConfig skipEntering skipExiting>
              <View style={styles.section}>
                {roots.slice(0, shownRoots).map(id => (
                  <Animated.View key={id} layout={listMove} entering={arrivedRoots.has(id) ? listIn : undefined} exiting={listOut}>
                    <PageRow id={id} now={now} recent={false} onOpen={openPage} onActions={setActing} />
                  </Animated.View>
                ))}
              </View>
            </LayoutAnimationConfig>
          )
        ) : roots.length === 0 ? (
          <EmptyState scene="notes" title={t('No pages yet')} text={t('The + button, at the bottom, makes one.')} />
        ) : (
          <>
            {/* A page leaving fades where it was and the others close ranks; one arriving settles in after them. A section shown whole (opened, back from a search) just is there, and goes whole. */}
            {count >= RECENT_FROM ? (
              <LayoutAnimationConfig skipEntering skipExiting>
                <View style={styles.section}>
                  <AppText variant="section" style={styles.head} accessibilityRole="header">
                    {t('Recent')}
                  </AppText>
                  {recent.map(id => (
                    <Animated.View key={id} layout={listMove} entering={arrivedRecent.has(id) ? listIn : undefined} exiting={listOut}>
                      <PageRow id={id} now={now} recent onOpen={openPage} onActions={setActing} />
                    </Animated.View>
                  ))}
                </View>
              </LayoutAnimationConfig>
            ) : null}
            <LayoutAnimationConfig skipEntering skipExiting>
              <View style={styles.section}>
                <AppText variant="section" style={styles.head} accessibilityRole="header">
                  {t('All pages')}
                </AppText>
                {roots.slice(0, shownRoots).map(id => (
                  <Animated.View key={id} layout={listMove} entering={arrivedRoots.has(id) ? listIn : undefined} exiting={listOut}>
                    <PageRow id={id} now={now} recent={false} onOpen={openPage} onActions={setActing} />
                  </Animated.View>
                ))}
              </View>
            </LayoutAnimationConfig>
          </>
        )}
        {binned > 0 && !searching && !inSection ? (
          <Tappable onPress={() => navigation.navigate('Trash')} style={styles.binLink} accessibilityRole="link">
            <Icon name="trash" size={18} color={theme.color.inkMuted} />
            <AppText variant="meta">{t('{pages} in the bin', { pages: plural(binned, 'page') })}</AppText>
          </Tappable>
        ) : null}
      </EdgeScrollView>
      {shut ? null : <FabMenu actions={[{ icon: 'plus', label: t('New page'), onPress: () => newPage(null) }]} />}
      <Drawer
        open={drawerOpen}
        current={inSection ? 'protected' : 'pages'}
        onClose={() => setDrawerOpen(false)}
        onPages={() => showView('pages')}
        onPage={openPage}
        onPageActions={setActing}
        onNewPage={() => newPage(null)}
        onProtected={() => showView('protected')}
        onTrash={() => navigation.navigate('Trash')}
        onSettings={() => navigation.navigate('Settings')}
        onAdmin={() => navigation.navigate('Admin')}
      />
      <PageActionsSheet id={acting} onDismiss={() => setActing(null)} onOpen={openPage} onNewPage={newPage} />
    </View>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    section: { paddingTop: 8 },
    head: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
    notice: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
    // The protected section's name over its pages, its « Verrouiller » small beside it, as Carnet's views.
    viewTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48, paddingLeft: 16, paddingRight: 8, paddingTop: 12 },
    viewTitleText: { flexShrink: 1 },
    // A list row's geometry (inset 6, padded 10): the mark on the section heads' 16, the words at 56.
    row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 64, marginHorizontal: 6, paddingHorizontal: 10, paddingVertical: 8, marginVertical: GEOMETRY.rowGap / 2, ...corners(SHAPES.tab) },
    rowText: { flex: 1, gap: 1 },
    // The title, then the faces of who else has the page: the words give way, the faces stay whole.
    titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    titleWords: { flexShrink: 1 },
    // A sheet's lead, on its rows' column: whose page this is, over what is left to do with it.
    viewing: { paddingHorizontal: SHEET_INSET, paddingBottom: 8 },
    // An emoji is a little wider than a glyph: its 32 box takes the 24 slot's room, centred on it.
    mark: { width: 32, height: 32, marginHorizontal: -4, alignItems: 'center', justifyContent: 'center' },
    emoji: { fontSize: 24, lineHeight: 30 },
    binLink: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'center', minHeight: 48, marginTop: 20, paddingHorizontal: 14, ...corners(SHAPES.chip) },
  });
