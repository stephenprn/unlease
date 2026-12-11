/**
 * The contacts as Google lists them, on a panel of paper: wide, a table (the face and the name, the
 * email, the number, the labels, then the star); narrower, rows (the face, the name, a number or an
 * email under it); on a phone-sized window, the phone's (`ContactRow`): the face and the name alone
 * (while searching, what was found besides under it), a favourite's small star at the end, and the
 * letters down the right edge to jump (`LetterRail`). Sections of their own (« Favoris »,
 * « Contacts »), letters heading each group when the list is long enough to look one up. A face is
 * the box that picks its row, under a pointer and while a pick is on; the selection bar acts on what
 * is picked.
 */
import { memo, useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';

import { t } from '@unlease/core/i18n';
import type { Contact } from '@unlease/contacts/models/contacts';
import { groupLetter, listName, workLine, type SortOrder } from '@unlease/contacts/services/names';

import { setFavorite } from '../../app/store/actions';
import { pickRange, toggleSelected, useContactsUi } from '../../app/store/contactsUi';
import { useContactsStore } from '../../app/store/library';
import { useSortOrder } from '../../app/store/prefs';
import { useQuery } from '@shared/app/store/search';
import { showUndo } from '@shared/app/store/ui';
import { CheckMark } from '@shared/ui/components/Checkbox';
import { Icon } from '@shared/ui/components/Icon';
import { IconButton } from '@shared/ui/components/IconButton';
import { LabelMark } from '@shared/ui/components/LabelMark';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { Link, navigate } from '@shared/ui/router';
import { useListMotion } from '@shared/ui/useListMotion';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import styles from '../contacts.module.css';
import { paths } from '../routes';
import { Avatar } from './Avatar';
import { LetterRail } from './LetterRail';

/** A favourite or no longer, with its way back. */
export function toggleFavorite(contact: Contact): void {
  const undo = setFavorite([contact.id], !contact.favorite);
  showUndo(contact.favorite ? t('Removed from favourites') : t('Added to favourites'), undo);
}

/**
 * How a row reads: wide, the table's; `narrow`, the phone's (the name alone, what was found besides
 * under it while searching: `detail`).
 */
interface RowLook {
  readonly narrow: boolean;
  readonly detail: boolean;
}

const ContactRow = memo(function ContactRow({ id, order, run, look }: { id: string; order: SortOrder; run: readonly string[]; look: RowLook }) {
  const contact = useContactsStore(s => s.contacts[id]);
  const labels = useContactsStore(s => s.labels);
  const picked = useContactsUi(s => s.selection.has(id));
  if (!contact) return null;
  const name = listName(contact, order);
  const email = contact.emails.find(entry => entry.address.trim())?.address ?? '';
  const phone = contact.phones.find(entry => entry.number.trim())?.number ?? '';
  const worn = contact.labelIds.map(labelId => labels[labelId]).filter(label => label && label.deletedAt === null);
  // The phone's line under the name: only while searching, their work first.
  const sub = look.narrow ? (look.detail ? workLine(contact) || phone || email : '') : phone || email;
  return (
    <li className={styles.row} data-motion={id} data-picked={picked || undefined}>
      <button type="button" className={styles.pick} role="checkbox" aria-checked={picked} aria-label={t('Select {name}', { name })} onClick={event => (event.shiftKey ? pickRange(run, id) : toggleSelected(id))}>
        <Avatar contact={contact} size={40} />
        <span className={styles.pickBox}>
          <CheckMark checked={picked} />
        </span>
      </button>
      <Link to={paths.contact(id)} className={styles.rowLink} ariaLabel={name}>
        <span className={styles.nameCell}>
          <span className={`${styles.cell} ${look.narrow ? 't-body' : 't-body-strong'}`}>{name}</span>
          {sub ? <span className={`${styles.sub} ${styles.cell} t-meta`}>{sub}</span> : null}
        </span>
        <span className={`${styles.cell} t-body`}>{email}</span>
        <span className={`${styles.cell} t-body tabular`}>{phone}</span>
        <span className={styles.chips}>
          {worn.map(label => (
            <LabelMark key={label!.id} name={label!.name} color={label!.color} />
          ))}
        </span>
      </Link>
      {look.narrow ? (
        // The phone's: a favourite's small star, in the faint ink, nothing to press.
        contact.favorite ? (
          <span className={styles.rowStar} aria-hidden="true">
            <Icon name="star" size={16} />
          </span>
        ) : null
      ) : (
      <span className={styles.rowEnd}>
        <IconButton icon="edit" label={t('Edit {name}', { name })} className={styles.quiet} shape={1} onClick={() => navigate(paths.edit(id))} />
        <IconButton
          icon="star"
          label={contact.favorite ? t('Remove {name} from favourites', { name }) : t('Add {name} to favourites', { name })}
          pressed={contact.favorite}
          className={contact.favorite ? styles.listStar : `${styles.listStar} ${styles.quiet}`}
          shape={2}
          onClick={() => toggleFavorite(contact)}
        />
      </span>
      )}
    </li>
  );
});

export interface ListSection {
  readonly id: string;
  /** Its head (« Favoris », « Contacts »); none for a list of one section. */
  readonly title?: string;
  readonly contacts: readonly Contact[];
  /** Headed by letters. */
  readonly letters?: boolean;
}

/** One section's rows, a letter heading each group. */
function SectionRows({ section, order, look }: { section: ListSection; order: SortOrder; look: RowLook }) {
  // Every contact under its letter, as on the phone.
  const lettered = section.letters === true;
  // Maj+clic picks a run within the section, in the order it shows.
  const key = section.contacts.map(contact => contact.id).join(' ');
  const run = useMemo(() => (key ? key.split(' ') : []), [key]);
  if (!lettered) {
    return (
      <ul className={styles.group}>
        {section.contacts.map(contact => (
          <ContactRow key={contact.id} id={contact.id} order={order} run={run} look={look} />
        ))}
      </ul>
    );
  }
  const groups: { letter: string; contacts: Contact[] }[] = [];
  for (const contact of section.contacts) {
    const letter = groupLetter(contact, order);
    const last = groups.at(-1);
    if (last && last.letter === letter) last.contacts.push(contact);
    else groups.push({ letter, contacts: [contact] });
  }
  // Each letter a band across the sheet over its people, held in front of them while they scroll.
  return (
    <>
      {groups.map(group => (
        <div key={group.letter} className={styles.letterGroup} data-motion={`letter:${group.letter}`} data-letter={group.letter}>
          <h3 className={styles.letter}>
            <span className={`${styles.letterName} t-section`}>{group.letter}</span>
          </h3>
          <ul className={styles.group} aria-label={group.letter}>
            {group.contacts.map(contact => (
              <ContactRow key={contact.id} id={contact.id} order={order} run={run} look={look} />
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

/**
 * A letter's band draws its hairline once its people run on under it (`scroll-state(stuck)` in the
 * stylesheet). A browser without that query (Firefox) is told from the page's scrolling: a band is
 * held when its group's top has gone above it, and wears `data-stuck` while it is.
 */
function useStuckBands(root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (typeof CSS === 'undefined' || CSS.supports('container-type', 'scroll-state')) return;
    let frame = 0;
    const measure = (): void => {
      frame = 0;
      for (const band of root.current?.querySelectorAll<HTMLElement>(`.${styles.letter}`) ?? []) {
        const group = band.parentElement;
        const stuck = !!group && group.getBoundingClientRect().top < band.getBoundingClientRect().top - 0.5;
        if (stuck !== (band.dataset.stuck !== undefined)) band.toggleAttribute('data-stuck', stuck);
      }
    };
    const schedule = (): void => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [root]);
}

/** More contacts than this coming or going at once (a whole pick binned, an import): the list just changes. */
const MOVING_AT_MOST = 40;

/**
 * The lists' frame, wearing `data-picking` while a pick is on (every face then shows its box): the
 * first pick and the last unpick change one attribute, and no row is drawn again.
 */
function PickFrame({ root, railed, children }: { root: RefObject<HTMLDivElement | null>; railed: boolean; children: ReactNode }) {
  const picking = useContactsUi(s => s.selection.size > 0);
  return (
    <div ref={root} className={styles.lists} data-picking={picking || undefined} data-railed={railed || undefined}>
      {children}
    </div>
  );
}

export function ContactList({ sections }: { sections: readonly ListSection[] }) {
  const order = useSortOrder();
  const query = useQuery();
  const narrow = useMedia(NARROW);
  const searching = query.trim().length > 0;
  const look = useMemo<RowLook>(() => ({ narrow, detail: searching }), [narrow, searching]);
  const shown = sections.filter(section => section.contacts.length > 0);
  const root = useRef<HTMLDivElement>(null);
  // The phone's rail, from two letters: the letters of the lettered sections, in their order.
  const letters = useMemo(() => {
    if (!narrow) return [];
    const seen: string[] = [];
    for (const section of sections) {
      if (section.letters !== true) continue;
      for (const contact of section.contacts) {
        const letter = groupLetter(contact, order);
        if (seen.at(-1) !== letter) seen.push(letter);
      }
    }
    return seen;
  }, [narrow, sections, order]);
  const railed = letters.length >= 2;
  // A contact deleted, unstarred from the favourites or binned with others fades where it was, the rest (and the letters) close ranks; one put back settles in. A search typed, another order or another list is drawn anew.
  useListMotion(root, { scene: `${query}|${order}|${sections.map(section => section.id).join(',')}`, most: MOVING_AT_MOST, late: true });
  useStuckBands(root);
  return (
    <PickFrame root={root} railed={railed}>
      {shown.map((section, index) => (
        <section key={section.id} aria-label={section.title ?? t('Contacts')} data-motion={`section:${section.id}`}>
          {section.title ? (
            <h2 className={`${styles.sectionHead} t-section`}>
              {section.title}
              <span className={`${styles.sectionCount} t-meta tabular`}>{section.contacts.length}</span>
            </h2>
          ) : null}
          <OutlinedBox kind="panel" lift="card" className={`${styles.table} paper`}>
            {index === 0 ? (
              <div className={`${styles.columns} t-meta-strong`} aria-hidden="true">
                <span>{t('Name')}</span>
                <span>{t('Email')}</span>
                <span>{t('Phone')}</span>
                <span>{t('Labels')}</span>
              </div>
            ) : null}
            <SectionRows section={section} order={order} look={look} />
          </OutlinedBox>
        </section>
      ))}
      {railed ? <LetterRail letters={letters} list={root} /> : null}
    </PickFrame>
  );
}
