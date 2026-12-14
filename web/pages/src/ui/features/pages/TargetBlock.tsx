/**
 * A note, a collection, a link or a page shown in a page. As a bookmark: one card, the target's
 * mark on its left (a link's picture in its 4:5 frame, a note's first photo, a collection's emblem on
 * its stone, a page's emoji), as on the phone, its name and a glimpse of what it holds; it opens in a
 * new tab (a page in place). Embedded: all of
 * it, to work with in place: a note's title and text (formatted from the bar over selected words,
 * as in its editor), its list (ticked here) or its drawing, a collection's links to do (as a list or
 * a table; those done too, if asked), a link's picture, facts and stamp, a page's first lines.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { collectionEmblem } from '@unlease/notes/models/collections';
import { APPS } from '@unlease/core/apps';
import { t } from '@unlease/core/i18n';
import { RICH_KINDS, UNTITLED_PAGE, type Block, type BlockTarget, type CollectionView } from '@unlease/pages/models/blocks';
import { asLineColor, isLineColor, isNoteGradient } from '@unlease/design/colors';
import { shownHint, shownTitle } from '@unlease/notes/models/entities';
import { noteDrawingRatio } from '@unlease/notes/services/drawing';
import { formatDay, formatPrice, plural } from '@unlease/core/services/format';
import { linkRowText } from '@unlease/notes/services/linkRow';
import { bodyText } from '@unlease/notes/services/noteBody';
import { markupToPlain } from '@unlease/core/services/richText';
import { prettyUrl } from '@unlease/core/services/url';
import { TEXT_LIMITS } from '@unlease/notes/sync/types';
import { dateWords } from '@unlease/core/services/dates';

import { lineLinkIds } from '@notes/app/hooks/useLines';
import { useLibraryStore, type LibraryState } from '@notes/app/store/library';
import { useMinute } from '@shared/app/hooks/useMinute';
import { inProtectedSection, mentionLabel, targetTitle } from '../../../app/hooks/usePages';
import { useBlobUrl } from '@shared/app/media/images';
import { saveTypedText } from '@notes/app/store/actions';
import { type PagesLibrary, pagesLibrary, usePagesLibrary } from '../../../app/store/blocks';
import { setCollectionView } from '../../../app/store/pages';
import { onBeforePause } from '@shared/app/sync/loop';
import { Button } from '@shared/ui/components/Button';
import { Emblem, EmblemStone } from '@shared/ui/components/Emblem';
import { EmptyLine } from '@shared/ui/components/EmptyLine';
import { Icon } from '@shared/ui/components/Icon';
import { IconButton } from '@shared/ui/components/IconButton';
import { OutlineLift } from '@shared/ui/components/Outline';
import { Segmented, type SegmentedOption } from '@shared/ui/components/Segmented';
import { Stamp, stampWord } from '@notes/ui/components/Stamp';
import { openLink } from '@notes/ui/commands';
import { browserPath, isPlainClick, navigate } from '@shared/ui/router';
import { KIND_ICONS } from '@notes/ui/features/links/kindIcon';
import { LinkRow, toggleDone } from '@notes/ui/features/links/LinkRow';
import { useFilingMotion } from '@notes/ui/features/links/useFilingMotion';
import { ChecklistEditor } from '@notes/ui/features/note/ChecklistEditor';
import { DrawingFit } from '@notes/ui/features/note/DrawingFit';
import { PhotoGrid } from '@notes/ui/features/note/PhotoGrid';
import { RichBody } from '@notes/ui/features/note/RichBody';
import { useAutoGrow } from '@notes/ui/features/note/useAutoGrow';
import { resolveContact } from '@unlease/contacts/services/duplicates';
import { workLine } from '@unlease/contacts/services/names';
import { mainPicture } from '@unlease/notes/services/linkPictures';
import { CollectionTable, ColumnsButton } from './CollectionTable';
import { targetPath } from './mentions';
import { eventWhen } from '@notes/app/events/find';
import { usePageContext } from './PageContext';
import styles from './pages.module.css';

/** Opens what a bookmark or an embed shows: a page here, anything else in a new tab. */
export function openTarget(event: MouseEvent | null, target: BlockTarget): void {
  const path = targetPath(pagesLibrary(), target);
  if (target.type === 'page' && (!event || isPlainClick(event))) {
    event?.preventDefault();
    navigate(path);
    return;
  }
  event?.preventDefault();
  window.open(browserPath(path), '_blank', 'noopener');
}

/** The first words of what a note, a collection, a link or a page holds. */
interface Glimpse {
  readonly text: string;
  readonly meta: string;
  /** A kept picture: a blob id. */
  readonly picture: string | null;
  /** A link's picture by address, before or without a kept one. */
  readonly pictureUrl: string | null;
}

function glimpse(s: PagesLibrary, target: BlockTarget): Glimpse {
  const none: Glimpse = { text: '', meta: '', picture: null, pictureUrl: null };
  // A protected section (Carnet's, Pages'): its name only, never a word of it.
  if (inProtectedSection(s, target)) return { ...none, meta: target.type === 'link' ? t('Link') : target.type === 'page' ? t('Page') : t('Note') };
  switch (target.type) {
    case 'note': {
      const note = s.notes[target.id];
      if (!note) return none;
      if (note.kind === 'links') {
        // A collection shows its emblem on its stone, never one of its links' pictures.
        const ids = (s.linksByNote[target.id] ?? []).filter(id => s.links[id] && !s.links[id]!.done);
        const titles = ids.slice(0, 3).map(id => s.links[id]!.title || prettyUrl(s.links[id]!.url));
        return { text: shownHint(note) || titles.join(' · '), meta: t('Collection · {links}', { links: plural(ids.length, 'link') }), picture: null, pictureUrl: null };
      }
      const items = (s.checksByNote[target.id] ?? []).flatMap(id => (s.checks[id] && !s.checks[id]!.checked ? [s.checks[id]!.text] : []));
      const picture = s.attachmentsByNote[target.id]?.[0] ?? null;
      const text = note.kind === 'checklist' ? items.slice(0, 4).join(' · ') : note.kind === 'drawing' ? '' : bodyText(note).slice(0, 280);
      return { text, meta: note.kind === 'checklist' ? t('List') : note.kind === 'drawing' ? t('Drawing') : t('Note'), picture, pictureUrl: null };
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
    case 'contact': {
      // Only ever mentioned from here; a block another client made shows the person as a bookmark.
      const contact = resolveContact(s.contacts, target.id);
      const reach = contact ? workLine(contact) || contact.phones.find(entry => entry.number.trim())?.number || contact.emails.find(entry => entry.address.trim())?.address || '' : '';
      return { text: reach, meta: t('Contact'), picture: null, pictureUrl: null };
    }
    case 'event': {
      // Only ever mentioned from here too: its next occurrence, in Agenda.
      const event = s.events[target.id];
      return { text: event ? eventWhen(s.events, target.id) : '', meta: t('Event'), picture: null, pictureUrl: null };
    }
    default:
      // A type a newer client added (another app's): nothing to show of it here.
      return none;
  }
}

/**
 * The bookmark's mark, by what it points at (the phone's): a collection's emblem on its stone, a
 * page's emoji, a picture (a link's, a note's first photo) in its 4:5 frame, a link without one its
 * kind in that frame, else the target's glyph.
 */
function Picture({ target, blobId, pictureUrl }: { target: BlockTarget; blobId: string | null; pictureUrl: string | null }) {
  const kept = useBlobUrl(blobId);
  const look = usePagesLibrary(
    useShallow(s => {
      if (target.type === 'page') return { emoji: s.blocks[target.id]?.icon ?? null, emblem: null, color: null, glyph: 'page' as const };
      if (target.type === 'link') return { emoji: null, emblem: null, color: null, glyph: s.links[target.id] ? KIND_ICONS[s.links[target.id]!.kind] : ('link' as const) };
      if (target.type === 'contact') return { emoji: null, emblem: null, color: null, glyph: 'person' as const };
      if (target.type === 'event') return { emoji: null, emblem: null, color: null, glyph: 'calendar' as const };
      const note = s.notes[target.id];
      if (note?.kind === 'links') return { emoji: null, emblem: collectionEmblem(note.id, note.emblem), color: asLineColor(note.color), glyph: 'collections' as const };
      return { emoji: null, emblem: null, color: null, glyph: note?.kind === 'checklist' ? ('checklist' as const) : note?.kind === 'drawing' ? ('draw' as const) : ('note' as const) };
    }),
  );
  if (look.emblem) return <EmblemStone id={target.id} emblem={look.emblem} color={look.color} size={28} width={50} height={46} className={styles.bookmarkStone} />;
  if (look.emoji) return <span className={styles.bookmarkEmoji}>{look.emoji}</span>;
  const url = kept ?? pictureUrl;
  if (url || target.type === 'link') {
    return (
      <span className={styles.bookmarkFrame} data-outline="frame" data-edge>
        {url ? <img src={url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} /> : <Icon name={look.glyph} size={26} />}
      </span>
    );
  }
  return <Icon name={look.glyph} size={28} />;
}

function Bookmark({ target }: { target: BlockTarget }) {
  const title = usePagesLibrary(s => targetTitle(s, target));
  const seen = usePagesLibrary(useShallow(s => glimpse(s, target)));
  if (title === null) return <GoneCard target={target} />;
  return (
    <OutlineLift lift="card" raise>
      <a className={`${styles.bookmark} paper`} data-outline="frame" data-edge href={browserPath(targetPath(pagesLibrary(), target))} onClick={event => openTarget(event, target)}>
        <span className={styles.bookmarkPicture}>
          <Picture target={target} blobId={seen.picture} pictureUrl={seen.pictureUrl} />
        </span>
        <span className={styles.bookmarkText}>
          <span className={`${styles.bookmarkTitle} t-body-strong`}>{title}</span>
          {seen.text ? <span className={`${styles.bookmarkGlimpse} t-meta`}>{seen.text}</span> : null}
          <span className={`${styles.bookmarkMeta} t-meta-strong`}>{seen.meta}</span>
        </span>
      </a>
    </OutlineLift>
  );
}

/** A note or a link of Carnet's protected section, embedded before it went there: it says so, and shows nothing of it. */
function ProtectedCard({ target }: { target: BlockTarget }) {
  return (
    <div className={styles.goneCard} data-outline="frame">
      <Icon name="lock" size={20} />
      <span className="t-meta">{target.type === 'page' ? t('This page is protected: it opens with the password.') : t('This note is protected: it opens in {app} with the password.', { app: APPS.notes.name })}</span>
    </div>
  );
}

function GoneCard({ target }: { target: BlockTarget }) {
  const gone = target.type === 'page' ? t('This page no longer exists.') : target.type === 'link' ? t('This link no longer exists.') : target.type === 'contact' ? t('This contact no longer exists.') : target.type === 'event' ? t('This event no longer exists.') : t('This note no longer exists.');
  return (
    <div className={styles.goneCard} data-outline="frame">
      <Icon name="info" size={20} />
      <span className="t-meta">{gone}</span>
    </div>
  );
}

const SAVE_DELAY_MS = 350;

/** An embedded drawing stops at this height (its top shows; the note opens whole). */
const DRAWING_MAX = 520;

/** A note's title or text, typed here as in its own editor (merged with another device's edit). */
function NoteField({ id, field, className, placeholder }: { id: string; field: 'title' | 'body'; className: string; placeholder: string }) {
  const stored = usePagesLibrary(s => s.notes[id]?.[field] ?? '');
  const [draft, setDraft] = useState<string | null>(null);
  const since = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const value = draft ?? stored;
  useAutoGrow(area, value);
  const flush = useCallback((): void => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const typed = area.current?.value;
    if (since.current === null || typed === undefined) return;
    saveTypedText('note', id, field, since.current, field === 'title' ? typed.replace(/\r?\n/g, ' ') : typed);
    since.current = null;
    setDraft(null);
  }, [id, field]);
  const flushRef = useRef(flush);
  useLayoutEffect(() => {
    flushRef.current = flush;
  });
  useEffect(() => onBeforePause(() => flushRef.current()), []);
  useEffect(() => () => flushRef.current(), []);
  return (
    <textarea
      ref={area}
      className={className}
      value={value}
      rows={1}
      placeholder={placeholder}
      aria-label={field === 'title' ? t('Note title') : t('Note text')}
      maxLength={field === 'title' ? TEXT_LIMITS.note.title : TEXT_LIMITS.note.body}
      onChange={event => {
        if (since.current === null) since.current = stored;
        setDraft(event.target.value);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => flushRef.current(), SAVE_DELAY_MS);
      }}
      onBlur={flush}
    />
  );
}

function NoteEmbed({ id }: { id: string }) {
  const note = usePagesLibrary(s => s.notes[id]);
  if (!note) return null;
  const editable = note.trashedAt === null;
  const drawing = noteDrawingRatio(note);
  return (
    <OutlineLift lift="card">
      <div className={`${styles.embedNote} paper`} data-outline="card" data-edge data-line={isLineColor(note.color) ? note.color : undefined} data-gradient={isNoteGradient(note.color) ? note.color : undefined}>
        <IconButton icon="external" label={t('Open note')} compact size={18} className={styles.embedOpen} onClick={() => openTarget(null, { type: 'note', id })} />
        <PhotoGrid noteId={id} editable={editable} />
        <NoteField id={id} field="title" className={`${styles.embedTitle} t-editor-title`} placeholder={t('Title')} />
        {note.kind === 'checklist' ? (
          <ChecklistEditor noteId={id} editable={editable} />
        ) : note.kind === 'drawing' ? (
          drawing !== null ? <DrawingFit data={note.drawing} ratio={drawing} max={DRAWING_MAX} /> : null
        ) : (
          <RichBody noteId={id} editable={editable} className={`${styles.embedBody} t-editor-body`} placeholder={t('Note')} label={t('Note text')} />
        )}
      </div>
    </OutlineLift>
  );
}

const viewOptions = (): readonly SegmentedOption<CollectionView>[] => [
  { value: 'list', label: t('List'), icon: 'list' },
  { value: 'table', label: t('Table'), icon: 'table' },
];

/**
 * A collection's links to do, as a list of rows or as a table of their properties (the embed's
 * `view`), then, when the embed shows them (`showDone`), those done under « Déjà faits »: one list,
 * as on its own screen, so a link stamped here files itself there.
 */
function CollectionEmbed({ block, id }: { block: Block; id: string }) {
  const { page, readOnly } = usePageContext();
  const line = usePagesLibrary(s => s.notes[id]);
  const { showDone } = block;
  const order = useCallback(
    (s: LibraryState): string => {
      const { open, done } = lineLinkIds(s, id);
      return `${open.join(',')}|${showDone ? done.join(',') : ''}`;
    },
    [id, showDone],
  );
  const joined = useLibraryStore(order);
  const { ids, doneIds, shownIds } = useMemo(() => {
    const [open = '', done = ''] = joined.split('|');
    const lists = { ids: open ? open.split(',') : [], doneIds: done ? done.split(',') : [] };
    return { ...lists, shownIds: [...lists.ids, ...lists.doneIds] };
  }, [joined]);
  const list = useRef<HTMLUListElement>(null);
  useFilingMotion(list, order);
  const now = useMinute();
  if (!line) return null;
  // One flat run of keyed rows: a row changing sides is moved, never remounted, so its stamp lands.
  const rows = [
    ...ids.map(lid => <LinkRow key={lid} id={lid} now={now} onOpen={openLink} />),
    ...(doneIds.length > 0
      ? [
          <li key="done-heading" className={`${styles.embedDoneHeading} t-section`} data-flip="done-heading">
            {t('Done · {count}', { count: doneIds.length })}
          </li>,
        ]
      : []),
    ...doneIds.map(lid => <LinkRow key={lid} id={lid} now={now} onOpen={openLink} />),
  ];
  return (
    <OutlineLift lift="card">
      <div className={`${styles.embedCollection} paper`} data-outline="card" data-edge>
        <div className={styles.embedHead}>
          <a className={styles.embedName} href={browserPath(targetPath(pagesLibrary(), { type: 'note', id }))} onClick={event => openTarget(event, { type: 'note', id })}>
            <Emblem emblem={collectionEmblem(id, line.emblem)} color={asLineColor(line.color)} size={34} />
            <span className="t-title">{shownTitle(line)}</span>
          </a>
          <span className="t-meta">{plural(ids.length, 'link')}</span>
          {readOnly ? null : (
            <span className={styles.embedTools}>
              <span className={styles.embedViews}>
                <Segmented options={viewOptions()} value={block.view} label={t('Show the collection as')} onChange={view => setCollectionView(page, block.id, view)} />
              </span>
              {block.view === 'table' ? <ColumnsButton block={block} ids={shownIds} /> : null}
            </span>
          )}
        </div>
        {block.view === 'table' ? (
          <CollectionTable block={block} lineId={id} name={shownTitle(line)} ids={ids} done={doneIds} />
        ) : rows.length > 0 ? (
          <ul ref={list} className={styles.embedLinks} aria-label={t('Links in {name}', { name: shownTitle(line) })}>
            {rows}
          </ul>
        ) : (
          <EmptyLine className={styles.embedEmpty} text={t('No links to do in this collection.')} />
        )}
      </div>
    </OutlineLift>
  );
}

function LinkEmbed({ id }: { id: string }) {
  const link = usePagesLibrary(s => s.links[id]);
  const picture = useBlobUrl(mainPicture(link));
  const now = useMinute();
  if (!link) return null;
  const { source, title, facts } = linkRowText(link);
  return (
    <OutlineLift lift="card">
      <div className={`${styles.embedLink} paper`} data-outline="card" data-edge>
        <div className={styles.embedLinkFrame} data-outline="frame" data-edge>
          {picture || link.imageUrl ? <img src={picture ?? link.imageUrl ?? undefined} alt="" referrerPolicy="no-referrer" draggable={false} /> : <Icon name={KIND_ICONS[link.kind]} size={32} />}
          {link.done && link.doneAt !== null ? (
            <span className={styles.embedStamp}>
              <Stamp kind={link.kind} date={formatDay(link.doneAt, now)} />
            </span>
          ) : null}
        </div>
        <div className={styles.embedLinkText}>
          {source || link.price !== null ? <span className="t-meta-strong">{[source, link.price !== null ? formatPrice(link.price, link.currency) : null].filter(Boolean).join(' · ')}</span> : null}
          <span className="t-title">{title}</span>
          {link.summary ? <p className="t-body">{link.summary}</p> : null}
          {facts.length > 0 ? <span className="t-meta">{facts.join(' · ')}</span> : null}
          <span className={styles.embedLinkActions}>
            <Button kind="filled" small icon="external" href={link.url}>
              {t('Open the page')}
            </Button>
            <Button kind="tonal" small icon="stamp" onClick={() => toggleDone(id)}>
              {link.done ? t('Put back to do') : stampWord(link.kind)}
            </Button>
            <Button kind="text" small onClick={() => openLink(id)}>
              {t('Details')}
            </Button>
          </span>
        </div>
      </div>
    </OutlineLift>
  );
}

/** A page embedded whole (a protected one is a `ProtectedCard`, `inProtectedSection`). */
function PageEmbed({ id }: { id: string }) {
  const page = usePagesLibrary(s => s.blocks[id]);
  const seen = usePagesLibrary(useShallow(s => glimpse(s, { type: 'page', id })));
  if (!page) return null;
  return (
    <OutlineLift lift="card" raise>
      <a className={`${styles.embedPage} paper`} data-outline="card" data-edge href={browserPath(targetPath(pagesLibrary(), { type: 'page', id }))} onClick={event => openTarget(event, { type: 'page', id })}>
        <span className="t-title">
          {page.icon ? `${page.icon} ` : ''}
          {page.text.trim() || t(UNTITLED_PAGE)}
        </span>
        <span className="t-body">{seen.text || t('Empty page')}</span>
      </a>
    </OutlineLift>
  );
}

function Embed({ block, target }: { block: Block; target: BlockTarget }) {
  const kind = usePagesLibrary(s =>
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
    case 'page':
      return <PageEmbed id={target.id} />;
    default:
      return <GoneCard target={target} />;
  }
}

function TargetBlockComponent({ block }: { block: Block }) {
  if (!block.target) return <GoneCard target={{ type: 'note', id: '' }} />;
  return <div contentEditable={false}>{block.kind === 'bookmark' ? <Bookmark target={block.target} /> : <Embed block={block} target={block.target} />}</div>;
}

export const TargetBlock = memo(TargetBlockComponent);
