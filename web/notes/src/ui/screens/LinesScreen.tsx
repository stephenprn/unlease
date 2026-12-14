/**
 * Every collection as a sheet pinned to the wall: its emblem, what Claude files there, how many
 * links wait in it and a glimpse of them. "Non classé" comes last; a dashed sheet makes a new one.
 */
import { memo } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { collectionEmblem } from '@unlease/notes/models/collections';
import { t, tx } from '@unlease/core/i18n';
import { asLineColor } from '@unlease/design/colors';
import { pebbleTurn } from '@unlease/design/pebbles';
import { formatPrice, plural, totalPrice } from '@unlease/core/services/format';
import { INBOX_ID, shownHint, shownTitle } from '@unlease/notes/models/entities';
import { mainPicture } from '@unlease/notes/services/linkPictures';

import { useLines } from '../../app/hooks/useLines';
import { useBlobUrl } from '@shared/app/media/images';
import { useLibraryStore } from '../../app/store/library';
import { setNewLineOpen } from '../../app/store/notesUi';
import { EmblemStone } from '@shared/ui/components/Emblem';
import { Icon } from '@shared/ui/components/Icon';
import { OutlineEdge } from '@shared/ui/components/Outline';
import styles from '../features/lines/lines.module.css';
import { TileSlot } from '../features/lines/TileSlot';
import { PageHead } from '@shared/ui/navigation/PageHead';
import { Link } from '@shared/ui/router';
import { paths } from '../routes';
import { NARROW, useMedia } from '@shared/ui/useMedia';

const GLIMPSE = 3;

/** A kept picture, cropped to a pebble, each its neighbour's other turn. */
const Glimpse = memo(function Glimpse({ blobId, index }: { blobId: string; index: number }) {
  const url = useBlobUrl(blobId);
  return (
    <span className={styles.glimpse} data-pebble={pebbleTurn(index)} data-still>
      {url ? <img src={url} alt="" decoding="async" draggable={false} /> : null}
    </span>
  );
});

const Tile = memo(function Tile({ id }: { id: string }) {
  const line = useLibraryStore(s => s.notes[id]);
  const { count, done, total, images } = useLibraryStore(
    useShallow(s => {
      const links = (s.linksByNote[id] ?? []).map(lid => s.links[lid]).filter(link => !!link);
      const open = links.filter(link => !link!.done);
      const sum = totalPrice(open.map(link => ({ price: link!.price, currency: link!.currency })));
      const kept = open.map(link => mainPicture(link)).filter((blobId): blobId is string => !!blobId);
      return { count: open.length, done: links.length - open.length, total: sum ? formatPrice(sum.amount, sum.currency) : '', images: kept.slice(0, GLIMPSE).join(',') };
    }),
  );
  // On a phone-sized window, as on the phone: a collection without a sentence says nothing in its place.
  const narrow = useMedia(NARROW);
  if (!line) return null;
  const inbox = id === INBOX_ID;
  const hint = shownHint(line) || (narrow ? '' : inbox ? t('What Claude doesn’t know where to file.') : t('Add a sentence to help Claude file the right links here.'));
  return (
    // Its outline rides down from its slot: the router's Link takes no style of its own.
    <TileSlot>
      {d => (
        <Link to={paths.line(id)} className={`${styles.tile} paper`} ariaLabel={`${shownTitle(line)}, ${plural(count, 'link')}`}>
          <EmblemStone id={id} emblem={collectionEmblem(id, line.emblem)} color={asLineColor(line.color)} size={40} width={64} height={58} className={styles.tileMark} />
          <span className={`${styles.tileName} t-body-strong`}>{shownTitle(line)}</span>
          {hint ? <span className={`${styles.tileHint} t-meta`}>{hint}</span> : <span className={styles.tileFill} aria-hidden="true" />}
          {images ? (
            <span className={styles.glimpses}>
              {images.split(',').map((blobId, index) => (
                <Glimpse key={blobId} blobId={blobId} index={index} />
              ))}
            </span>
          ) : null}
          {/* What is left to do; all of it done, it says so rather than « 0 lien », as on the phone. */}
          <span className={`${styles.tileCount} t-meta-strong tabular`}>{count === 0 && done > 0 ? t('Done · {count}', { count: done }) : [plural(count, 'link'), total].filter(Boolean).join(' · ')}</span>
          <OutlineEdge d={d} />
        </Link>
      )}
    </TileSlot>
  );
});

export function LinesScreen() {
  const lines = useLines();
  // Wide, the dashed sheet ending the wall is the way to a new one; on a phone it lies far below the fold, so the top bar keeps its pebble (the phone app's).
  const narrow = useMedia(NARROW);
  return (
    <div className={styles.collections}>
      <PageHead
        title={t('Collections')}
        // The phone's top bar holds its pebble alone.
        info={narrow ? undefined : tx('Claude reads each link you save and files it in the collection that fits. Each collection’s sentence helps it choose.')}
        action={narrow ? { icon: 'plus', label: t('New collection'), onClick: () => setNewLineOpen(true) } : undefined}
      />
      <ul className={styles.tiles}>
        {lines.map(line => (
          <Tile key={line.id} id={line.id} />
        ))}
        {/* A card to come: a card's outline, dashed, as the tiles beside it. */}
        <TileSlot dashed>
          {d => (
            <button type="button" className={styles.newTile} onClick={() => setNewLineOpen(true)}>
              <Icon name="plus" size={28} />
              <span className="t-body-strong">{t('New collection')}</span>
              <OutlineEdge d={d} />
            </button>
          )}
        </TileSlot>
      </ul>
    </div>
  );
}
