/**
 * A note, a collection, a link or a page shown in a page, on the phone. As a bookmark: one card,
 * the target's mark on its left (a link's picture in its 4:5 frame, a note's first photo, a
 * collection's emblem on its stone, a page's emoji), its name and a glimpse of what it holds. As
 * an embed: all of it, to read in place: a note as its own sheet (its title, then its text as
 * written, its drawing or the items still to do), a collection's links to do as their rows or as a
 * table (those done too, when asked), a link as the web's embed shows it (its picture, facts, stamp and actions).
 * A press opens the target; a gone one says so quietly.
 */
import React, { memo, useCallback, useMemo, useState } from 'react';
import { Image, Linking, StyleSheet, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';

import { noteBackdrop, patternBackdrop } from '@unlease/design/backgrounds';
import { collectionEmblem } from '@unlease/notes/models/collections';
import type { GlyphName } from '@unlease/design/glyphs';
import { APPS } from '@unlease/core/apps';
import { t } from '@unlease/core/i18n';
import { RICH_KINDS, UNTITLED_PAGE, type Block, type BlockTarget, type CollectionView } from '@unlease/pages/models/blocks';
import { asLineColor, isRuledPattern } from '@unlease/design/colors';
import { shownHint, shownTitle } from '@unlease/notes/models/entities';
import { noteDrawingRatio } from '@unlease/notes/services/drawing';
import { formatDay, formatPrice, plural } from '@unlease/core/services/format';
import { linkRowText } from '@unlease/notes/services/linkRow';
import { linesText, noteCardLines, noteLines } from '@unlease/notes/services/noteBody';
import { markupToPlain } from '@unlease/core/services/richText';
import { prettyUrl } from '@unlease/core/services/url';
import { MAX_DRAWING_RATIO } from '@unlease/notes/services/wall';
import { dateWords } from '@unlease/core/services/dates';
import { mainPicture } from '@unlease/notes/services/linkPictures';
import { useBlobSource, type ImageSource } from '@shared/app/hooks/useImageSource';
import { eventWhen } from '@carnet/ui/features/events/findEvents';
import { inProtectedSection, mentionLabel, targetTitle } from '@app/hooks/usePages';
import { setLinkDone } from '@app/store/actions';
import { setCollectionView } from '@app/store/pages';
import { useLibraryStore, type LibraryState } from '@app/store/libraryStore';
import { showSnack } from '@shared/app/store/uiStore';

import { AppText, Button, CheckMark, EmblemStone, EmptyLine, Grain, Icon, IconButton, Organic, Segmented, Tappable } from '@shared/ui/components';
import type { SegmentedOption } from '@shared/ui/components/Segmented';
import { listPressDelay } from '@shared/ui/theme/motion';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import { Stamp, stampWord } from '@carnet/ui/components/Stamp';
import { DrawingPreview } from '@carnet/ui/features/drawing/DrawingPreview';
import { KIND_ICONS } from '@carnet/ui/features/links/kindIcon';
import { LinkRow } from '../links/LinkRow';
import { NoteRuns } from '@carnet/ui/features/note/noteText';
import { CollectionTable } from './CollectionTable';
import { useBlockHold } from './blockHold';
import { usePageContext } from './PageContext';

/** A link's picture frame on a bookmark: 4:5, as everywhere a link's own picture shows. */
const FRAME = { width: 56, height: 70 } as const;
/** Ruled lines under an embedded note's text: one under each 23 high line. */
const BODY_RULE = { pitch: 23, offset: 22 } as const;
/** An embedded note shows this many of its items still to do. */
const NOTE_ITEMS = 12;

interface Glimpse {
  readonly text: string;
  readonly meta: string;
  /** A kept picture: a blob id. */
  readonly picture: string | null;
  /** A link's picture by address, before or without a kept one. */
  readonly pictureUrl: string | null;
}

/** The first words of what a note, a collection, a link or a page holds. */
function glimpse(s: LibraryState, target: BlockTarget): Glimpse {
  const none: Glimpse = { text: '', meta: '', picture: null, pictureUrl: null };
  // A protected section (Carnet's, Pages'): its name only, never a word of it.
  if (inProtectedSection(s, target)) return { ...none, meta: target.type === 'link' ? t('Link') : target.type === 'page' ? t('Page') : t('Note') };
  switch (target.type) {
    case 'note': {
      const note = s.notes[target.id];
      if (!note) return none;
      if (note.kind === 'links') {
        const ids = (s.linksByNote[target.id] ?? []).filter(id => s.links[id] && !s.links[id]!.done);
        const titles = ids.slice(0, 3).map(id => s.links[id]!.title || prettyUrl(s.links[id]!.url));
        return { text: shownHint(note) || titles.join(' · '), meta: t('Collection · {links}', { links: plural(ids.length, 'link') }), picture: null, pictureUrl: null };
      }
      const items = (s.checksByNote[target.id] ?? []).flatMap(id => (s.checks[id] && !s.checks[id]!.checked ? [s.checks[id]!.text] : []));
      // A formatted body's words alone, read once per version of the note.
      const shown = noteCardLines(note);
      const text = note.kind === 'checklist' ? items.slice(0, 4).join(' · ') : (shown ? linesText(shown) : note.body).slice(0, 280);
      return { text, meta: note.kind === 'checklist' ? t('List') : note.kind === 'drawing' ? t('Drawing') : t('Note'), picture: s.attachmentsByNote[target.id]?.[0] ?? null, pictureUrl: null };
    }
    case 'link': {
      const link = s.links[target.id];
      if (!link) return none;
      const { source } = linkRowText(link);
      return { text: link.summary || prettyUrl(link.url), meta: [source, link.price !== null ? formatPrice(link.price, link.currency) : null].filter(Boolean).join(' · ') || t('Link'), picture: mainPicture(link), pictureUrl: link.imageUrl };
    }
    case 'page': {
      let text = '';
      for (const id of s.blocksByParent[target.id] ?? []) {
        const block = s.blocks[id];
        if (block && RICH_KINDS.has(block.kind)) text += `${markupToPlain(block.text, mentionLabel, dateWords)} `;
        if (text.length > 280) break;
      }
      return { text: text.trim(), meta: t('Page'), picture: null, pictureUrl: null };
    }
    case 'event':
      // Only ever mentioned from here; a block another client made shows its next occurrence.
      return s.agenda.events[target.id] ? { text: eventWhen(s.agenda.events, target.id), meta: t('Event'), picture: null, pictureUrl: null } : none;
    default:
      // A type a newer client added (another app's): nothing to show of it here.
      return none;
  }
}

/** A gone target, in a well: what it was, and that it is no more. */
function GoneCard({ target }: { target: BlockTarget }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  // Nothing to press: its words are one stop, carrying the block's actions (the way to remove it).
  const hold = useBlockHold();
  return (
    <Organic outline="frame" style={styles.gone} accessible {...hold}>
      <Icon name="info" size={20} color={theme.color.inkMuted} />
      <AppText variant="meta">
        {target.type === 'page' ? t('This page no longer exists.') : target.type === 'link' ? t('This link no longer exists.') : target.type === 'event' ? t('This event no longer exists.') : target.type === 'contact' ? t('This contact no longer exists.') : t('This note no longer exists.')}
      </AppText>
    </Organic>
  );
}

/** A note or a link of Carnet's protected section, or a page of Pages', embedded before it went there: it says so, and shows nothing of it. */
function ProtectedCard({ target }: { target: BlockTarget }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const hold = useBlockHold();
  return (
    <Organic outline="frame" style={styles.gone} accessible {...hold}>
      <Icon name="lock" size={20} color={theme.color.inkMuted} />
      <AppText variant="meta">{target.type === 'page' ? t('This page is protected: it opens with the password.') : t('This note is protected: it opens in {app} with the password.', { app: APPS.notes.name })}</AppText>
    </Organic>
  );
}

/** A picture in a link's frame: on cream by day it multiplies, at night it shows a little less bright. */
function FramedPicture({ source, glyph }: { source: ImageSource | null; glyph: GlyphName }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  return (
    <Organic outline="frame" style={[styles.frame, source ? styles.framePaper : null]}>
      {source ? (
        <Image source={source} style={[StyleSheet.absoluteFill, theme.mode === 'dark' ? styles.photoNight : styles.photoDay]} resizeMode="cover" />
      ) : (
        <Icon name={glyph} size={26} color={theme.color.inkMuted} />
      )}
    </Organic>
  );
}

/** The bookmark's mark, by what it points at. */
function BookmarkMark({ target, seen }: { target: BlockTarget; seen: Glimpse }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const blob = useBlobSource(seen.picture);
  // Flat values only: `useShallow` compares one level deep, so a nested object made afresh on every read would render again forever.
  const look = useLibraryStore(
    useShallow(s => {
      if (target.type === 'page') return { emoji: s.blocks[target.id]?.icon ?? null, line: false, emblem: null, color: null, glyph: 'page' as GlyphName };
      if (target.type === 'link') return { emoji: null, line: false, emblem: null, color: null, glyph: s.links[target.id] ? KIND_ICONS[s.links[target.id]!.kind] : ('link' as GlyphName) };
      if (target.type === 'contact') return { emoji: null, line: false, emblem: null, color: null, glyph: 'person' as GlyphName };
      if (target.type === 'event') return { emoji: null, line: false, emblem: null, color: null, glyph: 'calendar' as GlyphName };
      const note = s.notes[target.id];
      if (note?.kind === 'links') return { emoji: null, line: true, emblem: note.emblem, color: note.color, glyph: 'collections' as GlyphName };
      return { emoji: null, line: false, emblem: null, color: null, glyph: (note?.kind === 'checklist' ? 'checklist' : note?.kind === 'drawing' ? 'draw' : 'note') as GlyphName };
    }),
  );
  if (look.line) return <EmblemStone id={target.id} emblem={collectionEmblem(target.id, look.emblem)} color={asLineColor(look.color)} size={28} width={50} height={46} tilt={-6} />;
  if (look.emoji) return <AppText style={styles.bookmarkEmoji}>{look.emoji}</AppText>;
  const source = blob ?? (seen.pictureUrl ? { uri: seen.pictureUrl } : null);
  if (target.type === 'link' || source) return <FramedPicture source={source} glyph={look.glyph} />;
  return <Icon name={look.glyph} size={28} color={theme.color.inkMuted} />;
}

function Bookmark({ target }: { target: BlockTarget }) {
  const styles = useThemedStyles(makeStyles);
  const { openTarget } = usePageContext();
  const hold = useBlockHold();
  const title = useLibraryStore(s => targetTitle(s, target));
  const seen = useLibraryStore(useShallow(s => glimpse(s, target)));
  if (title === null) return <GoneCard target={target} />;
  return (
    <Organic outline="frame" style={styles.sheet}>
      <Grain />
      <Tappable unstable_pressDelay={listPressDelay} {...hold} onPress={() => openTarget(target)} accessibilityRole="link" accessibilityLabel={[title, seen.meta].filter(Boolean).join(', ')} style={styles.bookmark}>
        <View style={styles.bookmarkMark}>
          <BookmarkMark target={target} seen={seen} />
        </View>
        <View style={styles.bookmarkText}>
          <AppText variant="bodyStrong" numberOfLines={2}>
            {title}
          </AppText>
          {seen.text ? (
            <AppText variant="meta" numberOfLines={2}>
              {seen.text}
            </AppText>
          ) : null}
          <AppText variant="metaStrong" numberOfLines={1}>
            {seen.meta}
          </AppText>
        </View>
      </Tappable>
    </Organic>
  );
}

/** A note as its own sheet: its paper and colour, its title, its text (formatted as written), its drawing or the items still to do. */
function NoteEmbed({ id }: { id: string }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const { openTarget } = usePageContext();
  const hold = useBlockHold();
  const note = useLibraryStore(s => s.notes[id]);
  const items = useLibraryStore(useShallow(s => (s.checksByNote[id] ?? []).flatMap(cid => (s.checks[cid] && !s.checks[cid]!.checked ? [s.checks[cid]!.text] : []))));
  const ticked = useLibraryStore(s => (s.checksByNote[id] ?? []).filter(cid => s.checks[cid]?.checked).length);
  const photo = useBlobSource(useLibraryStore(s => s.attachmentsByNote[id]?.[0] ?? null));
  const formatted = useMemo(() => (note?.kind === 'text' && note.rich ? noteLines(note.body, true) : null), [note]);
  /** The drawing's width, once laid out: it is drawn at the embed's own width. */
  const [drawingWidth, setDrawingWidth] = useState(0);
  if (!note) return null;
  const open = () => openTarget({ type: 'note', id });
  // Ruled paper lies under the text it rules, as in the note's own editor; a list keeps its colour alone; a drawing's paper lies still over its whole sheet.
  const ruled = isRuledPattern(note.pattern) && note.kind !== 'drawing';
  const drawing = noteDrawingRatio(note);
  // A drawing taller than a card allows shows its top, as on its card.
  const drawingRatio = drawing !== null ? Math.min(drawing, MAX_DRAWING_RATIO) : null;
  return (
    <Organic outline="card" style={[styles.sheet, noteBackdrop(theme.mode, note.color, ruled ? null : note.pattern)]}>
      <Grain />
      <Tappable unstable_pressDelay={listPressDelay} {...hold} onPress={open} accessibilityLabel={note.title ? t('Open note {title}', { title: shownTitle(note) }) : t('Open note')} style={styles.note}>
        {photo ? (
          <Organic outline="frame" style={styles.notePhoto}>
            <Image source={photo} style={StyleSheet.absoluteFill} resizeMode="cover" />
          </Organic>
        ) : null}
        <View style={styles.noteHead}>
          <AppText variant="title" numberOfLines={3} style={styles.flex} color={note.title ? undefined : theme.color.inkMuted}>
            {shownTitle(note) || (note.kind === 'checklist' ? t('List') : note.kind === 'drawing' ? t('Drawing') : t('Note'))}
          </AppText>
          <IconButton icon="external" label={t('Open note')} size={20} shape={2} onPress={open} />
        </View>
        {note.kind === 'checklist' ? (
          <View style={styles.items}>
            {items.slice(0, NOTE_ITEMS).map((text, index) => (
              <View key={`${index}:${text}`} style={styles.item}>
                <View style={styles.itemBox}>
                  <CheckMark checked={false} />
                </View>
                <AppText variant="body" style={styles.flex}>
                  {text}
                </AppText>
              </View>
            ))}
            {items.length > NOTE_ITEMS || ticked > 0 ? (
              <AppText variant="meta">{[items.length > NOTE_ITEMS ? plural(items.length - NOTE_ITEMS, 'other item', 'other items') : null, ticked > 0 ? plural(ticked, 'ticked item', 'ticked items') : null].filter(Boolean).join(' · ')}</AppText>
            ) : null}
          </View>
        ) : note.kind === 'drawing' ? (
          drawingRatio !== null ? (
            <View style={[styles.drawing, { aspectRatio: 1 / drawingRatio }]} onLayout={event => setDrawingWidth(Math.round(event.nativeEvent.layout.width))}>
              {drawingWidth > 0 ? <DrawingPreview data={note.drawing} width={drawingWidth} height={Math.round(drawingWidth * drawingRatio)} /> : null}
            </View>
          ) : null
        ) : formatted && note.body ? (
          <View style={ruled ? patternBackdrop(theme.mode, note.pattern, BODY_RULE) : null}>
            <AppText variant="body">
              <NoteRuns lines={formatted} place="embed" />
            </AppText>
          </View>
        ) : note.body ? (
          <View style={ruled ? patternBackdrop(theme.mode, note.pattern, BODY_RULE) : null}>
            <AppText variant="body">{note.body}</AppText>
          </View>
        ) : null}
      </Tappable>
    </Organic>
  );
}

const viewOptions = (): readonly SegmentedOption<CollectionView>[] => [
  { value: 'list', label: t('List'), icon: 'list' },
  { value: 'table', label: t('Table'), icon: 'table' },
];

/**
 * A collection's links to do, as their rows or as a table of their properties (the embed's `view`,
 * chosen on a segmented track as on the web), then those done under « Déjà faits » when the embed
 * shows them.
 */
function CollectionEmbed({ block, id }: { block: Block; id: string }) {
  const styles = useThemedStyles(makeStyles);
  const { page, readOnly, openTarget } = usePageContext();
  const hold = useBlockHold();
  const line = useLibraryStore(s => s.notes[id]);
  const { showDone } = block;
  const order = useCallback(
    (s: LibraryState): string => {
      const ids = s.linksByNote[id] ?? [];
      const open = ids.filter(lid => s.links[lid] && !s.links[lid]!.done);
      const done = showDone ? ids.filter(lid => s.links[lid]?.done).sort((a, b) => (s.links[b]!.doneAt ?? 0) - (s.links[a]!.doneAt ?? 0)) : [];
      return `${open.join(',')}|${done.join(',')}`;
    },
    [id, showDone],
  );
  const joined = useLibraryStore(order);
  const { openIds, doneIds } = useMemo(() => {
    const [open = '', done = ''] = joined.split('|');
    return { openIds: open ? open.split(',') : [], doneIds: done ? done.split(',') : [] };
  }, [joined]);
  const openLink = useCallback((lid: string) => openTarget({ type: 'link', id: lid }), [openTarget]);
  if (!line) return null;
  const table = block.view === 'table';
  return (
    <Organic outline="card" style={[styles.sheet]}>
      <Grain />
      <View style={styles.collection}>
        <Tappable unstable_pressDelay={listPressDelay} {...hold} onPress={() => openTarget({ type: 'note', id })} accessibilityLabel={t('Open collection {title}', { title: shownTitle(line) })} style={styles.collectionHead}>
          <EmblemStone id={id} emblem={collectionEmblem(id, line.emblem)} color={asLineColor(line.color)} size={26} width={44} height={40} />
          <View style={styles.flex}>
            <AppText variant="title" numberOfLines={2}>
              {shownTitle(line)}
            </AppText>
            <AppText variant="meta">{plural(openIds.length, 'link')}</AppText>
          </View>
        </Tappable>
        {readOnly ? null : (
          <View style={styles.collectionViews}>
            <Segmented options={viewOptions()} value={block.view} label={t('Show the collection as')} onChange={view => setCollectionView(page, block.id, view)} />
          </View>
        )}
        {table ? (
          <CollectionTable block={block} ids={openIds} done={doneIds} onOpen={openLink} />
        ) : (
          <>
            {openIds.length === 0 && doneIds.length === 0 ? (
              <EmptyLine text={t('No links to do in this collection.')} style={styles.collectionEmpty} />
            ) : null}
            {openIds.map(lid => (
              <LinkRow key={lid} id={lid} onOpen={openLink} />
            ))}
            {doneIds.length > 0 ? (
              <AppText variant="section" style={styles.doneHeading} accessibilityRole="header">
                {t('Done · {count}', { count: doneIds.length })}
              </AppText>
            ) : null}
            {doneIds.map(lid => (
              <LinkRow key={lid} id={lid} onOpen={openLink} />
            ))}
          </>
        )}
      </View>
    </Organic>
  );
}

/** Its picture as wide as the web's under 720px: the 4:5 frame over the words. */
const LINK_FRAME_MAX = 240;

/**
 * A link whole, as the web's embed under 720px: its picture in its 4:5 frame (stamped once done),
 * then where it comes from and its price, its title, its summary and facts, and its actions
 * (« Ouvrir la page », the stamp, « Détails », which opens it in Carnet).
 */
function LinkEmbed({ id }: { id: string }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const { openTarget } = usePageContext();
  const hold = useBlockHold();
  const link = useLibraryStore(s => s.links[id]);
  const blob = useBlobSource(mainPicture(link));
  if (!link) return null;
  const { source, title, facts } = linkRowText(link);
  const picture = blob ?? (link.imageUrl ? { uri: link.imageUrl } : null);
  const origin = [source, link.price !== null ? formatPrice(link.price, link.currency) : null].filter(Boolean).join(' · ');
  const stamp = () => {
    const undo = setLinkDone(id, !link.done);
    showSnack(link.done ? t('Back to do') : t('Stamped “{stamp}”', { stamp: stampWord(link.kind) }), { label: t('Undo'), run: undo }, { tone: 'success' });
  };
  return (
    <Organic outline="card" style={[styles.sheet]}>
      <Grain />
      <View style={styles.linkEmbed}>
        <Organic outline="frame" style={[styles.linkFrame, picture ? styles.framePaper : null]}>
          {picture ? (
            <Image source={picture} style={[StyleSheet.absoluteFill, theme.mode === 'dark' ? styles.photoNight : styles.photoDay]} resizeMode="cover" />
          ) : (
            <Icon name={KIND_ICONS[link.kind]} size={32} color={theme.color.inkMuted} />
          )}
          {link.done && link.doneAt !== null ? (
            <View style={styles.linkStamp} pointerEvents="none">
              <Stamp kind={link.kind} date={formatDay(link.doneAt, Date.now())} />
            </View>
          ) : null}
        </Organic>
        <View style={styles.linkText}>
          {origin ? <AppText variant="metaStrong">{origin}</AppText> : null}
          {/* Its buttons say what they do; its title carries the block's actions. */}
          <AppText variant="title" accessible {...hold}>
            {title}
          </AppText>
          {link.summary ? <AppText variant="body">{link.summary}</AppText> : null}
          {facts.length > 0 ? <AppText variant="meta">{facts.join(' · ')}</AppText> : null}
          <View style={styles.linkActions}>
            <Button kind="filled" small icon="external" label={t('Open the page')} onPress={() => Linking.openURL(link.url).catch(() => showSnack(t('Couldn’t open this link'), undefined, { tone: 'error' }))} />
            <Button kind="tonal" small icon="stamp" label={link.done ? t('Put back to do') : stampWord(link.kind)} onPress={stamp} />
            <Button kind="text" small label={t('Details')} onPress={() => openTarget({ type: 'link', id })} />
          </View>
        </View>
      </View>
    </Organic>
  );
}

/** A page is better opened: its first lines, to go to it (a protected one is a `ProtectedCard`, `inProtectedSection`). */
function PageEmbed({ id }: { id: string }) {
  const styles = useThemedStyles(makeStyles);
  const { openTarget } = usePageContext();
  const hold = useBlockHold();
  const page = useLibraryStore(s => s.blocks[id]);
  const seen = useLibraryStore(useShallow(s => glimpse(s, { type: 'page', id })));
  if (!page) return null;
  const title = page.text.trim() || t(UNTITLED_PAGE);
  return (
    <Organic outline="card" style={[styles.sheet]}>
      <Grain />
      <Tappable unstable_pressDelay={listPressDelay} {...hold} onPress={() => openTarget({ type: 'page', id })} accessibilityRole="link" accessibilityLabel={t('Open page {title}', { title })} style={styles.pageEmbed}>
        <AppText variant="title">{page.icon ? `${page.icon} ${title}` : title}</AppText>
        <AppText variant="body" numberOfLines={6}>
          {seen.text || t('Empty page')}
        </AppText>
      </Tappable>
    </Organic>
  );
}

function Embed({ block, target }: { block: Block; target: BlockTarget }) {
  const kind = useLibraryStore(s =>
    targetTitle(s, target) === null ? 'gone' : inProtectedSection(s, target) ? 'protected' : target.type === 'note' && s.notes[target.id]?.kind === 'links' ? 'collection' : target.type,
  );
  switch (kind) {
    case 'gone':
      return <GoneCard target={target} />;
    case 'protected':
      return <ProtectedCard target={target} />;
    case 'collection':
      return <CollectionEmbed block={block} id={target.id} />;
    case 'note':
      return <NoteEmbed id={target.id} />;
    case 'link':
      return <LinkEmbed id={target.id} />;
    case 'contact':
    case 'event':
      // A person or an event is never embedded: one another client made shows as a bookmark.
      return <Bookmark target={target} />;
    default:
      return <PageEmbed id={target.id} />;
  }
}

function TargetBlockComponent({ block }: { block: Block }) {
  if (!block.target) return <GoneCard target={{ type: 'note', id: '' }} />;
  return block.kind === 'bookmark' ? <Bookmark target={block.target} /> : <Embed block={block} target={block.target} />;
}

export const TargetBlock = memo(TargetBlockComponent);

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    flex: { flex: 1 },
    // A sheet of paper on the page: hairline edge, the card's lift, its grain clipped to its corners.
    sheet: { backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.hairline, boxShadow: theme.lift.card, overflow: 'hidden' },
    gone: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: theme.color.paperHigh },
    bookmark: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 96, paddingLeft: 12, paddingRight: 16, paddingVertical: 12 },
    bookmarkMark: { width: 56, alignItems: 'center', justifyContent: 'center' },
    bookmarkEmoji: { fontSize: 34, lineHeight: 42 },
    bookmarkText: { flex: 1, gap: 3 },
    frame: { width: FRAME.width, height: FRAME.height, overflow: 'hidden', backgroundColor: theme.color.paperHigh, borderWidth: 1, borderColor: theme.color.outline, alignItems: 'center', justifyContent: 'center' },
    framePaper: { backgroundColor: theme.color.paper, isolation: 'isolate' },
    photoDay: { mixBlendMode: 'multiply' },
    photoNight: { opacity: 0.86 },
    note: { paddingLeft: 16, paddingRight: 6, paddingTop: 8, paddingBottom: 16, gap: 6 },
    notePhoto: { height: 180, overflow: 'hidden', marginTop: 6, marginRight: 10, backgroundColor: theme.color.paperHigh },
    // Its strokes on the note's own sheet, as wide as its text.
    drawing: { marginTop: 2, marginRight: 10 },
    noteHead: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 48 },
    items: { gap: 6, paddingRight: 10 },
    item: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    /** The open box in the glyph's 20, centred on the item's first line. */
    itemBox: { width: 20, height: 23, alignItems: 'center', justifyContent: 'center' },
    collection: { paddingTop: 6, paddingBottom: 8 },
    // Its stone 16 in, on the links' pictures under it (Carnet's rows: inset 6, padded 10).
    collectionHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 6, paddingHorizontal: 10, paddingVertical: 8, minHeight: 56 },
    collectionEmpty: { paddingHorizontal: 16, paddingVertical: 12 },
    // The choice of look on its own line, as the web's in a phone-sized window.
    collectionViews: { paddingHorizontal: 16, paddingBottom: 8 },
    doneHeading: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
    // 16 in, as the note's, the page's and the collection's embeds.
    linkEmbed: { padding: 16, gap: 16 },
    linkFrame: { width: '100%', maxWidth: LINK_FRAME_MAX, aspectRatio: 4 / 5, overflow: 'hidden', backgroundColor: theme.color.paperHigh, borderWidth: 1, borderColor: theme.color.outline, alignItems: 'center', justifyContent: 'center' },
    linkStamp: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
    linkText: { gap: 6 },
    linkActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
    pageEmbed: { padding: 16, gap: 6 },
  });
