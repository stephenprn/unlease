/**
 * One page of the knowledge base on the phone, written in place as on the web: the pages above it
 * on one line, its icon and title, then its blocks. While a block holds the caret, a bar rides on
 * the keyboard with its actions; the top bar undoes and redoes, and its menu adds a sub-page,
 * moves, copies, shares or bins the page. The title joins the top bar once it has scrolled up
 * under it. A page in the bin reads as it is and takes nothing: its banner restores it or deletes it
 * for good, as the web's does. A page someone shares with this person to view reads as it is too,
 * and its menu offers nothing that would be refused (no sub-page, history or « Ne pas montrer à
 * Claude »; inside a viewed share, no move, copy, lock or bin either); a member's shared page is
 * left (« Quitter », asked first by the shell), never binned.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, Share, StyleSheet, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CommonActions, StackActions } from '@react-navigation/native';

import { SHAPES } from '@unlease/design/shapes';
import { t } from '@unlease/core/i18n';
import { UNTITLED_PAGE, type BlockTarget } from '@unlease/pages/models/blocks';
import { ancestorPages, isInBin } from '@unlease/pages/services/blocks';
import { isPrivatePage, lockingPage } from '@unlease/pages/services/pagesAsk';
import { isLockedPage, trailInSection } from '@unlease/pages/services/protectedPages';
import { formatEdited, plural } from '@unlease/core/services/format';
import { PAGES_TEXT_LIMITS } from '@unlease/pages/sync/types';
import { pageEdited } from '@app/hooks/usePages';
import { closePagesAsk, openPagesAsk, usePagesAskSettings } from '@app/pagesAsk';
import { useLibraryStore } from '@app/store/libraryStore';
import { canRedo, canUndo, redoPage, undoPage } from '@app/store/pageHistory';
import { createPage, duplicateBlocks, insertBlock, renamePage, restorePage, setPageLocked, setPagePrivate, splitTitle, trashPage } from '@app/store/pages';
import { expandAll, rememberPage, requestTitleFocus, takeTitleFocus } from '@app/store/pagesUi';
import { lockByHand, lockState, useLockOpen, useSecureWhile } from '@shared/app/lock';
import { askLeave, showSnack } from '@shared/app/store/uiStore';
import { contactPlace, eventPlace, notesPlace, openInApp } from '@shared/app/openApp';
import { useMinute } from '@shared/app/hooks/useMinute';
import { SharedFaces, SharedFacesButton, useShareAction } from '@shared/ui/features/sharing/ShareSheet';

import { AppText, Button, EdgeScrollView, EmptyState, Ground, Icon, IconButton, Menu, Organic, Tappable } from '@shared/ui/components';
import { useGrowingInput } from '@shared/ui/components/useGrowingInput';
import { LockPanel, LockPasswordSheet } from '@shared/ui/features/lock';
import { useKeyboardTop } from '@shared/ui/components/useKeyboardVisible';
import { BlockBar } from '../features/pages/BlockBar';
import { blockTop, drawnBlock, flashBlock, openTogglesAbove } from '../features/pages/blockJump';
import { BlockList } from '../features/pages/BlockView';
import { EventsMentioning } from '@carnet/ui/features/events/EventsMentioning';
import { caretHeld, flushAll, focusBlock, resyncFields, useEditorStore } from '../features/pages/editorStore';
import { MediaHost } from '../features/pages/MediaBlock';
import { PageAskSheet } from '../features/pages/PageAskSheet';
import { PageContext, type PageContextValue } from '../features/pages/PageContext';
import { pageMarkdown } from '../features/pages/pageExport';
import { openPageSheet } from '../features/pages/sheetStore';
import { PageSheets } from '../features/pages/PageSheets';
import { DeletePageDialog } from '../features/pages/PagesBin';
import { PageTemplates, useBlankPage } from '../features/pages/PageTemplates';
import { TableSheetHost } from '../features/pages/TableSheets';
import type { ScreenProps } from '../navigation/types';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import { fontFamily } from '@shared/ui/theme/typography';

const SAVE_AFTER_MS = 350;

/** The protected section's crumb, first in the trail of a page in it. */
const SECTION_CRUMB = '#protected';

/**
 * The pages above this one, on one line: the first, then the parent; what does not fit folds into
 * « … », which opens a menu of those pages (`onFold`), as the web's does. In the protected section,
 * the section leads (`onSection`), then its pages from its root down.
 */
function Breadcrumb({ id, shut, onOpen, onFold, onSection }: { id: string; shut: boolean; onOpen: (id: string) => void; onFold: () => void; onSection: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  // In the protected section: the section first, then its pages from the root down (what sits above the root is outside); shut, the section alone.
  const inSection = useLibraryStore(s => isLockedPage(s.blocks, id));
  const joined = useLibraryStore(s => (shut ? '' : trailInSection(s.blocks, id, ancestorPages(s.blocks, id)).map(page => page.id).join(',')));
  const ids = joined ? joined.split(',') : [];
  const blocks = useLibraryStore(s => s.blocks);
  if (ids.length === 0 && !inSection) return null;
  const folded = ids.length - 2;
  const pages = folded > 0 ? [ids[0]!, null, ids[ids.length - 1]!] : ids;
  const shown = inSection ? [SECTION_CRUMB, ...pages] : pages;
  return (
    <View style={styles.crumbs} accessibilityRole="toolbar" accessibilityLabel={t('Pages above')}>
      {shown.map((crumb, index) => (
        <React.Fragment key={crumb ?? 'fold'}>
          {index > 0 ? <Icon name="chevronRight" size={14} color={theme.color.inkMuted} /> : null}
          {crumb === SECTION_CRUMB ? (
            <Tappable onPress={onSection} hitSlop={{ top: 6, bottom: 6 }} style={styles.crumb} accessibilityRole="link">
              <Icon name="lock" size={14} color={theme.color.inkMuted} />
              <AppText variant="metaStrong" numberOfLines={1} style={styles.crumbText}>
                {t('Protected')}
              </AppText>
            </Tappable>
          ) : crumb ? (
            <Tappable onPress={() => onOpen(crumb)} hitSlop={{ top: 6, bottom: 6 }} style={styles.crumb} accessibilityRole="link">
              {blocks[crumb]?.icon ? <AppText variant="meta">{blocks[crumb]!.icon}</AppText> : null}
              <AppText variant="metaStrong" numberOfLines={1} style={styles.crumbText}>
                {blocks[crumb]?.text.trim() || t(UNTITLED_PAGE)}
              </AppText>
            </Tappable>
          ) : (
            <Tappable onPress={onFold} hitSlop={{ top: 6, bottom: 6 }} style={[styles.crumb, styles.fold]} accessibilityRole="button" accessibilityLabel={t('{pages} above', { pages: plural(folded, 'page') })}>
              <AppText variant="metaStrong">…</AppText>
            </Tappable>
          )}
        </React.Fragment>
      ))}
    </View>
  );
}

/** When the page last changed, its blocks included: at the breadcrumb's end, as on the web. */
function Edited({ id }: { id: string }) {
  const styles = useThemedStyles(makeStyles);
  const edited = useLibraryStore(s => pageEdited(s, id));
  const now = useMinute();
  return (
    <AppText variant="meta" numberOfLines={1} style={styles.edited}>
      {formatEdited(edited, now)}
    </AppText>
  );
}

/** The page's title, typed in place: Enter takes what follows the caret into the first paragraph. */
function TitleField({ id, readOnly, onFocusChange }: { id: string; readOnly: boolean; onFocusChange: (focused: boolean) => void }) {
  // A long title's lines stay still as it wraps onto one more (`useGrowingInput`).
  const growing = useGrowingInput();
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const stored = useLibraryStore(s => s.blocks[id]?.text ?? '');
  const [draft, setDraft] = useState(stored);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const saved = useRef(stored);
  const [focused, setFocused] = useState(false);
  const selection = useRef({ start: 0, end: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [autoFocus] = useState(() => takeTitleFocus(id));

  useEffect(() => {
    if (focused || stored === saved.current) return;
    saved.current = stored;
    setDraft(stored);
  }, [stored, focused]);

  const epoch = useEditorStore(s => s.epoch);
  useEffect(() => {
    if (epoch === 0) return;
    const current = useLibraryStore.getState().blocks[id]?.text ?? '';
    saved.current = current;
    setDraft(current);
  }, [epoch, id]);

  const save = useCallback(
    (text: string) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (text === saved.current) return;
      saved.current = renamePage(id, saved.current, text);
      if (saved.current !== text) setDraft(saved.current);
    },
    [id],
  );
  useEffect(() => () => save(draftRef.current), [save]);

  // A caret asked for the page itself (a template picked on a page with no title, an undo back to it): the title takes it, at its end.
  const input = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const attach = growing.attach;
  const ref = useCallback(
    (node: React.ComponentRef<typeof TextInput> | null) => {
      input.current = node;
      attach(node);
    },
    [attach],
  );
  const request = useEditorStore(s => (s.focusRequest?.id === id ? s.focusRequest : null));
  useEffect(() => {
    if (!request || readOnly) return;
    useEditorStore.setState({ focusRequest: null });
    const field = input.current;
    if (!field) return;
    const at = typeof request.at === 'number' ? Math.min(request.at, draftRef.current.length) : request.at === 'start' ? 0 : draftRef.current.length;
    selection.current = { start: at, end: at };
    field.focus();
    requestAnimationFrame(() => field.setSelection(at, at));
  }, [request, readOnly]);

  return (
    <TextInput
      ref={ref}
      value={draft}
      editable={!readOnly}
      autoFocus={autoFocus && !readOnly}
      multiline
      submitBehavior="submit"
      onSubmitEditing={() => {
        const text = draftRef.current;
        const caret = Math.min(selection.current.start, text.length);
        save(text);
        setDraft(text.slice(0, caret));
        saved.current = text.slice(0, caret);
        focusBlock(splitTitle(id, text.slice(0, caret), text.slice(caret)), 'start');
      }}
      onChangeText={text => {
        const clean = text.replace(/\n/g, ' ');
        setDraft(clean);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => save(draftRef.current), SAVE_AFTER_MS);
      }}
      onSelectionChange={event => {
        selection.current = event.nativeEvent.selection;
      }}
      onFocus={() => {
        // Handed the caret by Android as a block holding it is moved: the block takes it back at once.
        if (caretHeld()) return;
        setFocused(true);
        onFocusChange(true);
      }}
      onBlur={() => {
        save(draftRef.current);
        setFocused(false);
        onFocusChange(false);
      }}
      placeholder={t(UNTITLED_PAGE)}
      placeholderTextColor={theme.color.inkFaint}
      selectionColor={theme.color.highlight}
      selectionHandleColor={theme.color.focus}
      cursorColor={theme.color.focus}
      maxLength={PAGES_TEXT_LIMITS.block.text}
      style={[styles.title, { fontFamily: fontFamily(theme, 'Bold') }]}
      accessibilityLabel={t('Page title')}
    />
  );
}

/**
 * A page in the bin reads as it is: binned itself, it comes back (« Restaurer ») or goes for good
 * (`onDelete`: the screen asks first); under a binned page, it says so and comes back with it.
 */
function BinBanner({ id, onDelete }: { id: string; onDelete: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const own = useLibraryStore(s => s.blocks[id]?.trashedAt != null);
  return (
    <Organic outline="panel" style={styles.binBanner}>
      <AppText variant="meta" style={styles.binText}>
        {own ? t('This page is in the bin: it can’t be edited.') : t('A page above this one is in the bin.')}
      </AppText>
      {own ? (
        <View style={styles.binActions}>
          <Button
            kind="tonal"
            small
            label={t('Restore')}
            icon="restore"
            onPress={() => {
              const undo = restorePage(id);
              showSnack(t('Page restored'), { label: t('Undo'), run: undo }, { tone: 'success' });
            }}
          />
          <Button kind="text" small label={t('Delete forever')} onPress={onDelete} />
        </View>
      ) : null}
    </Organic>
  );
}

export function PageScreen({ navigation, route }: ScreenProps<'Page'>) {
  const id = route.params.id;
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const exists = useLibraryStore(s => s.blocks[id]?.kind === 'page' && s.blocks[id]?.deletedAt === null);
  const title = useLibraryStore(s => s.blocks[id]?.text.trim() || t(UNTITLED_PAGE));
  const icon = useLibraryStore(s => s.blocks[id]?.icon ?? null);
  const binned = useLibraryStore(s => isInBin(s.blocks, id));
  // A page shared with everything under it; where it sits in each person's pages is theirs.
  const sharing = useShareAction({ type: 'block', id }, title, t('Each person keeps the page where they like among their own.'));
  // Shared with this person as a viewer (itself, or a page above it): read, never written.
  const viewing = sharing.share?.role === 'viewer';
  // Someone else's page, shared with this person itself (not one above it): theirs to place, lock and leave, never to bin.
  const member = sharing.share !== null && sharing.share.role !== 'owner' && sharing.share.root.id === id ? sharing.share : null;
  // A page inside what is shared to view: nothing of it is this person's, not even where it sits.
  const inside = viewing && member === null;
  // Left (from its menu, its sheet, or by its owner's doing): it is no longer here, the screen goes back.
  const wasMember = useRef(false);
  useEffect(() => {
    if (wasMember.current && sharing.share === null && navigation.canGoBack()) navigation.goBack();
    wasMember.current = member !== null;
  }, [member, sharing.share, navigation]);
  const readOnly = binned || viewing;
  const empty = useLibraryStore(s => (s.blocksByParent[id]?.length ?? 0) === 0);
  const blank = useBlankPage(id);
  // Read again with every change, so the arrows know whether there is a step to take.
  useLibraryStore(s => s.revision);
  const [menu, setMenu] = useState(false);
  /** The pages folded into the breadcrumb's « … », listed as a menu. */
  const [folding, setFolding] = useState(false);
  /** The page asked about before it goes for good (from the bin's banner). */
  const [deleting, setDeleting] = useState<string | null>(null);
  const [titleFocused, setTitleFocused] = useState(false);
  const [titleUnder, setTitleUnder] = useState(false);
  const titleBottom = useRef(0);
  const editing = useEditorStore(s => s.focused !== null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const ask = usePagesAskSettings() !== null;
  const kept = useLibraryStore(s => isPrivatePage(s.blocks, id));
  // Behind the lock (its own, or a page's above it): shut, its head shows and its blocks wait under the lock.
  const locker = useLibraryStore(s => lockingPage(s.blocks, id));
  const lockOpen = useLockOpen();
  const shut = locker !== null && !lockOpen;
  const [choosing, setChoosing] = useState(false);
  // Open, what it holds stays out of screenshots and the recent apps' thumbnails.
  useSecureWhile(locker !== null && lockOpen);
  // The keyboard's overlap, known even when it was up before this page opened (a sub-page made while typing).
  const keyboardTop = useKeyboardTop();
  const frame = useRef<React.ComponentRef<typeof View>>(null);
  const [frameBottom, setFrameBottom] = useState<number | null>(null);
  const keyboardPad = keyboardTop !== null && frameBottom !== null ? Math.max(0, frameBottom - keyboardTop) : 0;

  useEffect(() => {
    if (!exists) return;
    rememberPage(id);
    expandAll(ancestorPages(useLibraryStore.getState().blocks, id).map(page => page.id));
  }, [id, exists]);

  // Opened at a block (a source Claude cited): the toggles above it opened, scrolled to, lit a moment.
  const target = route.params.block;
  useEffect(() => {
    if (!target || !exists) return;
    const shown = drawnBlock(target);
    openTogglesAbove(shown, id);
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const done = (): void => navigation.setParams({ block: undefined });
    const find = (): void => {
      const content = scroll.current?.getInnerViewRef();
      if (!content) return done();
      void blockTop(shown, content).then(top => {
        if (stopped) return;
        if (top === null) {
          tries += 1;
          // Drawn a moment later (a toggle just opened); not drawn in two seconds, it is not here.
          if (tries < 40) timer = setTimeout(find, 50);
          else done();
          return;
        }
        scroll.current?.scrollTo({ y: Math.max(0, top - 96), animated: true });
        flashBlock(shown);
        done();
      });
    };
    timer = setTimeout(find, 80);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [target, exists, id, navigation]);

  /** A source Claude cited: its page, at its block, this one scrolled, another opened (or gone back to). */
  const openAt = useCallback(
    (pageId: string, blockId: string | null) => {
      closePagesAsk();
      flushAll();
      if (pageId === id) {
        if (blockId) navigation.setParams({ block: blockId });
        return;
      }
      const routes = navigation.getState().routes;
      const at = routes.findIndex(route => route.name === 'Page' && (route.params as { id?: string } | undefined)?.id === pageId);
      if (at < 0) {
        navigation.push('Page', { id: pageId, ...(blockId ? { block: blockId } : {}) });
        return;
      }
      navigation.pop(routes.length - 1 - at);
      if (blockId) navigation.dispatch({ ...CommonActions.setParams({ block: blockId }), source: routes[at]!.key });
    },
    [navigation, id],
  );

  // A page already open further down (the breadcrumb's parent) is gone back to, never opened twice: two editors of one page share its fields' handles.
  const showPage = useCallback(
    (pageId: string) => {
      const routes = navigation.getState().routes;
      const at = routes.findIndex(route => route.name === 'Page' && (route.params as { id?: string } | undefined)?.id === pageId);
      if (at >= 0) navigation.pop(routes.length - 1 - at);
      else navigation.push('Page', { id: pageId });
    },
    [navigation],
  );

  const openPage = useCallback(
    (pageId: string) => {
      flushAll();
      if (pageId !== id) showPage(pageId);
    },
    [showPage, id],
  );

  const openTarget = useCallback(
    (target: BlockTarget) => {
      flushAll();
      if (target.type === 'page') {
        if (target.id !== id) showPage(target.id);
        return;
      }
      // A person opens in Contacts; Carnet's notes, collections and links in Carnet: the app when it is installed, else on the web.
      if (target.type === 'contact') {
        void openInApp('contacts', contactPlace(target.id));
        return;
      }
      // An event opens in Agenda.
      if (target.type === 'event') {
        void openInApp('calendar', eventPlace(target.id));
        return;
      }
      if (target.type === 'link') {
        void openInApp('notes', notesPlace('link', target.id));
        return;
      }
      if (target.type !== 'note') return;
      const note = useLibraryStore.getState().notes[target.id];
      if (!note || note.deletedAt !== null) return;
      void openInApp('notes', notesPlace(note.kind === 'links' ? 'line' : 'note', target.id));
    },
    [showPage, id],
  );

  // A heading picked in a table of contents: the page goes to it as to a block Claude cited.
  const jumpTo = useCallback(
    (blockId: string) => {
      flushAll();
      navigation.setParams({ block: blockId });
    },
    [navigation],
  );

  const context = useMemo<PageContextValue>(() => ({ page: id, readOnly, openTarget, jumpTo }), [id, readOnly, openTarget, jumpTo]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>): void => {
    const under = event.nativeEvent.contentOffset.y > titleBottom.current;
    if (under !== titleUnder) setTitleUnder(under);
  };

  const step = (direction: 'undo' | 'redo'): void => {
    flushAll();
    const caret = direction === 'undo' ? undoPage(id) : redoPage(id);
    resyncFields();
    if (caret) focusBlock(caret.block, caret.offset);
  };

  /** A press under the last block: into its words when it is an empty paragraph, else a new one. */
  const writeAtEnd = (): void => {
    if (readOnly) return;
    flushAll();
    const { blocks, blocksByParent } = useLibraryStore.getState();
    const children = blocksByParent[id] ?? [];
    const last = blocks[children[children.length - 1] ?? ''];
    if (last && last.kind === 'text' && last.text === '') {
      focusBlock(last.id, 'start');
      return;
    }
    focusBlock(insertBlock(id, id, children.length, { kind: 'text', text: '' }), 'start');
  };

  if (!exists) {
    return (
      <View style={styles.screen}>
        <Ground />
        {/* Back where every page's bar holds it. */}
        <View style={{ paddingTop: insets.top }}>
          <View style={styles.bar}>
            <IconButton icon="back" label={t('Back')} onPress={() => navigation.goBack()} />
          </View>
        </View>
        <EmptyState scene="trash" title={t('Not found')} text={t('This page no longer exists.')} />
      </View>
    );
  }

  const ownKept = useLibraryStore.getState().blocks[id]?.private === true;
  // The breadcrumb's folded pages: those between the first and the parent, nearest the first at the top.
  const above = trailInSection(useLibraryStore.getState().blocks, id, ancestorPages(useLibraryStore.getState().blocks, id));
  const foldedItems = above.slice(1, -1).map(page => ({ label: page.icon ? `${page.icon} ${page.text.trim() || t(UNTITLED_PAGE)}` : page.text.trim() || t(UNTITLED_PAGE), icon: 'page' as const, onPress: () => openPage(page.id) }));
  const protect = (): void => {
    flushAll();
    setPageLocked(id, true);
    showSnack(t('Page protected: it is now in Protected'), undefined, { tone: 'success' });
  };
  const lockItems =
    locker === null
      ? [{ label: t('Protect with a password'), icon: 'lock' as const, onPress: () => (lockState().check ? protect() : setChoosing(true)) }]
      : locker === id && lockOpen
        ? [
            {
              label: t('Remove the protection'),
              icon: 'unlock' as const,
              onPress: () => {
                setPageLocked(id, false);
                showSnack(t('This page no longer asks for the password'), undefined, { tone: 'success' });
              },
            },
          ]
        : [];
  const toBin = {
    label: t('Move to bin'),
    icon: 'trash' as const,
    danger: true,
    onPress: () => {
      flushAll();
      const undo = trashPage(id);
      navigation.goBack();
      showSnack(t('Page moved to the bin'), { label: t('Undo'), run: undo }, { tone: 'success' });
    },
  };
  // A member of this very page leaves it (asked first, `LeaveDialog`: its owner keeps it whole), never bins
  // it; inside a share viewed, a page is not this person's to put away at all.
  const away = member
    ? { label: t('Leave'), icon: 'trash' as const, danger: true, separatorBefore: true, onPress: () => askLeave([member]) }
    : inside
      ? null
      : toBin;
  const move = { label: t('Move to…'), icon: 'transfer' as const, onPress: () => openPageSheet({ kind: 'movePage', page: id }) };
  // Behind the shut lock, only what its title allows: a move, its protection, the bin.
  const shutItems = [...(inside ? [] : [move, ...lockItems]), ...(away ? [away] : [])];
  const markdown = {
    label: t('Share as Markdown'),
    icon: 'share' as const,
    onPress: () => {
      flushAll();
      Share.share({ message: pageMarkdown(id), title }).catch(() => {});
    },
  };
  // The web's menu: shared to view, what would change the page is left out (a sub-page, its history, what
  // Claude may read); inside a viewed share, so is where it sits, a copy beside it (it would land in the share),
  // its lock and the bin. Reading, asking, taking its words elsewhere and seeing who has it stay.
  const menuItems = [
    ...(ask && !kept ? [{ label: t('Ask Claude'), icon: 'sparkle' as const, onPress: () => openPagesAsk(id) }] : []),
    ...(viewing
      ? []
      : [
          {
            label: t('Add a sub-page'),
            icon: 'pagePlus' as const,
            onPress: () => {
              flushAll();
              const child = createPage({ parentId: id });
              requestTitleFocus(child);
              openPage(child);
            },
          },
        ]),
    ...(inside
      ? []
      : [
          move,
          {
            label: t('Duplicate'),
            icon: 'copy' as const,
            onPress: () => {
              flushAll();
              const [copy] = duplicateBlocks(null, [id]);
              // Nothing was copied when the write was refused: the screen stays on the page.
              if (copy && useLibraryStore.getState().blocks[copy]) navigation.dispatch(StackActions.replace('Page', { id: copy }));
            },
          },
        ]),
    markdown,
    ...(sharing.item ? [sharing.item] : []),
    ...(viewing
      ? []
      : [
          {
            label: t('Version history'),
            icon: 'clock' as const,
            onPress: () => {
              flushAll();
              navigation.navigate('Versions', { page: id });
            },
          },
        ]),
    ...(ask && !viewing && (ownKept || !kept)
      ? [
          ownKept
            ? { label: t('Show to Claude'), icon: 'eye' as const, onPress: () => setPagePrivate(id, false) }
            : {
                label: t('Keep away from Claude'),
                icon: 'eyeOff' as const,
                onPress: () => {
                  setPagePrivate(id, true);
                  showSnack(t('This page and its sub-pages will no longer be sent to Claude'), undefined, { tone: 'success' });
                },
              },
        ]
      : []),
    ...(inside ? [] : lockItems),
    ...(away ? [away] : []),
  ];
  const shownItems = shut ? shutItems : menuItems;

  return (
    <View style={styles.screen}>
      <Ground />
      <PageContext.Provider value={context}>
        <View style={{ paddingTop: insets.top }}>
          <View style={styles.bar}>
            <IconButton icon="back" label={t('Back')} onPress={() => navigation.goBack()} />
            {/* Behind the shut lock, never its title: the protected section's pages show nothing of themselves. */}
            <AppText variant="title" numberOfLines={1} style={[styles.barTitle, { opacity: titleUnder ? 1 : 0 }]} accessibilityElementsHidden={!titleUnder}>
              {shut ? t('Protected page') : icon ? `${icon} ${title}` : title}
            </AppText>
            {binned ? null : shut || viewing ? (
              // Shut inside a share viewed, nothing is left to offer: no menu.
              shownItems.length > 0 ? (
                <IconButton icon="more" label={t('More actions')} shape={0} onPress={() => setMenu(true)} />
              ) : null
            ) : (
              <>
                <IconButton icon="undo" label={t('Undo')} shape={1} disabled={!canUndo(id)} onPress={() => step('undo')} />
                <IconButton icon="undo" label={t('Redo')} shape={2} disabled={!canRedo(id)} onPress={() => step('redo')} style={styles.mirrored} />
                {locker !== null ? <IconButton icon="lock" label={t('Lock')} shape={3} onPress={lockByHand} /> : null}
                {ask && !kept ? (
                  <IconButton
                    icon="sparkle"
                    label={t('Ask Claude')}
                    shape={3}
                    onPress={() => {
                      flushAll();
                      openPagesAsk(id);
                    }}
                  />
                ) : null}
                <IconButton icon="more" label={t('More actions')} shape={0} onPress={() => setMenu(true)} />
              </>
            )}
          </View>
        </View>
        {binned ? <BinBanner id={id} onDelete={() => setDeleting(id)} /> : null}
        {viewing && !binned && sharing.share ? (
          <AppText variant="meta" color={theme.color.inkMuted} style={styles.viewing}>
            {t('{owner} shares this page with you: you can view it.', { owner: sharing.share.owner.name })}
          </AppText>
        ) : null}
        <View
          ref={frame}
          onLayout={() => frame.current?.measureInWindow((_x, y, _width, height) => setFrameBottom(y + height))}
          style={[styles.fill, { paddingBottom: keyboardPad }]}
        >
          <EdgeScrollView ref={scroll} keyboardShouldPersistTaps="handled" onScroll={onScroll} scrollEventThrottle={32} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
            <View style={styles.pageBar}>
              <Breadcrumb id={id} shut={shut} onOpen={openPage} onFold={() => setFolding(true)} onSection={() => navigation.navigate('Pages', { view: 'protected' })} />
              <Edited id={id} />
              {/* Who else has this page (shared itself, or within a shared page): their faces by its date, opening « Partager » when it is the one shared. */}
              {sharing.item ? <SharedFacesButton share={sharing.share} onPress={sharing.open} ring={theme.color.wall} /> : <SharedFaces share={sharing.share} ring={theme.color.wall} />}
            </View>
            {shut ? null : icon ? (
              <Tappable accessibilityLabel={t('Change the icon')} disabled={readOnly || shut} ownDisabled onPress={() => openPageSheet({ kind: 'emoji', block: id, allowNone: true })} pebble={1} style={styles.icon}>
                <AppText style={styles.iconGlyph}>{icon}</AppText>
              </Tappable>
            ) : readOnly || shut ? null : (
              <Tappable onPress={() => openPageSheet({ kind: 'emoji', block: id, allowNone: true })} hitSlop={{ top: 4, bottom: 4 }} style={styles.addIcon} accessibilityRole="button">
                <Icon name="smiley" size={18} color={theme.color.inkMuted} />
                <AppText variant="label" color={theme.color.inkMuted}>
                  {t('Add an icon')}
                </AppText>
              </Tappable>
            )}
            <View
              onLayout={event => {
                titleBottom.current = event.nativeEvent.layout.y + event.nativeEvent.layout.height - 8;
              }}
            >
              {shut ? null : <TitleField id={id} readOnly={readOnly} onFocusChange={setTitleFocused} />}
            </View>
            {shut ? (
              <View style={styles.shut}>
                <LockPanel ghosts="page" what={locker === id ? t('This page is protected: it opens with the password.') : t('A page above this one is protected: it opens with the password.')} />
              </View>
            ) : (
              <>
                <View style={styles.blocks}>
                  <LayoutAnimationConfig skipEntering>
                    <BlockList parentId={id} depth={0} paced whole={!!target} />
                  </LayoutAnimationConfig>
                </View>
                {empty && !readOnly ? (
                  <Tappable noTint onPress={writeAtEnd} style={styles.hint} accessibilityLabel={t('Write at the end of the page')}>
                    <AppText variant="body" color={theme.color.inkFaint}>
                      {titleFocused ? t('Enter to write the page') : t('Tap here to write. The + in the bar adds a heading, a list, a table, a picture…')}
                    </AppText>
                  </Tappable>
                ) : null}
                {/* While it holds nothing: the templates it may start from, under the hint (or the empty paragraph being written). */}
                {blank && !readOnly ? <PageTemplates page={id} /> : null}
                {/* Under the last block, a press writes there; while the hint says so, a screen reader hears it once. */}
                <Tappable
                  noTint
                  disabled={readOnly}
                  ownDisabled
                  onPress={writeAtEnd}
                  style={styles.end}
                  accessibilityLabel={t('Write at the end of the page')}
                  accessibilityElementsHidden={empty && !readOnly}
                  importantForAccessibility={empty && !readOnly ? 'no-hide-descendants' : 'auto'}
                />
                {/* The events that mention the page, in Agenda. */}
                <EventsMentioning type="page" id={id} />
              </>
            )}
          </EdgeScrollView>
          {editing && !shut && !readOnly ? <BlockBar /> : null}
        </View>
        <PageSheets page={id} openPage={openPage} />
        <TableSheetHost />
        <MediaHost />
      </PageContext.Provider>
      <Menu visible={menu} items={shownItems} onDismiss={() => setMenu(false)} />
      {sharing.sheet}
      <LockPasswordSheet visible={choosing} reason={t('Choose the password that will protect this page.')} onDismiss={() => setChoosing(false)} onSaved={() => setPageLocked(id, true)} />
      <Menu visible={folding} items={foldedItems} onDismiss={() => setFolding(false)} />
      <PageAskSheet pageId={id} onCite={openAt} />
      <DeletePageDialog id={deleting} onClose={() => setDeleting(null)} onDeleted={() => navigation.goBack()} />
    </View>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    fill: { flex: 1 },
    bar: { height: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
    barTitle: { flex: 1, marginLeft: 4 },
    mirrored: { transform: [{ scaleX: -1 }] },
    // The web's banner: a panel on the well, its words then its actions, wrapping under them when the line is short.
    binBanner: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4, marginHorizontal: 16, marginBottom: 8, paddingVertical: 10, paddingLeft: 16, paddingRight: 8, backgroundColor: theme.color.paperHigh },
    binText: { flexGrow: 1, flexBasis: 200, color: theme.color.ink },
    binActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    // A page shared with this person to view: said once, under its bar.
    viewing: { marginHorizontal: 16, marginBottom: 8 },
    content: { paddingHorizontal: 16, paddingTop: 4 },
    // The breadcrumb, then when the page last changed at the line's end (under it when the line is short).
    pageBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, marginBottom: 4, minHeight: 36 },
    crumbs: { flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: -8, minHeight: 36, flexShrink: 1, overflow: 'hidden' },
    edited: { marginLeft: 'auto' },
    crumb: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, paddingHorizontal: 8, flexShrink: 1, ...corners(SHAPES.chip) },
    crumbText: { flexShrink: 1 },
    fold: { paddingHorizontal: 6 },
    icon: { width: 64, height: 60, marginLeft: -6, alignItems: 'center', justifyContent: 'center' },
    iconGlyph: { fontSize: 44, lineHeight: 54 },
    addIcon: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 40, marginLeft: -8, paddingHorizontal: 8, ...corners(SHAPES.chip) },
    title: { fontSize: 30, lineHeight: 37, letterSpacing: -0.5, color: theme.color.ink, padding: 0, marginTop: 4, marginBottom: 12, includeFontPadding: false },
    blocks: { gap: 0 },
    end: { minHeight: 160 },
    hint: { paddingTop: 4, paddingBottom: 4 },
    // The lock in the page's column: its panel 4 in from the blocks' edges (its own 12 less the column's).
    shut: { marginHorizontal: -8, paddingTop: 4 },
  });
