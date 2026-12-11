/**
 * « Créer un contact » and « Modifier le contact », as Google's form: the photo (picked from its
 * button's menu or dropped on it, shown at once, uploaded once saved); the name, the company and the
 * job; as many numbers, e-mails and addresses as wanted, each with its kind (a menu) or a name of
 * one's own; a number's calling code picked beside it (`CodePicker`, the « Indicatif par défaut » for
 * a new one or one written without it), the number written with its `+` once typed or given a code
 * here (one nobody touched is saved as it was); an address found as it
 * is typed (`PlaceField`: the other contacts' addresses, then the server's places), which fills its
 * parts; the birthday, typed as it is said (« 12/03/1990 »,
 * « 12/03 »); the labels and the star; a note. « Enregistrer », pinned at the window's foot with
 * « Annuler » (or ⌘/Ctrl+Entrée, ⌘/Ctrl+S), writes it all in one batch, the note merged with an edit
 * made elsewhere meanwhile. An e-mail or a birthday that does not read says so as the form's timing
 * says (`useForm`), an empty contact when it is saved; leaving with changes asks first (`useUnsaved`).
 * On a phone-sized window, the phone's form: its fields on the ground (no panels), each group under
 * its glyph and title, a number's code, field, kind and × on one line, « Enregistrer » at the top
 * bar's end, the form's line under it, Back leaving it (asking first when something changed).
 */
import { useContext, useEffect, useEffectEvent, useId, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { SUITE_NAME } from '@unlease/core/apps';
import { t, tc, tx } from '@unlease/core/i18n';
import type { GlyphName } from '@unlease/design/glyphs';
import type { Place } from '@unlease/core/sync/places';
import { ADDRESS_KINDS, CONTACT_LIMITS, CONTACTS_TEXT_LIMITS, EMAIL_KINDS, PHONE_KINDS, PHONE_KIND_NAMES, PLACE_KIND_NAMES, type AddressEntry, type EmailEntry, type PhoneEntry } from '@unlease/contacts/models/contacts';
import { addressPlace } from '@unlease/contacts/services/addresses';
import { birthdayFieldText, birthdayMonthFirst, formatBirthday, readBirthday, readTypedBirthday, writeBirthday } from '@unlease/contacts/services/birthdays';
import { birthdayProblem, emailProblem, emptyContactProblem } from '@unlease/contacts/services/checks';
import { settleDate, typeDate } from '@unlease/core/services/dateTyping';
import { fitNumber, insertedAtOnce, numberParts, pastedNumber, writtenNumber, type NumberParts } from '@unlease/contacts/services/phones';

import { draftOf, emptyDraft, isEmptyDraft, newAddress, newEmail, newPhone, type ContactDraft } from '../../app/drafts';
import { keepPhoto, pickPhoto } from '../../app/media/photos';
import { createLabel, labelNameTaken, saveContact } from '../../app/store/actions';
import { takeSeed } from '../../app/store/contactsUi';
import { callingRegion } from '../../app/store/prefs';
import { useContactsStore } from '../../app/store/library';
import { showError } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { FormFoot } from '@shared/ui/components/FormFoot';
import { Icon } from '@shared/ui/components/Icon';
import { IconButton } from '@shared/ui/components/IconButton';
import { SwitchMark } from '@shared/ui/components/Checkbox';
import { Menu, type MenuItem } from '@shared/ui/components/Menu';
import { selectServerSettings, useServerSettingsStore } from '@shared/app/store/serverSettings';
import { selectServer, useSettingsStore } from '@shared/app/store/settings';
import { ImmichPeopleDialog } from '../features/ImmichPeopleDialog';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { PlaceField } from '@shared/ui/components/PlaceField';
import { TextField } from '@shared/ui/components/TextField';
import { useForm } from '@shared/ui/components/useForm';
import { useUnsaved } from '@shared/ui/components/useUnsaved';
import { FormMessage } from '@shared/ui/components/FormMessage';
import { PageHead, PageHeadSlot } from '@shared/ui/navigation/PageHead';
import { goBack, navigate } from '@shared/ui/router';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import styles from '../contacts.module.css';
import { Avatar } from '../features/Avatar';
import { CodePicker } from '../features/CodePicker';
import { LabelChips } from '@shared/ui/components/LabelChips';
import { useLiveLabels } from '../../app/hooks/useContacts';
import { paths } from '../routes';

/** The select's choice for a name of one's own. */
const CUSTOM = 'custom';
const CUSTOM_NAME = tx('Custom [kind]');

/** A panel of the form under its glyph and title; without a glyph, its fields alone (the photo above leads them), its title said to screen readers. */
function Group({ icon, title, children }: { icon?: GlyphName; title: string; children: ReactNode }) {
  const id = useId();
  // The phone's: on the ground, its glyph and title over its fields.
  const narrow = useMedia(NARROW);
  if (narrow) {
    return (
      <div className={styles.formGroup} role="group" aria-label={icon ? undefined : title} aria-labelledby={icon ? id : undefined}>
        {icon ? (
          <div className={styles.formGroupHead}>
            <Icon name={icon} size={20} />
            <h2 id={id} className="t-section">
              {title}
            </h2>
          </div>
        ) : null}
        {children}
      </div>
    );
  }
  if (!icon) {
    return (
      <OutlinedBox kind="panel" lift="card" className={`${styles.fieldset} ${styles.fieldsetBare} paper`} role="group" aria-label={title}>
        {children}
      </OutlinedBox>
    );
  }
  return (
    <OutlinedBox kind="panel" lift="card" className={`${styles.fieldset} paper`} role="group" aria-labelledby={id}>
      <div className={styles.fieldsetHead}>
        <Icon name={icon} size={22} />
        <h2 id={id} className="t-section">
          {title}
        </h2>
      </div>
      {children}
    </OutlinedBox>
  );
}

/** A row's kind (`mobile`, `work`), or a name of one's own (« Bureau Lyon »): a field-like button opening its menu, the chosen one ticked. */
function KindPicker({ kinds, names, entry, custom, onKind, label }: { kinds: readonly string[]; names: Readonly<Record<string, string>>; entry: { kind: string; label: string }; custom: boolean; onKind: (kind: string, custom: boolean) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const value = custom || entry.label ? CUSTOM : kinds.includes(entry.kind) ? entry.kind : 'other';
  const shown = value === CUSTOM ? t(CUSTOM_NAME) : (names[value] ?? value);
  const mark = (on: boolean): ReactNode => (on ? <Icon name="check" size={22} className={styles.kindTick} /> : <span className={styles.kindBlank} />);
  return (
    <>
      <button ref={anchor} type="button" className={styles.kindButton} aria-haspopup="menu" aria-expanded={open} aria-label={`${label} : ${shown}`} onClick={() => setOpen(true)}>
        <span className={styles.kindName}>{shown}</span>
        <Icon name="chevronDown" size={18} />
      </button>
      <Menu
        open={open}
        anchor={anchor}
        align="start"
        onDismiss={() => setOpen(false)}
        label={label}
        items={[
          ...kinds.map(kind => ({ label: names[kind] ?? kind, icon: 'check' as const, mark: mark(value === kind), onSelect: () => onKind(kind, false) })),
          { label: tc('kind', 'Custom…'), icon: 'edit' as const, mark: mark(value === CUSTOM), separatorBefore: true, onSelect: () => onKind(entry.kind, true) },
        ]}
      />
    </>
  );
}

type Rows<T> = readonly T[];

/** The other contacts' addresses, offered first as an address is typed (a household shares one). */
function useKnownAddresses(id: string | null): readonly Place[] {
  const contacts = useContactsStore(s => s.contacts);
  return useMemo(() => {
    const places: Place[] = [];
    for (const contact of Object.values(contacts)) {
      if (contact.id === id || contact.deletedAt !== null || contact.trashedAt !== null || contact.mergedInto) continue;
      for (const address of contact.addresses) {
        const place = addressPlace(address);
        if (place) places.push(place);
      }
    }
    return places;
  }, [contacts, id]);
}

/** Each number's calling code in the form, by its row (`null`: none, kept as written); a row not here takes the default. */
type Codes = Readonly<Record<string, string | null>>;

/** Each number as the form opened it: stored, and split (`writtenNumber` keeps a row nobody touched as stored). */
type OpenedNumbers = Readonly<Record<string, NumberParts & { readonly number: string }>>;

/** The form's numbers split from their codes (`+33 6 12…` -> `FR` and `6 12…`), a number written without one taking `fallback`. */
function splitPhones(draft: ContactDraft, fallback: string | null): { readonly draft: ContactDraft; readonly codes: Codes; readonly numbers: OpenedNumbers } {
  const codes: Record<string, string | null> = {};
  const numbers: Record<string, NumberParts & { readonly number: string }> = {};
  const phones = draft.phones.map(phone => {
    const parts = numberParts(phone.number, fallback);
    codes[phone.id] = parts.region;
    numbers[phone.id] = { ...parts, number: phone.number };
    return { ...phone, number: parts.rest };
  });
  return { draft: { ...draft, phones }, codes, numbers };
}

/** Replaces one row of a list, by its id. */
function replaced<T extends { id: string }>(rows: Rows<T>, id: string, patch: Partial<T>): T[] {
  return rows.map(row => (row.id === id ? { ...row, ...patch } : row));
}

function ContactForm({ id, initial: given, initialNote, title }: { id: string | null; initial: ContactDraft; initialNote: string; title: string }) {
  // The « Indicatif par défaut » as the form opened: a number without its code, and every new one, take it.
  const [fallback] = useState(callingRegion);
  // A birthday is read month first in English where the region writes dates so (`birthdayMonthFirst`).
  const monthFirst = birthdayMonthFirst(fallback);
  const [opened] = useState(() => splitPhones(given, fallback));
  const initial = opened.draft;
  const [draft, setDraft] = useState(initial);
  const labels = useLiveLabels();
  const [codes, setCodes] = useState<Codes>(opened.codes);
  const [note, setNote] = useState(initialNote);
  const [since] = useState<string | null>(id ? initialNote : null);
  const [custom, setCustom] = useState<ReadonlySet<string>>(() => new Set([...initial.phones, ...initial.emails, ...initial.addresses].filter(row => row.label).map(row => row.id)));
  const [birthdayText, setBirthdayText] = useState(() => birthdayFieldText(readBirthday(initial.birthday), monthFirst));
  const [picked, setPicked] = useState<{ readonly id: string; readonly mime: string; readonly file: File } | null>(null);
  const [over, setOver] = useState(false);
  const [photoMenu, setPhotoMenu] = useState(false);
  const [fromImmich, setFromImmich] = useState(false);
  // Immich linked on the server this browser reaches: a face it knows can be the photo.
  const connected = useSettingsStore(selectServer) !== null;
  const immichUrl = useServerSettingsStore(selectServerSettings)?.immich.url ?? '';
  const immichOn = connected && immichUrl !== '';
  // Under a finger the face is touched, and nothing is dropped on it.
  const finger = useMedia('(pointer: coarse)');
  // A phone-sized window's top bar holds « Enregistrer », as the phone's.
  const bar = useContext(PageHeadSlot);
  const formRef = useRef<HTMLFormElement>(null);
  const photoButton = useRef<HTMLButtonElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const known = useKnownAddresses(id);
  const set = (patch: Partial<ContactDraft>): void => setDraft(current => ({ ...current, ...patch }));
  const setCustomRow = (rowId: string, on: boolean): void =>
    setCustom(current => {
      const next = new Set(current);
      if (on) next.add(rowId);
      else next.delete(rowId);
      return next;
    });

  const parsedBirthday = readTypedBirthday(birthdayText, monthFirst);
  const empty = isEmptyDraft(draft, note);
  // An empty contact is said under its first name, once saved; the rest as each field is left.
  const checks: Record<string, string | null> = { firstName: empty ? emptyContactProblem() : null, birthday: birthdayProblem(birthdayText, monthFirst) };
  for (const email of draft.emails) checks[`email:${email.id}`] = emailProblem(email.address);
  const form = useForm(checks);
  const [start] = useState(() => JSON.stringify({ draft: initial, codes: opened.codes, note: initialNote, birthday: birthdayFieldText(readBirthday(initial.birthday), monthFirst) }));
  const dirty = JSON.stringify({ draft, codes, note, birthday: birthdayText }) !== start;
  const codeOf = (rowId: string): string | null => (rowId in codes ? codes[rowId]! : fallback);
  const setCode = (rowId: string, region: string | null): void => setCodes(current => ({ ...current, [rowId]: region }));
  // A number pasted is fitted to the field at once: its own code to the picker, the rest cleaned (`fitNumber`).
  const typeNumber = (phone: PhoneEntry, number: string): void => {
    if (!insertedAtOnce(phone.number, number)) {
      set({ phones: replaced(draft.phones, phone.id, { number }) });
      return;
    }
    const fitted = fitNumber(number, codeOf(phone.id));
    if (fitted.region !== codeOf(phone.id)) setCode(phone.id, fitted.region);
    set({ phones: replaced(draft.phones, phone.id, { number: fitted.rest }) });
  };
  // A number typed with its own code (« +44 20… ») gives it to the picker when the field is left.
  const takeCode = (phone: PhoneEntry): void => {
    const typed = pastedNumber(phone.number);
    if (!typed.startsWith('+') && !/^00[1-9]/.test(typed)) return;
    const fitted = fitNumber(typed, codeOf(phone.id));
    if (fitted.region === codeOf(phone.id) && fitted.rest === typed) return;
    setCode(phone.id, fitted.region);
    set({ phones: replaced(draft.phones, phone.id, { number: fitted.rest }) });
  };
  const unsaved = useUnsaved(dirty, { page: id ? paths.contact(id) : paths.contacts });

  const choosePhoto = (file: File | undefined): void => {
    if (!file) return;
    const photo = pickPhoto(file);
    if (!photo) {
      showError(t('This image can’t be used: a JPEG, PNG, WebP, GIF, HEIC or AVIF photo of 25 MB at most.'));
      return;
    }
    setPicked(photo);
    set({ photoId: photo.id, photoMime: photo.mime, photoUploaded: false });
  };

  const save = (): void => {
    const ready: ContactDraft = {
      ...draft,
      phones: draft.phones.map(phone => ({ ...phone, number: writtenNumber(opened.numbers[phone.id], codeOf(phone.id), phone.number) })),
      birthday: parsedBirthday ? writeBirthday(parsedBirthday) : null,
    };
    const saved = saveContact(id, ready, { since, typed: note });
    if (picked && ready.photoId === picked.id) void keepPhoto(picked.id, picked.file, picked.mime);
    unsaved.saved();
    if (id) goBack(paths.contact(saved));
    else navigate(paths.contact(saved), { replace: true });
  };

  // ⌘/Ctrl+Entrée and ⌘/Ctrl+S save from anywhere on the page.
  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || !(event.key === 'Enter' || event.key.toLowerCase() === 's')) return;
    event.preventDefault();
    void form.submit(save);
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent): void => onShortcut(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  const phones = (
    <Group icon="phoneCall" title={t('Phones')}>
      {draft.phones.map((phone: PhoneEntry, index) => (
        <div key={phone.id} className={`${styles.entry} ${styles.phoneEntry}`}>
          <CodePicker region={codeOf(phone.id)} fallback={fallback} onChange={region => setCode(phone.id, region)} label={t('Country code of number {index}', { index: index + 1 })} />
          <TextField
            kind="tel"
            className={styles.entryNumber}
            value={phone.number}
            onChange={number => typeNumber(phone, number)}
            onBlur={() => takeCode(phone)}
            ariaLabel={t('Number {index}', { index: index + 1 })}
            placeholder={tc('phone', 'Number')}
            maxLength={CONTACT_LIMITS.number}
          />
          <KindPicker
            kinds={PHONE_KINDS}
            names={PHONE_KIND_NAMES}
            entry={phone}
            custom={custom.has(phone.id)}
            label={t('Type of number {index}', { index: index + 1 })}
            onKind={(kind, own) => {
              setCustomRow(phone.id, own);
              set({ phones: replaced(draft.phones, phone.id, own ? { kind: 'other' } : { kind, label: '' }) });
            }}
          />
          <IconButton icon="close" className={styles.entryRemove} label={t('Remove number {index}', { index: index + 1 })} shape={index} onClick={() => set({ phones: draft.phones.filter(row => row.id !== phone.id) })} />
          {custom.has(phone.id) ? <TextField kind="text" className={styles.entryCustom} value={phone.label} onChange={label => set({ phones: replaced(draft.phones, phone.id, { label }) })} ariaLabel={t('Type name')} placeholder={t('Type name (Lyon office…)')} maxLength={CONTACT_LIMITS.entryLabel} /> : null}
        </div>
      ))}
      {draft.phones.length < CONTACT_LIMITS.phones ? (
        <div>
          <Button kind="text" icon="plus" onClick={() => set({ phones: [...draft.phones, newPhone(draft.phones.length === 0 ? 'mobile' : 'home')] })}>
            {t('Add number')}
          </Button>
        </div>
      ) : null}
    </Group>
  );

  const emails = (
    <Group icon="email" title={t('Emails')}>
      {draft.emails.map((email: EmailEntry, index) => (
        <div key={email.id} className={styles.entry}>
          <TextField kind="email" field={form.field(`email:${email.id}`)} value={email.address} onChange={address => set({ emails: replaced(draft.emails, email.id, { address }) })} ariaLabel={t('Email {index}', { index: index + 1 })} placeholder={t('Email')} maxLength={CONTACT_LIMITS.email} />
          <KindPicker
            kinds={EMAIL_KINDS}
            names={PLACE_KIND_NAMES}
            entry={email}
            custom={custom.has(email.id)}
            label={t('Type of email {index}', { index: index + 1 })}
            onKind={(kind, own) => {
              setCustomRow(email.id, own);
              set({ emails: replaced(draft.emails, email.id, own ? { kind: 'other' } : { kind, label: '' }) });
            }}
          />
          <IconButton icon="close" className={styles.entryRemove} label={t('Remove email {index}', { index: index + 1 })} shape={index} onClick={() => set({ emails: draft.emails.filter(row => row.id !== email.id) })} />
          {custom.has(email.id) ? <TextField kind="text" className={styles.entryCustom} value={email.label} onChange={label => set({ emails: replaced(draft.emails, email.id, { label }) })} ariaLabel={t('Type name')} placeholder={t('Type name (Lyon office…)')} maxLength={CONTACT_LIMITS.entryLabel} /> : null}
        </div>
      ))}
      {draft.emails.length < CONTACT_LIMITS.emails ? (
        <div>
          <Button kind="text" icon="plus" onClick={() => set({ emails: [...draft.emails, newEmail(draft.emails.length === 0 ? 'home' : 'work')] })}>
            {t('Add email')}
          </Button>
        </div>
      ) : null}
    </Group>
  );

  const part = (address: AddressEntry, key: 'postalCode' | 'city' | 'region' | 'country', label: string): ReactNode => (
    <TextField kind={key} label={label} value={address[key]} onChange={value => set({ addresses: replaced(draft.addresses, address.id, { [key]: value }) })} maxLength={CONTACT_LIMITS.addressPart} />
  );

  /** The street's first line, found as it is typed; its other lines (a building, a floor) under it. */
  const streetLines = (address: AddressEntry): { first: string; rest: string } => {
    const [first = '', ...rest] = address.street.split('\n');
    return { first, rest: rest.join('\n') };
  };
  const setStreet = (address: AddressEntry, first: string, rest: string): void => set({ addresses: replaced(draft.addresses, address.id, { street: rest ? `${first}\n${rest}` : first }) });
  const pickPlace = (address: AddressEntry, place: Place): void => {
    const first = place.street || (place.name !== place.city ? place.name : '');
    const { rest } = streetLines(address);
    set({ addresses: replaced(draft.addresses, address.id, { street: rest ? `${first}\n${rest}` : first, postalCode: place.postalCode, city: place.city, region: place.region, country: place.country }) });
  };

  const addresses = (
    <Group icon="mapPin" title={t('Addresses')}>
      {draft.addresses.map((address, index) => {
        const { first, rest } = streetLines(address);
        return (
          <div key={address.id} className={styles.address}>
            <div className={styles.addressHead}>
              <KindPicker
                kinds={ADDRESS_KINDS}
                names={PLACE_KIND_NAMES}
                entry={address}
                custom={custom.has(address.id)}
                label={t('Type of address {index}', { index: index + 1 })}
                onKind={(kind, own) => {
                  setCustomRow(address.id, own);
                  set({ addresses: replaced(draft.addresses, address.id, own ? { kind: 'other' } : { kind, label: '' }) });
                }}
              />
              {custom.has(address.id) ? <TextField kind="text" value={address.label} onChange={label => set({ addresses: replaced(draft.addresses, address.id, { label }) })} ariaLabel={t('Type name')} placeholder={t('Type name (Lyon office…)')} maxLength={CONTACT_LIMITS.entryLabel} /> : <span />}
              <IconButton icon="close" label={t('Remove address {index}', { index: index + 1 })} shape={index} onClick={() => set({ addresses: draft.addresses.filter(row => row.id !== address.id) })} />
            </div>
            <PlaceField
              className={styles.addressWide}
              label={t('Street')}
              value={first}
              onChange={value => setStreet(address, value, rest)}
              onPick={place => pickPlace(address, place)}
              known={known}
              placeholder={t('A number and a street, a place, a town…')}
              help={t('Picking a suggested address fills in the postcode, the town and the country.')}
              autoFocus={address.street === '' && address.city === '' && index === draft.addresses.length - 1 && index > 0}
            />
            <TextField
              kind="street"
              className={styles.addressWide}
              label={t('Address line 2')}
              value={rest}
              multiline={rest.includes('\n')}
              onChange={value => setStreet(address, first, value)}
              placeholder={t('Building, floor, flat…')}
              maxLength={CONTACT_LIMITS.addressLine}
            />
            {part(address, 'postalCode', t('Postcode'))}
            {part(address, 'city', t('City'))}
            {part(address, 'region', t('Region'))}
            {part(address, 'country', t('Country'))}
            <TextField
              kind="doorCode"
              className={styles.addressWide}
              label={t('Door code')}
              value={address.doorCode}
              onChange={doorCode => set({ addresses: replaced(draft.addresses, address.id, { doorCode }) })}
              placeholder={t('The building’s or the intercom’s code')}
              help={t('Shown with the address, for the day you go there. It stays in {suite}: never in the phone’s address book.', { suite: SUITE_NAME })}
              maxLength={CONTACT_LIMITS.doorCode}
            />
          </div>
        );
      })}
      {draft.addresses.length < CONTACT_LIMITS.addresses ? (
        <div>
          <Button kind="text" icon="plus" onClick={() => set({ addresses: [...draft.addresses, newAddress(draft.addresses.length === 0 ? 'home' : 'work')] })}>
            {t('Add address')}
          </Button>
        </div>
      ) : null}
    </Group>
  );

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setOver(false);
    choosePhoto(event.dataTransfer.files[0]);
  };

  return (
    <form ref={formRef} className={`${styles.screen} ${styles.narrowScreen} ${styles.form}`} onSubmit={form.onSubmit(save)} noValidate>
      <PageHead title={title} />
      {bar
        ? createPortal(
            <Button small busy={form.busy} className={styles.barSave} onClick={() => formRef.current?.requestSubmit()}>
              {t('Save')}
            </Button>,
            bar,
          )
        : null}
      {bar ? <FormMessage form={form} className={styles.barMessage} /> : null}
      <div
        className={styles.formHead}
        data-over={over || undefined}
        onDragOver={event => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <button
          ref={photoButton}
          type="button"
          className={styles.photoButton}
          aria-haspopup="menu"
          aria-expanded={photoMenu}
          aria-label={draft.photoId ? t('Change photo') : t('Add photo')}
          data-tip={draft.photoId ? t('Change photo') : t('Add photo')}
          onClick={() => (draft.photoId || immichOn ? setPhotoMenu(true) : fileInput.current?.click())}
        >
          <Avatar contact={{ id: id ?? 'new', firstName: draft.firstName, lastName: draft.lastName, company: draft.company, emails: draft.emails, phones: draft.phones, photoId: draft.photoId, photoUploaded: draft.photoUploaded }} size={bar ? 104 : 96} />
          <span className={styles.photoBadge} data-pebble-under={3} aria-hidden="true">
            <Icon name="camera" size={18} />
          </span>
        </button>
        {/* The face and its camera say they choose the photo; what they cannot show is the drop, under a pointer. */}
        {finger ? null : <p className={`${styles.photoHint} t-meta`}>{t('An image dropped here becomes their photo.')}</p>}
        <Menu
          open={photoMenu}
          anchor={photoButton}
          align="start"
          onDismiss={() => setPhotoMenu(false)}
          label={t('Photo')}
          items={[
            { label: draft.photoId ? t('Choose another photo…') : t('Choose a photo…'), icon: 'image', onSelect: () => fileInput.current?.click() },
            ...(immichOn ? [{ label: t('From Immich…'), icon: 'people', onSelect: () => setFromImmich(true) } satisfies MenuItem] : []),
            ...(draft.photoId ? [{ label: t('Remove photo'), icon: 'trash', danger: true, onSelect: () => set({ photoId: null, photoMime: '', photoUploaded: false }) } satisfies MenuItem] : []),
          ]}
        />
        {immichOn ? (
          <ImmichPeopleDialog
            open={fromImmich}
            name={`${draft.firstName} ${draft.lastName}`.trim()}
            onDismiss={() => setFromImmich(false)}
            onChosen={photo => {
              setFromImmich(false);
              // The server holds it already: nothing to keep here, nothing to send.
              setPicked(null);
              set({ photoId: photo.id, photoMime: photo.mime, photoUploaded: true });
            }}
          />
        ) : null}
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          hidden
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            choosePhoto(file);
          }}
        />
      </div>
      {/* Who they are: the photo leads these fields, so they take no title of their own (« Nom » then « Prénom » read twice). */}
      <Group title={t('Name')}>
        <div className={styles.pair}>
          <TextField kind="person" field={form.field('firstName')} label={t('First name')} value={draft.firstName} onChange={firstName => set({ firstName })} maxLength={CONTACT_LIMITS.name} autoFocus={!id} />
          <TextField kind="person" label={t('Last name')} value={draft.lastName} onChange={lastName => set({ lastName })} maxLength={CONTACT_LIMITS.name} />
          <TextField kind="organization" label={t('Company')} value={draft.company} onChange={company => set({ company })} maxLength={CONTACT_LIMITS.company} />
          <TextField kind="text" label={t('Job title')} value={draft.jobTitle} onChange={jobTitle => set({ jobTitle })} maxLength={CONTACT_LIMITS.jobTitle} />
        </div>
      </Group>
      {phones}
      {emails}
      {addresses}
      <Group icon="cake" title={t('Birthday')}>
        <TextField
          kind="number"
          field={form.field('birthday')}
          // « Anniversaire » over it names it; its format stays in its help.
          ariaLabel={t('Date')}
          value={birthdayText}
          // Its separators are written as it is typed (« 27 » -> « 27/ »): digits alone are enough.
          onChange={text => setBirthdayText(before => typeDate(before, text, monthFirst ? 'monthFirst' : 'dayFirst'))}
          onBlur={() => setBirthdayText(before => settleDate(before))}
          placeholder={monthFirst ? t('MM/DD/YYYY') : t('DD/MM/YYYY')}
          inputMode="numeric"
          className={styles.birthdayField}
          help={`${monthFirst ? t('MM/DD/YYYY, year optional') : t('DD/MM/YYYY, year optional')}${parsedBirthday ? ` · ${formatBirthday(parsedBirthday)}` : ''}`}
        />
      </Group>
      <Group icon="tag" title={t('Labels')}>
        <LabelChips
          labels={labels}
          chosen={draft.labelIds}
          onToggle={id => set({ labelIds: draft.labelIds.includes(id) ? draft.labelIds.filter(other => other !== id) : [...draft.labelIds, id] })}
          onCreate={name => {
            if (labelNameTaken(name)) return { problem: t('This label already exists: choose another name.') };
            const id = createLabel(name);
            set({ labelIds: [...draft.labelIds, id] });
            return { id };
          }}
          maxLength={CONTACT_LIMITS.labelName}
          words={{ add: t('New label'), placeholder: t('Label name'), field: t('New label’s name'), create: t('Create the label') }}
        />
        <button type="button" role="switch" aria-checked={draft.favorite} className={styles.switchRow} onClick={() => set({ favorite: !draft.favorite })}>
          <span className={styles.switchText}>
            <span className="t-body">{t('Favourite')}</span>
            <span className="t-meta">{t('At the top of the list, and in quick calls.')}</span>
          </span>
          <SwitchMark checked={draft.favorite} />
        </button>
      </Group>
      <Group icon="note" title={t('Note')}>
        <TextField kind="prose" ariaLabel={t('Note')} value={note} onChange={setNote} multiline maxLength={CONTACTS_TEXT_LIMITS.contact.note} placeholder={t('What you want to remember')} />
      </Group>
      {bar ? null : (
        <FormFoot form={form}>
          <Button kind="text" onClick={() => goBack(id ? paths.contact(id) : paths.contacts)}>
            {t('Cancel')}
          </Button>
          <Button type="submit" icon="check" busy={form.busy}>
            {t('Save')}
          </Button>
        </FormFoot>
      )}
      {unsaved.dialog}
    </form>
  );
}

/** A new contact's form, from what « Créer un contact » was given (a name typed, a label's list). */
export function NewContactScreen() {
  const [seed] = useState(takeSeed);
  const initial = emptyDraft(seed?.name ?? '', seed?.labelIds ?? []);
  return <ContactForm id={null} initial={seed?.favorite ? { ...initial, favorite: true } : initial} initialNote="" title={t('Create contact')} />;
}

/** A contact's form, as it stands when opened. */
export function EditContactScreen({ id }: { id: string }) {
  const contact = useContactsStore(s => s.contacts[id]);
  const [opened] = useState(contact);
  if (!opened || opened.deletedAt !== null) {
    return (
      <div className={`${styles.screen} ${styles.narrowScreen}`}>
        <EmptyState scene="trash" as="h1" title={t('This contact no longer exists')} text={t('It was deleted, on this device or another.')} />
      </div>
    );
  }
  return <ContactForm id={id} initial={draftOf(opened)} initialNote={opened.note} title={t('Edit contact')} />;
}
