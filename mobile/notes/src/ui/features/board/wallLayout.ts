/**
 * Core's masonry wall fed with React Native's measurements. Card text follows the system font
 * scale (taller cards, never clipped ones).
 */
import { useMemo } from 'react';
import { PixelRatio, useWindowDimensions } from 'react-native';

import { GEOMETRY } from '@unlease/design/palette';
import { shownTitle, type Note } from '@unlease/notes/models/entities';
import { mentionsVersion, peopleNames } from '@unlease/notes/services/noteMentions';
import { cardBody, MAX_CHECK_ROWS, layoutCard, packWall, type CardLayout, type CardShape, type WallMetrics } from '@unlease/notes/services/wall';
import { noteDrawingRatio } from '@unlease/notes/services/drawing';
import { linesText, noteCardLines, noteCardParagraphs } from '@unlease/notes/services/noteBody';
import type { LibraryState } from '@app/store/libraryStore';
import { sharedRoot } from '@shared/app/store/sharesStore';

export const PAGE_PADDING = 12;
export const SECTION_HEIGHT = 40;

export function useWallMetrics(columns: number): WallMetrics {
  const { width } = useWindowDimensions();
  const fontScale = PixelRatio.getFontScale();
  return useMemo(() => {
    const columnWidth = (width - PAGE_PADDING * 2 - GEOMETRY.gap * (columns - 1)) / columns;
    return {
      columnWidth,
      gap: GEOMETRY.gap,
      padding: GEOMETRY.cardPadding,
      // The sheet's hairline is a border here: it takes room inside the card.
      border: 1,
      fontSize: 15 * fontScale,
      lineHeight: 21 * fontScale,
      checkRow: 24 * fontScale,
      metaLine: 18 * fontScale,
      // A 24 tag with 4 above and 12 below: the card's bottom edge never touches it.
      footer: 40 * fontScale,
      maxHeight: columns === 1 ? 328 : 384,
    };
  }, [width, columns, fontScale]);
}

export function shapeOf(state: LibraryState, id: string): CardShape | null {
  const note = state.notes[id];
  if (!note) return null;
  const checks = (state.checksByNote[id] ?? []).map(cid => state.checks[cid]).filter(c => !!c);
  const open = checks.filter(c => !c!.checked).length;
  // An open item with nothing written in it is left off the card: a bare box says nothing.
  const written = checks.filter(c => !c!.checked && c!.text.trim() !== '').length;
  const links = state.linksByNote[id] ?? [];
  const lines = noteCardLines(note);
  return {
    id,
    kind: note.kind,
    title: shownTitle(note).trim(),
    body: note.kind === 'text' ? (lines ? linesText(lines) : cardBody(note.body)) : '',
    paragraphs: noteCardParagraphs(note),
    drawing: noteDrawingRatio(note),
    openChecks: Math.min(MAX_CHECK_ROWS, written),
    hasMoreChecks: written > MAX_CHECK_ROWS,
    hasCheckedSummary: checks.length > open,
    hasPhoto: note.kind !== 'links' && (state.attachmentsByNote[id]?.length ?? 0) > 0,
    hasThumbs: note.kind === 'links' && links.some(lid => (state.links[lid]?.imageIds.length ?? 0) > 0 && !state.links[lid]?.done),
    // The people it names are faces at its foot, beside its labels: those this device can name; and who it is shared with (the web's too).
    hasFooter: note.labelIds.length > 0 || peopleNames(note.contactIds).length > 0 || sharedRoot('note', id) !== null,
  };
}

/** A card's shape and the room the wall gives it. */
export interface SizedCard {
  readonly shape: CardShape;
  readonly layout: CardLayout;
}

/** What a card was sized from: while none of it changed, it is not sized again. */
interface Sizing extends SizedCard {
  readonly metrics: WallMetrics;
  readonly names: number;
  readonly photos: number;
  /** Shared (its foot shows the others' faces): a share made or ended sizes it again. */
  readonly shared: boolean;
  readonly checkIds: readonly string[] | undefined;
  readonly checks: readonly unknown[];
  readonly linkIds: readonly string[] | undefined;
  readonly links: readonly unknown[];
}

/** Each note's last sizing, kept as long as its record is the one it was sized from (a note written to is another object). */
const sizings = new WeakMap<Note, Sizing>();

const same = (ids: readonly string[] | undefined, records: Readonly<Record<string, unknown>>, kept: readonly unknown[]): boolean => {
  if (!ids) return kept.length === 0;
  if (ids.length !== kept.length) return false;
  for (let i = 0; i < ids.length; i += 1) if (records[ids[i]!] !== kept[i]) return false;
  return true;
};

/**
 * A card's shape and layout. Sizing one wraps its words, and the wall asks for every note's at each
 * change of the library (so does every card on screen): a note, its items, its links and its photos
 * being the records they were, the names its people go by and whether it is shared, the last answer stands.
 */
export function cardOf(state: LibraryState, id: string, metrics: WallMetrics): SizedCard | null {
  const note = state.notes[id];
  if (!note) return null;
  const names = mentionsVersion();
  const photos = state.attachmentsByNote[id]?.length ?? 0;
  const shared = sharedRoot('note', id) !== null;
  const checkIds = state.checksByNote[id];
  const linkIds = state.linksByNote[id];
  const kept = sizings.get(note);
  if (kept && kept.metrics === metrics && kept.names === names && kept.photos === photos && kept.shared === shared && kept.checkIds === checkIds && kept.linkIds === linkIds && same(checkIds, state.checks, kept.checks) && same(linkIds, state.links, kept.links)) {
    return kept;
  }
  const shape = shapeOf(state, id);
  if (!shape) return null;
  const sizing: Sizing = {
    shape,
    layout: layoutCard(shape, metrics),
    metrics,
    names,
    photos,
    shared,
    checkIds,
    checks: (checkIds ?? []).map(cid => state.checks[cid]),
    linkIds,
    links: (linkIds ?? []).map(lid => state.links[lid]),
  };
  sizings.set(note, sizing);
  return sizing;
}

export type WallItem =
  | { readonly kind: 'section'; readonly key: string; readonly title: string; readonly top: number }
  | {
      readonly kind: 'card';
      readonly key: string;
      readonly id: string;
      readonly left: number;
      readonly top: number;
      readonly width: number;
      readonly height: number;
    };

export interface WallLayout {
  readonly items: readonly WallItem[];
  readonly height: number;
}

export function layoutWall(
  sections: readonly { key: string; title: string | null; ids: readonly string[] }[],
  state: LibraryState,
  metrics: WallMetrics,
  columns: number,
): WallLayout {
  const items: WallItem[] = [];
  // Untitled first cards would touch the header: give them the page's own margin.
  let top = sections[0]?.title ? 0 : PAGE_PADDING;
  for (const section of sections) {
    if (section.title) {
      items.push({ kind: 'section', key: `s-${section.key}`, title: section.title, top });
      top += SECTION_HEIGHT;
    }
    const cards = section.ids
      .map(id => {
        const card = cardOf(state, id, metrics);
        return card ? { id, height: card.layout.height } : null;
      })
      .filter((card): card is { id: string; height: number } => card !== null);
    const packed = packWall(cards, columns, metrics.gap);
    for (const placement of packed.placements) {
      items.push({
        kind: 'card',
        key: placement.id,
        id: placement.id,
        left: PAGE_PADDING + placement.column * (metrics.columnWidth + metrics.gap),
        top: top + placement.top,
        width: metrics.columnWidth,
        height: placement.height,
      });
    }
    top += packed.height + (section.title ? 8 : 0);
  }
  return { items, height: top };
}
