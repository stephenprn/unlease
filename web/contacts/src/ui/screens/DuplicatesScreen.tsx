/**
 * Duplicates (Google's « Fusionner et corriger »): each group of contacts that are surely one person,
 * side by side, with why (the same e-mail, number or name). « Fusionner » makes them one in one batch
 * (the first kept and completed, the others to the bin; the slip takes it back); « Ignorer » sets the
 * group aside on this device; « Tout fusionner » does every group shown. On a phone-sized window, the
 * phone's card: why in a meta line, then a row each (the face, the name, what tells them apart on one
 * line, « Gardé » at the end of the one kept).
 */
import { memo, useRef } from 'react';

import { t, tx } from '@unlease/core/i18n';
import { plural } from '@unlease/core/services/format';
import type { DuplicateGroup, DuplicateReason } from '@unlease/contacts/services/duplicates';
import { contactName, workLine } from '@unlease/contacts/services/names';

import { useDuplicates } from '../../app/hooks/useContacts';
import { mergeGroups } from '../../app/store/actions';
import { useContactsStore } from '../../app/store/library';
import { dismissDuplicates } from '../../app/store/prefs';
import { showUndo } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { PageHead } from '@shared/ui/navigation/PageHead';
import { Link } from '@shared/ui/router';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import styles from '../contacts.module.css';
import { Avatar } from '../features/Avatar';
import { paths } from '../routes';

const REASONS: Readonly<Record<DuplicateReason, string>> = { email: tx('same email'), phone: tx('same number'), name: tx('same name') };

/** « Même e-mail · même numéro ». */
function reasonsLine(reasons: readonly DuplicateReason[]): string {
  const words = reasons.map(reason => t(REASONS[reason]));
  const line = words.join(' · ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}

const Person = memo(function Person({ id, kept, narrow }: { id: string; kept: boolean; narrow: boolean }) {
  const contact = useContactsStore(s => s.contacts[id]);
  if (!contact) return null;
  const name = contactName(contact);
  const work = workLine(contact);
  if (narrow) {
    // The phone's row: what tells them apart on one line; a screen reader hears the one kept with the rest.
    const detail = [work, contact.phones[0]?.number, contact.emails[0]?.address].filter(Boolean).join(' · ');
    return (
      <li>
        <Link to={paths.contact(id)} className={`${styles.simpleRow} ${styles.memberRow}`} ariaLabel={[name, detail, kept ? t('Kept') : ''].filter(Boolean).join(', ')}>
          <Avatar contact={contact} size={40} />
          <span className={styles.nameCell}>
            <span className={`${styles.cell} t-body-strong`}>{name}</span>
            {detail ? <span className={`${styles.cell} t-meta`}>{detail}</span> : null}
          </span>
          {kept ? <span className={`${styles.memberKept} t-label-small`}>{t('Kept')}</span> : null}
        </Link>
      </li>
    );
  }
  return (
    <li className={styles.twin} data-kept={kept || undefined}>
      <Avatar contact={contact} size={48} />
      <span className={styles.twinText}>
        <Link to={paths.contact(id)} className={`${styles.twinName} t-body-strong`}>
          {name}
        </Link>
        {work ? <span className="t-meta">{work}</span> : null}
        {contact.phones.map(phone => (
          <span key={phone.id} className="t-meta tabular">
            {phone.number}
          </span>
        ))}
        {contact.emails.map(email => (
          <span key={email.id} className="t-meta">
            {email.address}
          </span>
        ))}
        {kept ? <span className={`${styles.twinKept} t-label-small`}>{t('Kept')}</span> : null}
      </span>
    </li>
  );
});

/** One group or all of them, one slip that takes them back: « Fusionnés en Léa Martin », « 5 contacts fusionnés » (as on the phone). */
function merge(groups: readonly DuplicateGroup[]): void {
  const kept = groups.length === 1 ? useContactsStore.getState().contacts[groups[0]!.ids[0]!] : undefined;
  const undo = mergeGroups(groups.map(group => group.ids));
  const merged = groups.reduce((sum, group) => sum + group.ids.length - 1, 0);
  showUndo(kept ? t('Merged into {name}', { name: contactName(kept) }) : t('{contacts} merged', { contacts: plural(merged, 'contact') }), undo);
}

/**
 * A group merged or set aside leaves the page with the button just pressed: the keyboard's focus goes
 * on to the next group's « Fusionner » (the one that took its place, else the last), or to the page
 * once none is left, never back to the window's start.
 */
function focusOnAfter(screen: HTMLElement | null, index: number): void {
  requestAnimationFrame(() => {
    if (!screen || (document.activeElement && document.activeElement !== document.body && document.activeElement.isConnected)) return;
    const merges = screen.querySelectorAll<HTMLElement>(`.${styles.groupTools} > :last-child`);
    const next = merges[Math.min(index, merges.length - 1)] ?? screen.closest<HTMLElement>('main');
    next?.focus({ preventScroll: true });
  });
}

function Group({ group, onGone }: { group: DuplicateGroup; onGone: () => void }) {
  const narrow = useMedia(NARROW);
  return (
    <OutlinedBox kind="panel" lift="card" className={`${styles.details} paper`} role="group" aria-label={reasonsLine(group.reasons)}>
      <p className={`${styles.detailsTitle} ${narrow ? 't-meta' : 't-meta-strong'}`}>{reasonsLine(group.reasons)}</p>
      <ul className={narrow ? styles.group : styles.twins}>
        {group.ids.map((id, index) => (
          <Person key={id} id={id} kept={index === 0} narrow={narrow} />
        ))}
      </ul>
      <div className={styles.groupTools}>
        <Button
          kind="text"
          onClick={() => {
            dismissDuplicates(group.ids);
            onGone();
          }}
        >
          {t('Ignore')}
        </Button>
        <Button
          kind="tonal"
          icon="people"
          onClick={() => {
            merge([group]);
            onGone();
          }}
        >
          {t('Merge')}
        </Button>
      </div>
    </OutlinedBox>
  );
}

export function DuplicatesScreen() {
  const groups = useDuplicates();
  const screen = useRef<HTMLDivElement>(null);
  return (
    <div ref={screen} className={`${styles.screen} ${styles.narrowScreen}`}>
      <div>
        <PageHead
          title={t('Duplicates')}
          info={groups.length > 0 ? t('Contacts with the same email, number or name. Merging keeps the first, completes it with what the others have besides, and moves the others to the bin.') : undefined}
          action={
            groups.length > 1
              ? {
                  icon: 'people',
                  label: t('Merge all'),
                  onClick: () => {
                    merge(groups);
                    focusOnAfter(screen.current, 0);
                  },
                }
              : undefined
          }
        />
      </div>
      {groups.length === 0 ? (
        <EmptyState scene="label" title={t('No duplicates')} text={t('Everyone appears once.')} />
      ) : (
        groups.map((group, index) => <Group key={group.ids.join(',')} group={group} onGone={() => focusOnAfter(screen.current, index)} />)
      )}
    </div>
  );
}
