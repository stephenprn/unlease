/**
 * A link, read: its kept images in cut frames, what it is, what it costs, the facts Claude pulled
 * from the page, and the owner's own note about it. A dialog over its collection, as a note opens
 * (a page of its own on a phone-sized window); its foot holds the two things done here (stamp it,
 * open the page), and the collection in its head is where the link is moved. A link nothing can
 * read says why, with the way on. Under the title, the modules its collection picked (promo codes,
 * the way there...). With two pictures or more, the main one (the one its collection shows) leads
 * the gallery under a small star, and a star on another makes it the main one.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { APP_NAME } from '@unlease/notes/brand';
import { collectionEmblem } from '@unlease/notes/models/collections';
import { t, tc } from '@unlease/core/i18n';
import { asLineColor } from '@unlease/design/colors';
import { linkRowText } from '@unlease/notes/services/linkRow';
import { chosenCover, linkPictures } from '@unlease/notes/services/linkPictures';
import { formatDay, formatPrice } from '@unlease/core/services/format';
import { INBOX_ID, LINK_KIND_NAMES, shownTitle } from '@unlease/notes/models/entities';
import { linkTemplateSource, readingSignature } from '@unlease/notes/services/templates';
import { TEXT_LIMITS } from '@unlease/notes/sync/types';

import { useMinute } from '@shared/app/hooks/useMinute';
import { useBlobUrl } from '@shared/app/media/images';
import { deleteLink, moveLink, reanalyzeLink, saveTypedText, setLinkCover } from '../../../app/store/actions';
import { onBeforePause } from '@shared/app/sync/loop';
import { useLibraryStore } from '../../../app/store/library';
import templateStyles from '../templates/templates.module.css';
import { paths } from '../../routes';
import { selectServer, useSettingsStore } from '@shared/app/store/settings';
import { useCanRead } from '../../../app/store/prefs';
import { useServerFeature } from '@shared/app/store/serverSettings';
import { useShareFor } from '@shared/app/store/shares';
import { showError, showSnack, showUndo } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { Emblem } from '@shared/ui/components/Emblem';
import { Icon } from '@shared/ui/components/Icon';
import { IconButton } from '@shared/ui/components/IconButton';
import { Layer } from '@shared/ui/components/Layer';
import { Menu } from '@shared/ui/components/Menu';
import { useScrollEdges, useScrollEdgesOn } from '@shared/ui/components/scrollEdges';
import { Stamp, stampWord } from '../../components/Stamp';
import { TextField } from '@shared/ui/components/TextField';
import { adminPath, navigate } from '@shared/ui/router';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import { MoveDialog } from '../lines/MoveDialog';
import { PeopleField } from '../people/PeopleField';
import { KIND_ICONS } from './kindIcon';
import { ModuleBar } from './ModuleBar';
import { PriceWatch } from './PriceWatch';
import { toggleDone } from './LinkRow';
import styles from './links.module.css';
import { OutlinedBox, useOutline } from '@shared/ui/components/Outline';
import { ReadingTrack } from './ReadingTrack';

/** The facts' well: a panel's outline. */
const SAVE_DELAY_MS = 400;

/**
 * A kept picture in its frame, the frame cut to the picture's own proportion once it loads (4:5
 * until then), so a picture always fills it: no well showing beside a portrait or above a landscape.
 */
function GalleryFrame({ src, remote = false, onError, corner }: { src: string | null; remote?: boolean; onError?: () => void; corner?: ReactNode }) {
  const [ratio, setRatio] = useState<number | null>(null);
  // Its own outline for life, at whatever proportion the picture gives it.
  const { ref, vars } = useOutline<HTMLDivElement>('frame');
  return (
    <div ref={ref} className={styles.galleryItem} data-picture={ratio !== null || undefined} style={ratio !== null ? ({ ...vars, '--ratio': ratio } as CSSProperties) : vars}>
      {src ? (
        <img
          src={src}
          alt=""
          draggable={false}
          referrerPolicy={remote ? 'no-referrer' : undefined}
          onError={onError}
          onLoad={event => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (naturalWidth > 0 && naturalHeight > 0) setRatio(naturalWidth / naturalHeight);
          }}
        />
      ) : null}
      {corner}
    </div>
  );
}

/**
 * The main picture's star, in its frame's corner: solid on the one the collection shows, a button on
 * the others (`onMain`; none for someone who only views the link), seen as the pointer comes over it.
 */
function MainStar({ main, onMain }: { main: boolean; onMain?: () => void }) {
  if (main) {
    return (
      <span className={styles.mainStar} data-pebble={1} role="img" aria-label={t('Main photo')} title={t('Main photo')}>
        <Icon name="star" size={18} />
      </span>
    );
  }
  return onMain ? <IconButton icon="star" label={t('Make it the main photo')} onSlip compact size={18} shape={1} className={styles.makeMain} onClick={onMain} /> : null;
}

function GalleryImage({ blobId, fallback, onLost, corner }: { blobId: string; fallback: string | null; onLost?: () => void; corner?: ReactNode }) {
  const url = useBlobUrl(blobId, 'display');
  // Until the kept copy is here, or if it cannot come (offline): the first frame shows the page's own picture, as the row does; that one failing too, the picture is lost.
  return <GalleryFrame src={url ?? fallback} remote={!url} onError={url ? undefined : onLost} corner={corner} />;
}

/**
 * The kept pictures, side by side, the main one first; with more than one, dots under them say which
 * is in view (the phone's gallery), and each wears the main picture's star (`MainStar`).
 */
function Gallery({ blobIds, fallback, onLost, onMain }: { blobIds: readonly string[]; fallback: string | null; onLost: () => void; onMain?: (blobId: string) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  const many = blobIds.length > 1;
  // Pictures past a side fade there, as far as they run on.
  useScrollEdgesOn(strip, [], { fade: 'x' });
  // The picture in view: the one whose start lies nearest the strip's (each is as wide as its own proportion).
  const follow = (): void => {
    const node = strip.current;
    if (!node) return;
    const start = node.getBoundingClientRect().left;
    let nearest = 0;
    let distance = Number.POSITIVE_INFINITY;
    [...node.children].forEach((child, index) => {
      const gap = Math.abs(child.getBoundingClientRect().left - start);
      if (gap < distance) {
        distance = gap;
        nearest = index;
      }
    });
    setShown(nearest);
  };
  return (
    <div>
      {/* Focusable, so the arrow keys scroll it too. */}
      <div ref={strip} className={styles.gallery} data-many={many || undefined} role="group" aria-label={t('Pictures from the page')} tabIndex={many ? 0 : undefined} onScroll={many ? follow : undefined}>
        {blobIds.map((blobId, index) => (
          <GalleryImage
            key={blobId}
            blobId={blobId}
            fallback={index === 0 ? fallback : null}
            onLost={blobIds.length === 1 ? onLost : undefined}
            corner={
              many ? (
                <MainStar
                  main={index === 0}
                  onMain={
                    onMain
                      ? () => {
                          onMain(blobId);
                          // It leads now: back to the strip's start, where it went.
                          strip.current?.scrollTo?.({ left: 0, behavior: 'smooth' });
                        }
                      : undefined
                  }
                />
              ) : null
            }
          />
        ))}
      </div>
      {many ? (
        <div className={styles.dots} role="img" aria-label={t('Picture {index} of {count}', { index: shown + 1, count: blobIds.length })}>
          {blobIds.map((blobId, index) => (
            <span key={blobId} className={styles.dot} data-dot data-shown={index === shown || undefined} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** `closing`: the route has moved on and the side sheet is animating out. */
export function LinkPanel({ id, closing = false, onClose }: { id: string; closing?: boolean; onClose: () => void }) {
  const live = useLibraryStore(s => s.links[id]);
  // Deleted from here, the link leaves looking as it was, not as "Ce lien n'existe plus".
  const [parting, setParting] = useState<typeof live>(undefined);
  const link = parting ?? live;
  const line = useLibraryStore(s => (link ? s.notes[link.noteId] : undefined));
  // Under 720px the link is a whole page, as on the phone: Back leaves it; wider, the side sheet closes.
  const narrow = useMedia(NARROW);
  const leave = narrow ? ({ icon: 'back', label: t('Back') } as const) : ({ icon: 'close', label: t('Close') } as const);
  // How its reading stands (unknown counts as on: a link saved meanwhile waits for the server)…
  const reading = useCanRead();
  // …and what may be asked of Claude, once the server has said it has a key.
  const claude = useServerFeature('claude');
  // Where its facts are chosen (« Ce que Claude relève »): its collection's page, else its kind's usual facts; « Non classé »'s link of no kind has none.
  const factsPart = useLibraryStore(s => {
    const shown = s.links[id];
    if (!shown) return null;
    if (shown.noteId !== INBOX_ID && s.notes[shown.noteId]?.kind === 'links') return shown.noteId;
    return shown.kind === 'other' ? null : `kind-${shown.kind}`;
  });
  // Noted before the last change to the facts it reads with now (never with any: the presets').
  const readBefore = useLibraryStore(s => {
    const shown = s.links[id];
    return !!shown && shown.status === 'ready' && (shown.readWith ?? 'preset') !== readingSignature(linkTemplateSource(s.linkTemplates, shown, s.notes));
  });
  // The facts' well, in its own outline.
  const { ref: factsRef, vars: factsVars } = useOutline<HTMLDListElement>('panel');
  const server = useSettingsStore(selectServer);
  // Its collection shared by someone else: to view, nothing of it is this person's to change (the phone's `LinkScreen`); its facts are its owner's choice either way.
  const share = useShareFor({ type: 'link', id });
  const viewing = share?.role === 'viewer';
  const member = share !== null && share.role !== 'owner';
  const now = useMinute();
  const titleId = useId();
  // Its head and its foot meet what it says with a hairline once it runs on past them.
  const scrollEdges = useScrollEdges({ top: true, bottom: true });
  // The sheet opens on its title, not on the close button: focus starts where reading does.
  const heading = useRef<HTMLHeadingElement>(null);
  const [menu, setMenu] = useState(false);
  const [moving, setMoving] = useState(false);
  const [lostPicture, setLostPicture] = useState<string | null>(null);
  const [comment, setComment] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typed = useRef<string | null>(null);
  /** What the comment held when the draft began: the base for merging an edit from another device. */
  const typedFrom = useRef<string | null>(null);
  const more = useRef<HTMLButtonElement>(null);

  // The owner's note is saved as typed, and on the way out (of the panel or of the tab).
  useEffect(() => {
    const save = (): void => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const value = typed.current;
      const from = typedFrom.current;
      typed.current = null;
      typedFrom.current = null;
      if (value !== null) saveTypedText('link', id, 'comment', from, value);
    };
    const unsubscribe = onBeforePause(() => {
      save();
      setComment(null);
    });
    return () => {
      unsubscribe();
      save();
    };
  }, [id]);

  if (!link || link.deletedAt !== null) {
    return (
      <Layer open={!closing} onDismiss={onClose} label={t('Link not found')} routed>
        <div className={styles.panelHead}>
          <IconButton icon={leave.icon} label={leave.label} onClick={onClose} />
        </div>
        <p className={`${styles.detailBody} t-body`}>{t('This link no longer exists.')}</p>
      </Layer>
    );
  }

  // Named as on its row: "Sac cabas" read from the address when nothing was read, the site as "Komono", never "KOMONO" or "fr.eryone3d".
  const { title, source } = linkRowText(link);
  // Under the title: what it is and where from; a plain link nobody read says only where ("Lien" would tell nothing).
  const meta = [link.title || link.kind !== 'other' ? LINK_KIND_NAMES[link.kind] : null, source].filter(Boolean).join(' · ');
  // The kept pictures are the server's copies: without a server the page's own picture stands in, as on the row.
  const kept = server ? linkPictures(link) : [];
  // The page's own picture stands in for the first kept only: a picture chosen as the main one is another.
  const firstFallback = chosenCover(link) ? null : link.imageUrl;
  // A lone picture that would not load at all (its copy nor the page's own) leaves no empty frame: the panel goes without.
  const pictures = `${kept.join(',')}|${link.imageUrl ?? ''}`;
  const pictureLost = lostPicture === pictures;
  const pictured = (kept.length > 0 || !!link.imageUrl) && !pictureLost;
  const value = comment ?? link.comment;
  const unread = link.status === 'skipped' || (link.status === 'pending' && !reading);
  const failed = link.status === 'failed';
  const doneAt = link.done ? link.doneAt : null;
  // A failed reading was tried, not read.
  const added = formatDay(link.createdAt, now);
  const read = link.analyzedAt === null ? '' : formatDay(link.analyzedAt, now);
  const dates = link.analyzedAt === null ? t('Added on {added}', { added }) : link.status === 'ready' ? t('Added on {added} · read on {read}', { added, read }) : failed ? t('Added on {added} · reading tried on {read}', { added, read }) : t('Added on {added}', { added });
  const saveComment = (text: string): void => {
    const from = typedFrom.current;
    typed.current = null;
    typedFrom.current = null;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    saveTypedText('link', id, 'comment', from, text);
    setComment(null);
  };
  // With a server, what is missing is the key: straight to that section.
  const toAdmin = (): void => navigate(adminPath(server ? 'reading' : 'server'));

  const head = (
    <div className={styles.heading}>
      <div className={styles.titleBlock}>
        <h2 id={titleId} ref={heading} tabIndex={-1} className={`${styles.detailTitle} t-editor-title`}>
          {title}
        </h2>
        {meta ? <p className="t-meta">{meta}</p> : null}
      </div>
      {link.price !== null || doneAt !== null ? (
        <div className={styles.priceRow}>
          {link.price !== null ? <span className="t-editor-title tabular">{formatPrice(link.price, link.currency)}</span> : null}
          {doneAt !== null ? <Stamp kind={link.kind} date={formatDay(doneAt, now)} /> : null}
        </div>
      ) : null}
      {/* « Suivi des prix », under the price, while its collection watches. */}
      <PriceWatch id={id} underPrice={link.price !== null || doneAt !== null} readOnly={viewing} />
    </div>
  );

  return (
    <Layer open={!closing} onDismiss={onClose} labelledBy={titleId} full routed initialFocus={heading} panelClassName={styles.dialog}>
      <div className={styles.panelHead}>
        <IconButton icon={leave.icon} label={leave.label} onClick={onClose} shortcut={t('Esc')} />
        {line && viewing ? (
          <span className={`${styles.sign} t-title`}>
            <Emblem emblem={collectionEmblem(line.id, line.emblem)} color={asLineColor(line.color)} size={30} className={styles.signEmblem} />
            <span className={styles.signName}>{shownTitle(line)}</span>
          </span>
        ) : line ? (
          <button type="button" className={`${styles.sign} t-title`} aria-label={t('Collection {title}: change collection', { title: shownTitle(line) })} aria-haspopup="dialog" onClick={() => setMoving(true)}>
            <Emblem emblem={collectionEmblem(line.id, line.emblem)} color={asLineColor(line.color)} size={30} className={styles.signEmblem} />
            <span className={styles.signName}>{shownTitle(line)}</span>
            <Icon name="chevronDown" size={18} className={styles.signChevron} />
          </button>
        ) : null}
        <span className={styles.panelHeadSpace} />
        <IconButton ref={more} icon="more" label={t('More actions')} hasPopup="menu" expanded={menu} onClick={() => setMenu(true)} />
      </div>
      <div ref={scrollEdges} className={styles.panelScroll}>
        {pictureLost ? null : kept.length > 0 ? (
          <Gallery
            blobIds={kept}
            fallback={firstFallback}
            onLost={() => setLostPicture(pictures)}
            onMain={viewing ? undefined : blobId => showUndo(t('Main photo chosen'), setLinkCover(id, blobId))}
          />
        ) : link.imageUrl ? (
          <div className={styles.gallery}>
            <GalleryFrame src={link.imageUrl} remote onError={() => setLostPicture(pictures)} />
          </div>
        ) : null}

        <div className={styles.detailBody} data-bare={pictured ? undefined : true}>
          {/* The modules under the title, the whole width of the sheet, picture or not (the phone's). */}
          <div className={styles.headGroup}>
            {pictured ? (
              head
            ) : (
              // No picture: the kind's frame, as in the collection's row, beside the title.
              <div className={styles.headRow}>
                <OutlinedBox kind="frame" className={styles.headFrame}>
                  <Icon name={KIND_ICONS[link.kind]} size={30} />
                </OutlinedBox>
                {head}
              </div>
            )}
            <ModuleBar id={id} readOnly={viewing} />
          </div>

          {link.status === 'pending' && reading ? (
            <p className={`${styles.reading} t-meta`}>
              <ReadingTrack width={96} />
              {tc('status', 'Claude is reading the page…')}
            </p>
          ) : null}
          {unread || failed ? (
            <OutlinedBox kind="panel" edge={false} className={`${styles.notice} ${failed ? styles.noticeFailed : ''} t-body`}>
              <Icon name={failed ? 'alert' : 'info'} size={20} />
              <div className={styles.noticeBody}>
                <p>
                  {failed
                    ? (link.error ? t(link.error) : t('The page couldn’t be read.'))
                    : !server
                      ? t('Not read: Claude reads links from your {app} server. Connect it in the Administration.', { app: APP_NAME })
                      : !reading
                        ? t('Not read: add a Claude API key in the Administration to have links read.')
                        : t('This link was kept without being read.')}
                </p>
                {viewing ? null : claude ? (
                  <Button kind="text" small className={styles.noticeAction} onClick={() => reanalyzeLink(id)}>
                    {failed ? t('Try again') : t('Read the page')}
                  </Button>
                ) : unread && !reading ? (
                  <Button kind="text" small className={styles.noticeAction} onClick={toAdmin}>
                    {t('Administration')}
                  </Button>
                ) : null}
              </div>
            </OutlinedBox>
          ) : null}

          {link.summary || link.attributes.length > 0 || (claude && readBefore) ? (
            <div className={styles.about}>
              {link.summary ? <p className={`${styles.summary} t-body`}>{link.summary}</p> : null}
              {link.attributes.length > 0 ? (
                <dl ref={factsRef} className={`${styles.factsWell} paper`} style={factsVars}>
                  {link.attributes.map((attribute, index) => (
                    <div key={`${attribute.label}-${index}`} className={styles.fact}>
                      <dt className="t-meta">{attribute.label}</dt>
                      <dd className="t-body">{attribute.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {/* Read before its facts changed: under them, the way to read it again. */}
              {claude && readBefore && !viewing ? (
                <p className={`${templateStyles.stale} t-meta`}>
                  <span>{t('Read before its facts last changed.')}</span>
                  <Button kind="text" small onClick={() => reanalyzeLink(id)}>
                    {t('Read again')}
                  </Button>
                </p>
              ) : null}
            </div>
          ) : null}

          <PeopleField type="link" id={id} ids={link.contactIds} editable={!viewing} />

          {/* Shared to view, its owner's note is read, never typed in; none, no empty field. */}
          {viewing ? (
            value ? (
              <div className={styles.readNote}>
                <p className="t-meta-strong">{t('Your note')}</p>
                <p className="t-body">{value}</p>
              </div>
            ) : null
          ) : (
          <TextField
            label={t('Your note')}
            value={value}
            multiline
            maxLength={TEXT_LIMITS.link.comment}
            placeholder={t('For whom, why, when…')}
            inputClassName={styles.noteInput}
            onChange={text => {
              if (typed.current === null) typedFrom.current = useLibraryStore.getState().links[id]?.comment ?? '';
              typed.current = text;
              setComment(text);
              if (timer.current) clearTimeout(timer.current);
              timer.current = setTimeout(() => saveComment(text), SAVE_DELAY_MS);
            }}
            onBlur={() => {
              if (typed.current !== null) saveComment(typed.current);
            }}
          />
          )}

          <div className={styles.details}>
            <p className={`${styles.urlLine} t-meta`}>
              <a href={link.url} target="_blank" rel="noopener noreferrer">
                {link.url}
              </a>
            </p>
            <p className="t-meta">{dates}</p>
          </div>
        </div>
      </div>

      {/* The two things done here, always in reach at the sheet's foot. */}
      <div className={styles.panelFoot}>
        {/* Stamping it is its owner's (or an editor's): shared to view, the page alone. */}
        {viewing ? null : (
          <Button kind="tonal" icon={link.done ? 'undo' : 'stamp'} onClick={() => toggleDone(id)}>
            {link.done ? t('Put back to do') : stampWord(link.kind)}
          </Button>
        )}
        <Button icon="external" href={link.url} className={styles.open}>
          {t('Open the page')}
        </Button>
      </div>

      <Menu
        open={menu}
        anchor={more}
        onDismiss={() => setMenu(false)}
        label={t('More actions')}
        items={[
          ...(viewing ? [] : [{ label: t('Change collection'), icon: 'transfer' as const, onSelect: () => setMoving(true) }]),
          {
            label: t('Copy the address'),
            icon: 'copy',
            // Over plain http (a LAN address) the browser gives no clipboard: say so rather than nothing.
            onSelect: () =>
              navigator.clipboard
                ? navigator.clipboard.writeText(link.url).then(
                    () => showSnack(t('Address copied'), undefined, { tone: 'success' }),
                    () => showError(t('Couldn’t copy the address')),
                  )
                : showError(t('Couldn’t copy the address')),
          },
          ...(typeof navigator.share === 'function'
            ? [{ label: t('Share'), icon: 'share' as const, onSelect: () => void navigator.share({ url: link.url, title: link.title || undefined }).catch(() => {}) }]
            : []),
          // Reading again only means something when the server reads links.
          ...(claude && !viewing ? [{ label: link.status === 'skipped' ? t('Read the page') : t('Read the page again'), icon: 'refresh' as const, onSelect: () => reanalyzeLink(id) }] : []),
          // What Claude notes on it: where its facts are chosen.
          ...(factsPart && claude && !member ? [{ label: t('Facts Claude notes'), icon: 'list' as const, onSelect: () => navigate(paths.template(factsPart)) }] : []),
          ...(viewing
            ? []
            : [
                {
                  label: t('Delete'),
                  icon: 'trash' as const,
                  danger: true,
                  separatorBefore: true,
                  onSelect: () => {
                    setParting(link);
                    const undo = deleteLink(id);
                    onClose();
                    showUndo(t('Link deleted'), undo);
                  },
                },
              ]),
        ]}
      />
      <MoveDialog
        open={moving}
        currentLineId={link.noteId}
        onDismiss={() => setMoving(false)}
        onPick={target => {
          const undo = moveLink(id, target);
          const into = useLibraryStore.getState().notes[target];
          showUndo(t('Moved to {collection}', { collection: into ? shownTitle(into) : '' }), undo);
        }}
      />
    </Layer>
  );
}
