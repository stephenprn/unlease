/**
 * The lists: every contact (Google's « Contacts », the favourites' faces and the week's birthdays
 * above it, as on the phone; the header's search filters it), the favourites alone (cards, not a
 * list: a few people within reach, `FavoriteCards`), a label's contacts. Each with its title and its
 * count, then the list, or the same empty place. On a phone-sized window, the phone's home: every
 * contact under the search header with no title; the favourites and a label's list its narrowed
 * views (their tag, title and count over the same lettered sheet, the search finding within them).
 */
import type { ReactNode } from 'react';

import { t, tx } from '@unlease/core/i18n';
import type { LineColor } from '@unlease/design/colors';
import type { Contact } from '@unlease/contacts/models/contacts';
import { plural } from '@unlease/core/services/format';
import { searchContacts } from '@unlease/contacts/services/search';
import { searchSummary } from '@unlease/core/services/searchWords';
import { APP_WORDS } from '@unlease/core/appWords';

import { useLiveContacts } from '../../app/hooks/useContacts';
import { useContactsStore } from '../../app/store/library';
import { callingRegion } from '../../app/store/prefs';
import { LabelTag } from '@shared/ui/components/LabelMark';
import { useQuery } from '@shared/app/store/search';
import { Button } from '@shared/ui/components/Button';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { SyncNotice } from '@shared/ui/navigation/Header';
import { settingsFound, SettingsMatches } from '@shared/ui/features/settings/SettingsMatches';
import { PageHead } from '@shared/ui/navigation/PageHead';
import { navigate, paths as shellPaths, type Route } from '@shared/ui/router';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import screens from '@shared/ui/screens/screens.module.css';
import styles from '../contacts.module.css';
import { ContactList, type ListSection } from '../features/ContactList';
import { FavoriteCards } from '../features/FavoriteCards';
import { BirthdayLine, FavoritesStrip } from '../features/HomeExtras';
import { openNewContact } from '../features/newContact';
import { visibleContacts } from '../features/visible';

const EMPTY_TEXT = tx('Create a contact, or import yours from Google: on contacts.google.com, “Export”, then drop the file here.');

/** No contact at all, in every list (as on the phone): how to make one, or bring them all in. `labelId`: the label a new one wears. */
function NoContactsYet({ labelId }: { labelId?: string }) {
  return (
    <EmptyState scene="welcome" title={t('No contacts yet')} text={t(EMPTY_TEXT)}>
      <Button icon="personPlus" onClick={() => openNewContact('', labelId ? [labelId] : undefined)}>
        {t('Create contact')}
      </Button>
      <Button kind="text" icon="download" onClick={() => navigate(shellPaths.importer)}>
        {t('Import contacts')}
      </Button>
    </EmptyState>
  );
}

/** Every contact, or what the search found. */
function AllContacts() {
  const all = useLiveContacts();
  const labels = useContactsStore(s => s.labels);
  const query = useQuery();
  const narrow = useMedia(NARROW);
  const searching = query.trim().length > 0;
  if (searching) {
    const found = visibleContacts({ name: 'contacts' }, all, labels, query);
    return (
      <div className={styles.screen}>
        {/* As on the phone: the settings the words name, above the contacts. */}
        <SettingsMatches query={query} />
        <div aria-live="polite">
          {found.length > 0 ? (
            <h1 className={`${screens.resultCount} t-meta`}>{searchSummary(query, found.length, settingsFound(query))}</h1>
          ) : (
            // As in every app: nothing found is an empty place, saying what the search looks through.
            <EmptyState scene="search" as="h1" title={searchSummary(query, 0, settingsFound(query))} text={APP_WORDS.contacts.searchHint} />
          )}
        </div>
        {found.length > 0 ? <ContactList sections={[{ id: 'found', contacts: found }]} /> : null}
      </div>
    );
  }
  const sections: ListSection[] = [{ id: 'all', contacts: all, letters: true }];
  return (
    <div className={styles.screen}>
      {narrow ? (
        <SyncNotice />
      ) : (
        <div className={styles.listHead}>
          {/* How many: the navigation says it, beside its row. */}
          <PageHead title={t('Contacts')} />
        </div>
      )}
      {all.length === 0 ? (
        <NoContactsYet />
      ) : (
        <>
          {/* As the phone's: the favourites' faces and the week's birthdays above everyone. */}
          <FavoritesStrip contacts={all} />
          <BirthdayLine contacts={all} />
          <ContactList sections={sections} />
        </>
      )}
    </div>
  );
}

/** A narrowed list on a phone-sized window, as the phone's: its tag and its name over how many, then the sheet (what the search finds in it, the count said). */
function NarrowList({ id, title, color, contacts, empty }: { id: string; title: string; color?: LineColor; contacts: readonly Contact[]; empty: ReactNode }) {
  const labels = useContactsStore(s => s.labels);
  const query = useQuery();
  const searching = query.trim().length > 0;
  const shown = searching ? searchContacts(contacts, labels, query, callingRegion()) : contacts;
  return (
    <div className={styles.screen}>
      <SyncNotice />
      {searching ? (
        <div aria-live="polite">
          {shown.length > 0 ? (
            <h1 className={`${screens.resultCount} t-meta`}>{searchSummary(query, shown.length, 0)}</h1>
          ) : (
            <EmptyState scene="search" as="h1" title={searchSummary(query, 0, 0)} text={APP_WORDS.contacts.searchHint} />
          )}
        </div>
      ) : (
        <div className={styles.narrowHead}>
          {color ? <LabelTag color={color} size={22} /> : null}
          <h1 className={`${styles.narrowTitle} t-title`}>{title}</h1>
          <span className="t-meta">{plural(contacts.length, 'contact')}</span>
        </div>
      )}
      {contacts.length === 0 ? empty : shown.length > 0 ? <ContactList sections={[{ id, contacts: shown, letters: !searching }]} /> : null}
    </div>
  );
}

function Favorites() {
  const all = useLiveContacts();
  const narrow = useMedia(NARROW);
  const favorites = all.filter(contact => contact.favorite);
  if (narrow) {
    const empty = all.length === 0 ? <NoContactsYet /> : <EmptyState scene="label" title={t('No favourites')} text={t('A contact’s star puts them here and in the quick calls widget.')} />;
    return <NarrowList id="favorites" title={t('Favourites')} contacts={favorites} empty={empty} />;
  }
  return (
    <div className={styles.screen}>
      <div className={styles.listHead}>
        <PageHead title={t('Favourites')} />
      </div>
      {all.length === 0 ? (
        <NoContactsYet />
      ) : favorites.length === 0 ? (
        <EmptyState scene="label" title={t('No favourites')} text={t('A contact’s star puts them here and in the quick calls widget.')} />
      ) : (
        <FavoriteCards contacts={favorites} />
      )}
    </div>
  );
}

function LabelContacts({ id }: { id: string }) {
  const label = useContactsStore(s => s.labels[id]);
  const all = useLiveContacts();
  const narrow = useMedia(NARROW);
  const wearing = all.filter(contact => contact.labelIds.includes(id));
  if (!label || label.deletedAt !== null) {
    return (
      <div className={styles.screen}>
        <EmptyState scene="label" as="h1" title={t('This label no longer exists')} text={t('It was deleted, on this device or another.')} />
      </div>
    );
  }
  if (narrow) {
    const empty = all.length === 0 ? <NoContactsYet labelId={id} /> : <EmptyState scene="label" title={t('No one with this label')} text={t('Open a contact and give them this label, or select several in the list.')} />;
    return <NarrowList id={`label:${id}`} title={label.name} color={label.color} contacts={wearing} empty={empty} />;
  }
  return (
    <div className={styles.screen}>
      <div className={styles.listHead}>
        <PageHead title={label.name} action={{ icon: 'personPlus', label: t('Create contact'), onClick: () => openNewContact('', [id]) }} />
      </div>
      {all.length === 0 ? (
        <NoContactsYet labelId={id} />
      ) : wearing.length === 0 ? (
        <EmptyState scene="label" title={t('No one with this label')} text={t('Open a contact and give them this label, or select several in the list.')} />
      ) : (
        <ContactList sections={[{ id: `label:${id}`, contacts: wearing, letters: true }]} />
      )}
    </div>
  );
}

export function ListScreen({ route }: { route: Route }) {
  switch (route.name) {
    case 'contactsFavorites':
      return <Favorites />;
    case 'contactsLabel':
      return <LabelContacts id={route.id} />;
    default:
      return <AllContacts />;
  }
}
