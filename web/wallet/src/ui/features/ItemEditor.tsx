/**
 * A card's or a paper's form, over the page it was opened from (a whole page under 720 px). What it
 * asks follows the kind: a card's shop, number, barcode format and colour; a gift card's balance; a
 * paper's holder, number, dates and whom it concerns; a document's type, issuer, date, end and how
 * long to keep it. Pictures (the two sides, or the pages) and PDFs are sealed as they are picked;
 * « Remplir avec Claude » reads them on the person's say, after saying what is sent. Leaving with
 * changes asks first.
 */
import { useId, useMemo, useState } from 'react';

import { getLocale, t } from '@unlease/core/i18n';
import { isBlank } from '@unlease/core/services/formChecks';
import { isLineColor } from '@unlease/design/colors';
import { contactName } from '@unlease/contacts/services/names';
import { BARCODE_FORMATS, barcodeProblem, guessFormat, isBarcodeFormat, type BarcodeFormat } from '@unlease/wallet/models/barcode';
import { DOCUMENT_TYPES, type DocumentType } from '@unlease/wallet/models/documentTypes';
import { CARD_KINDS, EMPTY_DETAILS, EMPTY_TICKET, IDENTITY_KINDS, ITEM_LIMITS, TICKET_MODES, tierOfKind, type FileRole, type ItemDetails, type ItemKind, type TicketMode, type WalletFile, type WalletItem } from '@unlease/wallet/models/item';
import { deviceZone, readClock, today as todayOf } from '@unlease/calendar/services/time';
import { readGoogleWalletLink, type GoogleWalletCard } from '@unlease/wallet/services/googleWallet';
import { joinWhen, splitWhen } from '@unlease/wallet/services/passes';
import { readPkpass, type PassImport } from '@unlease/wallet/services/pkpass';
import type { ReadTicket } from '@unlease/wallet/sync/routes';
import { barcodeProblemWords, documentTypeName, formatName, kindName, pointsTyped, readPoints, routeWords, ticketModeName } from '@unlease/wallet/services/words';

import { useContactsStore } from '@contacts/app/store/library';
import { removeStoredFile } from '@shared/app/media/files';
import { useServerFeature } from '@shared/app/store/serverSettings';
import { showError, showSnack, showUndo, showWarning } from '@shared/app/store/ui';
import { LabelColorPicker } from '@contacts/ui/features/LabelColorPicker';
import { Button } from '@shared/ui/components/Button';
import { Checkbox } from '@shared/ui/components/Checkbox';
import { DialogFrame } from '@shared/ui/components/Dialog';
import { FormMessage } from '@shared/ui/components/FormMessage';
import { Icon } from '@shared/ui/components/Icon';
import { IconButton } from '@shared/ui/components/IconButton';
import { Layer } from '@shared/ui/components/Layer';
import { SelectField } from '@shared/ui/components/SelectField';
import { TextField } from '@shared/ui/components/TextField';
import { useForm } from '@shared/ui/components/useForm';
import { useUnsaved } from '@shared/ui/components/useUnsaved';
import { keepWalletFile, MAX_WALLET_FILE_BYTES, openedFileUrl } from '../../app/files';
import { barcodeInPicture, DETECTOR_FORMATS, readWithClaude } from '../../app/read';
import { addItem, deleteItem, itemKey, prepareItem, updateItem } from '../../app/store/actions';
import { useWalletStore } from '../../app/store/library';
import { useVaultStatus } from '../../app/store/vault';
import styles from '../wallet.module.css';
import { UnlockPanel } from './vault/UnlockPanel';

interface Draft {
  readonly title: string;
  readonly issuer: string;
  readonly holder: string;
  readonly number: string;
  readonly format: BarcodeFormat | 'none';
  readonly color: string | null;
  readonly issuedOn: string;
  readonly expiresOn: string;
  readonly birthDate: string;
  readonly nationality: string;
  readonly person: string;
  readonly amount: string;
  readonly currency: string;
  readonly docType: DocumentType;
  readonly docDate: string;
  readonly keep: 'rule' | 'forever' | 'date';
  readonly keepUntil: string;
  readonly labels: string;
  readonly notes: string;
  readonly files: readonly WalletFile[];
  readonly pin: string;
  readonly points: string;
  readonly level: string;
  readonly tap: boolean;
  readonly offer: string;
  readonly mode: TicketMode;
  readonly startDay: string;
  readonly startClock: string;
  readonly endDay: string;
  readonly endClock: string;
  readonly from: string;
  readonly to: string;
  readonly venue: string;
  readonly seat: string;
  readonly gate: string;
  readonly reference: string;
  readonly service: string;
}

/** The barcode a new item of a kind starts with: a card's Code 128, a coupon's code typed without one, a ticket's QR code. */
const startFormat = (kind: ItemKind): BarcodeFormat | 'none' => (kind === 'ticket' ? 'qr' : kind === 'coupon' ? 'none' : tierOfKind(kind) === 'cards' && kind !== 'emergency' ? 'code128' : 'none');

function draftOf(kind: ItemKind, item: WalletItem | null): Draft {
  const d = item?.details ?? EMPTY_DETAILS;
  const ticket = d.ticket ?? EMPTY_TICKET;
  const start = splitWhen(ticket.start);
  const end = splitWhen(ticket.end);
  return {
    title: item?.title ?? '',
    issuer: d.issuer,
    holder: d.holder,
    number: d.number || d.barcode?.value || '',
    format: d.barcode?.format ?? (item ? 'none' : startFormat(kind)),
    color: d.color,
    issuedOn: d.issuedOn ?? '',
    expiresOn: d.expiresOn ?? '',
    birthDate: d.birthDate ?? '',
    nationality: d.nationality,
    person: d.personContactId ?? '',
    amount: d.balance ? String(d.balance.amount) : '',
    currency: d.balance?.currency ?? 'EUR',
    docType: d.docType ?? 'other',
    docDate: d.docDate ?? '',
    keep: d.keepUntil === 'forever' ? 'forever' : d.keepUntil ? 'date' : 'rule',
    keepUntil: d.keepUntil && d.keepUntil !== 'forever' ? d.keepUntil : '',
    labels: d.labels.join(', '),
    notes: item?.notes ?? '',
    files: d.files,
    pin: d.pin,
    points: pointsTyped(d.points),
    level: d.level,
    tap: d.tap,
    offer: d.offer,
    mode: ticket.mode,
    startDay: start.day ?? '',
    startClock: start.clock ?? '',
    endDay: end.day ?? '',
    endClock: end.clock ?? '',
    from: ticket.from,
    to: ticket.to,
    venue: ticket.venue,
    seat: ticket.seat,
    gate: ticket.gate,
    reference: ticket.reference,
    service: ticket.service,
  };
}

const day = (value: string): string | null => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);

function detailsOf(kind: ItemKind, draft: Draft, base: ItemDetails): ItemDetails {
  const cards = tierOfKind(kind) === 'cards';
  const number = draft.number.trim();
  const amount = Number(draft.amount.replace(',', '.'));
  return {
    ...base,
    issuer: draft.issuer.trim(),
    holder: draft.holder.trim(),
    number: draft.format === 'none' || !cards ? number : '',
    barcode: cards && draft.format !== 'none' && number ? { format: draft.format, value: number } : null,
    color: cards ? draft.color : null,
    issuedOn: day(draft.issuedOn),
    expiresOn: day(draft.expiresOn),
    birthDate: day(draft.birthDate),
    nationality: draft.nationality.trim().toUpperCase().slice(0, 3),
    personContactId: draft.person || null,
    balance: kind === 'giftCard' && draft.amount.trim() && Number.isFinite(amount) ? { amount, currency: draft.currency } : null,
    docType: kind === 'document' ? draft.docType : null,
    docDate: kind === 'document' ? day(draft.docDate) : null,
    keepUntil: kind !== 'document' ? null : draft.keep === 'forever' ? 'forever' : draft.keep === 'date' ? day(draft.keepUntil) : null,
    labels: draft.labels
      .split(',')
      .map(label => label.trim())
      .filter(Boolean)
      .slice(0, ITEM_LIMITS.labels),
    files: draft.files,
    pin: kind === 'giftCard' || kind === 'coupon' ? draft.pin.trim() : '',
    ...pointsOf(kind, draft, base),
    level: kind === 'card' ? draft.level.trim() : '',
    tap: kind === 'card' && draft.tap,
    offer: kind === 'coupon' ? draft.offer.trim() : '',
    ticket: kind === 'ticket' ? ticketOf(draft, base) : null,
  };
}

/** Points typed: dated today when they changed, else as they were read. */
function pointsOf(kind: ItemKind, draft: Draft, base: ItemDetails): Pick<ItemDetails, 'points' | 'pointsOn'> {
  const points = kind === 'card' ? readPoints(draft.points) : null;
  if (points === null) return { points: null, pointsOn: null };
  return { points, pointsOn: points === base.points ? base.pointsOn : todayOf(Date.now()) };
}

function ticketOf(draft: Draft, base: ItemDetails): ItemDetails['ticket'] {
  const clock = (typed: string): string | null => (typed.trim() ? readClock(typed) : null);
  const start = joinWhen(day(draft.startDay), clock(draft.startClock));
  const end = joinWhen(day(draft.endDay) ?? (draft.endClock.trim() ? day(draft.startDay) : null), clock(draft.endClock));
  const travel = draft.mode !== 'event' && draft.mode !== 'other';
  return {
    mode: draft.mode,
    start,
    end,
    // A ticket keeps the zone it was written in: its hours are those printed on it.
    timeZone: base.ticket?.timeZone || deviceZone(),
    from: travel ? draft.from.trim() : '',
    to: travel ? draft.to.trim() : '',
    venue: travel ? '' : draft.venue.trim(),
    seat: draft.seat.trim(),
    gate: draft.gate.trim(),
    reference: draft.reference.trim(),
    service: travel ? draft.service.trim() : '',
  };
}

/** A ticket's fields as Claude read them, over what is typed only where nothing is. */
function ticketFromRead(current: Draft, read: ReadTicket): Partial<Draft> {
  const start = splitWhen(read.start ?? '');
  const end = splitWhen(read.end ?? '');
  return {
    mode: read.mode,
    startDay: current.startDay || (start.day ?? ''),
    startClock: current.startClock || (start.clock ?? ''),
    endDay: current.endDay || (end.day && end.day !== start.day ? end.day : ''),
    endClock: current.endClock || (end.clock ?? ''),
    from: current.from || read.from || '',
    to: current.to || read.to || '',
    venue: current.venue || read.venue || '',
    seat: current.seat || read.seat || '',
    gate: current.gate || read.gate || '',
    reference: current.reference || read.reference || '',
    service: current.service || read.service || '',
  };
}

const ROLE_WORDS: Readonly<Record<FileRole, string>> = { front: 'Front [side]', back: 'Back [side]', page: 'Page', photo: 'Photo' };

function FileStrip({ files, onRemove }: { files: readonly WalletFile[]; onRemove: (id: string) => void }) {
  if (files.length === 0) return null;
  return (
    <div className={styles.files}>
      {files.map((file, index) => {
        const url = file.thumb ? openedFileUrl(file.thumb) : null;
        return (
          <div key={file.id} className={styles.fileThumb}>
            {file.mime === 'application/pdf' ? (
              <span className={styles.filePdf}>
                <Icon name="pdf" size={28} />
              </span>
            ) : url ? (
              <img src={url} alt="" />
            ) : (
              <span className={styles.filePdf}>
                <Icon name="image" size={24} />
              </span>
            )}
            <span className="t-meta">{file.role === 'page' ? `${t('Page')} ${index + 1}` : t(ROLE_WORDS[file.role])}</span>
            <IconButton className={styles.fileRemove} icon="close" size={16} compact label={t('Remove')} onClick={() => onRemove(file.id)} />
          </div>
        );
      })}
    </div>
  );
}

function pickFiles(accept: string, multiple: boolean, capture: boolean): Promise<File[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    if (capture) input.setAttribute('capture', 'environment');
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.click();
  });
}

interface FormProps {
  readonly kind: ItemKind;
  readonly item: WalletItem | null;
  readonly closing: boolean;
  readonly under: string;
  readonly onClose: () => void;
}

function EditorForm({ kind: startKind, item, closing, under, onClose }: FormProps) {
  const titleId = useId();
  // A paper's type changes in place: an identity card found to be a residence permit.
  const [kind, setKind] = useState<ItemKind>(startKind);
  const [draft, setDraft] = useState<Draft>(() => draftOf(startKind, item));
  const [prepared] = useState(() => (item ? null : prepareItem(startKind)));
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [consent, setConsent] = useState(false);
  const [reading, setReading] = useState(false);
  const claude = useServerFeature('claude');
  const contacts = useContactsStore(state => state.contacts);
  const cards = tierOfKind(kind) === 'cards';
  const identity = !cards && kind !== 'document';
  const set = (patch: Partial<Draft>): void => setDraft(current => ({ ...current, ...patch }));
  // A Google Wallet link pasted into the number fills the card: its number, and its name and barcode when the link carries them.
  const takeGoogle = (card: GoogleWalletCard): void => {
    if (!item && card.kind !== kind) setKind(card.kind);
    const title = draft.title.trim() || card.title;
    setDraft(current => ({ ...current, title, number: card.number || current.number, format: card.barcode?.format ?? (card.number ? guessFormat(card.number) : current.format) }));
    if (!card.number) showWarning(t('This Google Wallet link holds no card number: type it from the card.'));
    else if (!title) showSnack(t('Number taken from Google Wallet. Name the shop, and check the barcode’s type against the card.'), undefined, { tone: 'success' });
    else showSnack(t('Card filled from Google Wallet. Check the barcode against the card.'), undefined, { tone: 'success' });
  };
  // An Apple Wallet pass: the form filled from it, the pictures already added kept.
  const takePass = (pass: PassImport): void => {
    setKind(pass.kind);
    const filled = draftOf(pass.kind, { title: pass.title, notes: pass.notes, details: { ...EMPTY_DETAILS, ...pass.details } } as WalletItem);
    setDraft(current => ({ ...filled, files: current.files }));
    showSnack(t('Filled from the pass. Check it against the original before saving.'), undefined, { tone: 'success' });
  };
  const importPass = async (): Promise<void> => {
    const [file] = await pickFiles('.pkpass,application/vnd.apple.pkpass', false, false);
    if (!file) return;
    try {
      takePass(readPkpass(new Uint8Array(await file.arrayBuffer()), getLocale() === 'en' ? 'en' : 'fr', deviceZone()));
    } catch {
      showError(t('This file isn’t an Apple Wallet pass Wallet can read.'));
    }
  };
  const initial = useMemo(() => draftOf(startKind, item), [startKind, item]);
  const dirty = kind !== startKind || JSON.stringify(initial) !== JSON.stringify(draft);
  const unsaved = useUnsaved(dirty && !closing, { page: under });

  const numberProblem = cards && draft.format !== 'none' && draft.number.trim() ? barcodeProblem(draft.format, draft.number.trim()) : null;
  const form = useForm({
    title: (kind === 'card' || kind === 'giftCard' || kind === 'coupon' || kind === 'document') && isBlank(draft.title) ? (kind === 'document' ? t('Name the document.') : t('Name the shop or the card.')) : null,
    number: numberProblem && draft.format !== 'none' ? barcodeProblemWords(numberProblem, draft.format) : null,
    points: kind === 'card' && draft.points.trim() && readPoints(draft.points) === null ? t('Type a number of points.') : null,
    startClock: kind === 'ticket' && draft.startClock.trim() && !readClock(draft.startClock) ? t('Type an hour: 14:30.') : null,
    endClock: kind === 'ticket' && draft.endClock.trim() && !readClock(draft.endClock) ? t('Type an hour: 14:30.') : null,
  });

  const keyOf = (): Uint8Array | null => (prepared ? prepared.key : itemKey(item!.id));

  const addFiles = async (role: FileRole, capture: boolean): Promise<void> => {
    const multiple = role === 'page';
    const files = await pickFiles(kind === 'document' || kind === 'ticket' ? 'image/*,application/pdf' : 'image/*', multiple, capture);
    const key = keyOf();
    if (!key) {
      showError(t('The vault locked meanwhile: unlock it and try again.'));
      return;
    }
    try {
      const kept: WalletFile[] = [];
      for (const file of files) {
        if (file.size > MAX_WALLET_FILE_BYTES) {
          showError(t('This file is over 40 MB.'));
          continue;
        }
        kept.push(await keepWalletFile(key, file, role, file.name || kindName(kind)));
        // A card's number read from its picture, where the browser can.
        if (cards && !draft.number.trim() && file.type.startsWith('image/')) {
          const found = await barcodeInPicture(file);
          const format = found ? DETECTOR_FORMATS[found.format] : undefined;
          if (found && format && isBarcodeFormat(format)) set({ number: found.value, format });
        }
      }
      setPicked(current => [...current, ...kept.flatMap(file => (file.thumb ? [file.id, file.thumb] : [file.id]))]);
      setDraft(current => {
        // A new front or back replaces the old one; pages add up.
        const others = role === 'page' || role === 'photo' ? current.files : current.files.filter(file => file.role !== role);
        return { ...current, files: [...others, ...kept].slice(0, ITEM_LIMITS.files) };
      });
    } catch {
      showError(t('This file couldn’t be read.'));
    } finally {
      if (!prepared) key.fill(0);
    }
  };

  const fill = async (): Promise<void> => {
    setConsent(false);
    const key = keyOf();
    if (!key) return;
    setReading(true);
    try {
      const read = await readWithClaude(key, draft.files, kind);
      if (!read) {
        showError(t('Add a picture of it first.'));
        return;
      }
      setDraft(current => ({
        ...current,
        title: current.title || read.title || '',
        issuer: current.issuer || read.issuer || '',
        holder: current.holder || read.holder || '',
        issuedOn: current.issuedOn || read.issuedOn || '',
        expiresOn: current.expiresOn || read.expiresOn || '',
        birthDate: current.birthDate || read.birthDate || '',
        docType: kind === 'document' && current.docType === 'other' && read.docType ? read.docType : current.docType,
        docDate: current.docDate || read.docDate || '',
        amount: current.amount || (read.amount !== null ? String(read.amount) : ''),
        notes: current.notes || (tierOfKind(kind) === 'cards' ? '' : read.summary || ''),
        offer: current.offer || read.offer || '',
        points: current.points || (read.points !== null ? pointsTyped(read.points) : ''),
        ...(read.ticket ? ticketFromRead(current, read.ticket) : {}),
        number: current.number || read.number || read.ticket?.code || '',
      }));
      showSnack(t('Filled in by Claude: check each field against the paper.'), undefined, { tone: 'success' });
    } catch {
      showError(t('Claude couldn’t read it this time.'));
    } finally {
      if (!prepared) key.fill(0);
      setReading(false);
    }
  };

  const save = (): void => {
    const details = detailsOf(kind, draft, item?.details ?? EMPTY_DETAILS);
    const ticket = details.ticket;
    const title = draft.title.trim() || (kind === 'emergency' ? t('In case of emergency') : ticket ? routeWords(ticket) || ticketModeName(ticket.mode) : kindName(kind));
    if (item) updateItem(item.id, { title, details, notes: draft.notes, ...(item.kind !== kind ? { kind } : {}) });
    else if (prepared) addItem(prepared, { kind, title, details, notes: draft.notes, text: '' });
    // Files picked then taken off the item: their sealed copies go.
    const kept = new Set(details.files.flatMap(file => (file.thumb ? [file.id, file.thumb] : [file.id])));
    for (const id of picked) if (!kept.has(id)) void removeStoredFile(id);
    unsaved.saved();
    onClose();
  };

  const cancel = unsaved.guard(() => {
    for (const id of picked) void removeStoredFile(id);
    onClose();
  });

  const remove = (): void => {
    if (!item) return;
    const undo = deleteItem(item.id);
    unsaved.saved();
    onClose();
    showUndo(t('{name} deleted', { name: item.title || kindName(kind) }), undo);
  };

  const people = Object.values(contacts)
    .filter(contact => contact.deletedAt === null)
    .map(contact => ({ value: contact.id, label: contactName(contact) }))
    .sort((a, b) => a.label.localeCompare(b.label, getLocale()));

  return (
    <DialogFrame
      title={item ? t('Edit {name}', { name: item.title || kindName(kind) }) : kindName(kind)}
      titleId={titleId}
      onClose={cancel}
      className={styles.editor}
      onSubmit={form.onSubmit(save)}
      foot={
        <>
          {item ? (
            <Button kind="dangerText" icon="trash" className={styles.footStart} onClick={remove}>
              {t('Delete')}
            </Button>
          ) : null}
          <FormMessage form={form} />
          <Button kind="text" onClick={cancel}>
            {t('Cancel')}
          </Button>
          <Button type="submit" icon="check" busy={form.busy}>
            {t('Save')}
          </Button>
        </>
      }
    >
      <div className={styles.fields}>
        <FileStrip files={draft.files} onRemove={id => set({ files: draft.files.filter(file => file.id !== id) })} />
        <div className={styles.actions}>
          {cards && !item ? (
            <Button kind="tonal" icon="ticket" onClick={() => void importPass()}>
              {t('Import a .pkpass')}
            </Button>
          ) : null}
          {kind === 'document' ? (
            <>
              <Button kind="tonal" icon="camera" onClick={() => void addFiles('page', true)}>
                {t('Photograph pages')}
              </Button>
              <Button kind="tonal" icon="upload" onClick={() => void addFiles('page', false)}>
                {t('Add a PDF or pictures')}
              </Button>
            </>
          ) : kind !== 'emergency' ? (
            <>
              <Button kind="tonal" icon="camera" onClick={() => void addFiles('front', false)}>
                {t('Front [side]')}
              </Button>
              <Button kind="tonal" icon="camera" onClick={() => void addFiles('back', false)}>
                {t('Back [side]')}
              </Button>
            </>
          ) : null}
          {claude && draft.files.some(file => file.mime.startsWith('image/')) ? (
            <Button kind="text" icon="sparkle" busy={reading} onClick={() => setConsent(true)}>
              {t('Fill in with Claude')}
            </Button>
          ) : null}
        </div>

        {identity ? <SelectField label={t('Type')} value={kind} options={IDENTITY_KINDS.map(each => ({ value: each as ItemKind, label: kindName(each) }))} onChange={setKind} /> : null}
        {cards && !item ? (
          <SelectField
            label={t('Type')}
            value={kind}
            options={CARD_KINDS.map(each => ({ value: each as ItemKind, label: kindName(each) }))}
            onChange={next => {
              setKind(next);
              // A new kind's barcode, while nothing is typed.
              if (!draft.number.trim()) set({ format: startFormat(next) });
            }}
          />
        ) : null}
        {kind === 'ticket' ? <SelectField label={t('Travel by')} value={draft.mode} options={TICKET_MODES.map(mode => ({ value: mode, label: ticketModeName(mode) }))} onChange={mode => set({ mode })} /> : null}

        <TextField
          label={kind === 'card' || kind === 'giftCard' || kind === 'coupon' ? t('Shop or card') : identity ? t('Name in the wallet') : t('Name')}
          placeholder={kind === 'document' ? t('Tax notice 2026, flat lease…') : kind === 'card' ? t('Bakery, library, gym…') : kind === 'ticket' ? t('Paris → Lyon, a concert…') : kindName(kind)}
          value={draft.title}
          onChange={title => set({ title })}
          field={form.field('title')}
          optional={!(kind === 'card' || kind === 'giftCard' || kind === 'coupon' || kind === 'document')}
          maxLength={200}
        />

        {kind === 'document' ? (
          <div className={styles.pair}>
            <SelectField label={t('Type')} value={draft.docType} options={DOCUMENT_TYPES.map(type => ({ value: type, label: documentTypeName(type) }))} onChange={docType => set({ docType })} />
            <TextField label={t('Issued by')} placeholder={t('Tax office, insurer, landlord…')} value={draft.issuer} onChange={issuer => set({ issuer })} optional />
          </div>
        ) : null}

        {kind === 'coupon' ? <TextField label={t('Offer')} placeholder={t('−20 % on everything, a free coffee…')} value={draft.offer} onChange={offer => set({ offer })} optional maxLength={400} /> : null}

        {kind === 'ticket' ? (
          <>
            {draft.mode === 'event' || draft.mode === 'other' ? (
              <TextField label={t('Venue')} value={draft.venue} onChange={venue => set({ venue })} optional maxLength={200} />
            ) : (
              <div className={styles.pair}>
                <TextField label={t('From')} value={draft.from} onChange={from => set({ from })} optional maxLength={200} />
                <TextField label={t('To')} value={draft.to} onChange={to => set({ to })} optional maxLength={200} />
              </div>
            )}
            <div className={styles.pair}>
              <TextField label={draft.mode === 'event' || draft.mode === 'other' ? t('Day') : t('Leaves on')} type="date" value={draft.startDay} onChange={startDay => set({ startDay })} optional />
              <TextField label={t('Time [of day]')} placeholder="14:30" value={draft.startClock} onChange={startClock => set({ startClock })} field={form.field('startClock')} optional inputMode="numeric" />
            </div>
            <div className={styles.pair}>
              <TextField label={draft.mode === 'event' || draft.mode === 'other' ? t('Ends on') : t('Arrives on')} type="date" value={draft.endDay} onChange={endDay => set({ endDay })} optional help={t('Leave it empty when it is the same day.')} />
              <TextField label={t('Time [of day]')} placeholder="16:32" value={draft.endClock} onChange={endClock => set({ endClock })} field={form.field('endClock')} optional inputMode="numeric" />
            </div>
            <div className={styles.pair}>
              <TextField label={t('Seat')} placeholder={draft.mode === 'train' ? t('Carriage 12, seat 64') : draft.mode === 'flight' ? '14C' : undefined} value={draft.seat} onChange={seat => set({ seat })} optional maxLength={200} />
              <TextField label={draft.mode === 'flight' ? t('Gate') : draft.mode === 'train' ? t('Platform') : t('Entrance')} value={draft.gate} onChange={gate => set({ gate })} optional maxLength={100} />
            </div>
            <div className={styles.pair}>
              {draft.mode === 'event' || draft.mode === 'other' ? null : (
                <TextField label={draft.mode === 'flight' ? t('Flight') : t('Train or line')} placeholder={draft.mode === 'flight' ? 'AF 1234' : draft.mode === 'train' ? 'TGV 6611' : undefined} value={draft.service} onChange={service => set({ service })} optional maxLength={100} />
              )}
              <TextField label={t('Booking reference')} help={t('Tickets with the same reference are shown together.')} value={draft.reference} onChange={reference => set({ reference })} optional maxLength={100} autoCapitalize="characters" spellCheck={false} />
            </div>
            <div className={styles.pair}>
              <TextField label={t('Passenger or holder')} value={draft.holder} onChange={holder => set({ holder })} optional autoComplete="off" />
              <TextField label={t('Sold by')} placeholder={t('SNCF, Air France, Ticketmaster…')} value={draft.issuer} onChange={issuer => set({ issuer })} optional />
            </div>
          </>
        ) : null}

        {cards && kind !== 'emergency' ? (
          <>
            <div className={styles.pair}>
              <TextField
                label={kind === 'coupon' ? t('Code') : kind === 'ticket' ? t('Ticket number') : t('Card number')}
                inputMode="text"
                spellCheck={false}
                value={draft.number}
                onChange={number => {
                  // A Google Wallet link pasted here fills the card instead.
                  const google = readGoogleWalletLink(number);
                  if (google) takeGoogle(google);
                  else set({ number, format: draft.format === 'code128' && number.trim() ? guessFormat(number.trim()) : draft.format });
                }}
                field={form.field('number')}
                optional
                help={kind === 'ticket' ? t('What the barcode holds, as printed under it. Without it, keep the ticket’s picture or PDF to show at the gate.') : t('Type it as written under the barcode, add the card’s picture, or paste a Google Wallet link.')}
              />
              <SelectField label={t('Barcode')} value={draft.format} options={[...BARCODE_FORMATS.map(format => ({ value: format, label: formatName(format) })), { value: 'none' as const, label: t('No barcode') }]} onChange={format => set({ format })} />
            </div>
            <fieldset className={styles.fields}>
              <legend className="t-label">{t('Colour')}</legend>
              <LabelColorPicker value={draft.color && isLineColor(draft.color) ? draft.color : 'grey'} onChange={color => set({ color })} label={t('Colour')} />
            </fieldset>
          </>
        ) : null}

        {identity || kind === 'emergency' ? (
          <div className={styles.pair}>
            <TextField label={t('Name on it')} value={draft.holder} onChange={holder => set({ holder })} optional autoComplete="off" />
            <SelectField label={t('For')} value={draft.person} options={[{ value: '', label: t('You') }, ...people]} onChange={person => set({ person })} />
          </div>
        ) : null}
        {identity ? (
          <>
            <div className={styles.pair}>
              <TextField label={t('Number [paper]')} spellCheck={false} value={draft.number} onChange={number => set({ number })} optional autoComplete="off" />
              <TextField label={t('Nationality')} placeholder={t('Three letters: FRA…')} value={draft.nationality} onChange={nationality => set({ nationality })} optional maxLength={3} autoCapitalize="characters" />
            </div>
            <div className={styles.pair}>
              <TextField label={t('Issued on')} type="date" value={draft.issuedOn} onChange={issuedOn => set({ issuedOn })} optional />
              <TextField label={t('Born on')} type="date" value={draft.birthDate} onChange={birthDate => set({ birthDate })} optional />
            </div>
          </>
        ) : null}

        {kind === 'giftCard' ? (
          <div className={styles.pair}>
            <TextField label={t('Balance')} inputMode="decimal" value={draft.amount} onChange={amount => set({ amount })} optional />
            <SelectField label={t('Currency')} value={draft.currency} options={['EUR', 'CHF', 'GBP', 'USD', 'CAD'].map(code => ({ value: code, label: code }))} onChange={currency => set({ currency })} />
          </div>
        ) : null}
        {kind === 'giftCard' || kind === 'coupon' ? <TextField label={t('PIN')} help={t('Shown on the card when it is open, never on its tile.')} value={draft.pin} onChange={pin => set({ pin })} optional maxLength={100} autoComplete="off" spellCheck={false} /> : null}
        {kind === 'card' ? (
          <>
            <div className={styles.pair}>
              <TextField label={t('Points')} inputMode="decimal" value={draft.points} onChange={points => set({ points })} field={form.field('points')} optional />
              <TextField label={t('Status [loyalty]')} placeholder={t('Gold, Premium member…')} value={draft.level} onChange={level => set({ level })} optional maxLength={100} />
            </div>
            <div className={styles.checkRow}>
              <Checkbox checked={draft.tap} onToggle={() => set({ tap: !draft.tap })} label={t('Opens a door by tapping')} />
              <span className="t-body">
                {t('Opens a door by tapping')}
                <span className="t-meta">{t('A badge that a reader reads by NFC, as some gyms’ turnstiles do. No app but the issuer’s can answer such a reader: Wallet keeps the card to remind you to bring the plastic one.')}</span>
              </span>
            </div>
          </>
        ) : null}

        {kind !== 'emergency' && kind !== 'ticket' ? (
          <div className={styles.pair}>
            {kind === 'document' ? <TextField label={t('Date of the document')} type="date" value={draft.docDate} onChange={docDate => set({ docDate })} optional /> : null}
            <TextField
              label={kind === 'document' ? t('Ends on') : t('Valid until')}
              help={kind === 'document' ? t('A contract’s end, a warranty’s: a reminder comes a month before.') : undefined}
              type="date"
              value={draft.expiresOn}
              onChange={expiresOn => set({ expiresOn })}
              optional
            />
          </div>
        ) : null}

        {kind === 'document' ? (
          <div className={styles.pair}>
            <SelectField
              label={t('Keep it')}
              value={draft.keep}
              options={[
                { value: 'rule' as const, label: t('As long as France asks') },
                { value: 'forever' as const, label: t('For good') },
                { value: 'date' as const, label: t('Until a date') },
              ]}
              onChange={keep => set({ keep })}
            />
            {draft.keep === 'date' ? <TextField label={t('Keep until')} type="date" value={draft.keepUntil} onChange={keepUntil => set({ keepUntil })} /> : <TextField label={t('Labels')} placeholder={t('Flat, car…')} value={draft.labels} onChange={labels => set({ labels })} optional />}
          </div>
        ) : null}

        <TextField
          label={kind === 'emergency' ? t('What to know') : t('Notes')}
          placeholder={kind === 'emergency' ? t('Blood type, allergies, treatments, people to call…') : undefined}
          multiline
          value={draft.notes}
          onChange={notes => set({ notes })}
          optional={kind !== 'emergency'}
        />
      </div>

      <Layer open={consent} onDismiss={() => setConsent(false)} label={t('Fill in with Claude')} role="alertdialog">
        {consent ? (
          <DialogFrame
            title={t('Fill in with Claude')}
            onClose={() => setConsent(false)}
            foot={
              <>
                <Button kind="text" onClick={() => setConsent(false)}>
                  {t('Cancel')}
                </Button>
                <Button icon="sparkle" onClick={() => void fill()}>
                  {t('Send to Claude')}
                </Button>
              </>
            }
          >
            <p className={`${styles.consent} t-body`}>
              {t('Its pictures are opened on this device and sent once, through your server, to Claude, which reads its fields. Your server keeps nothing of them; Anthropic’s own policy applies to what it receives. Everything else in your wallet stays sealed.')}
            </p>
          </DialogFrame>
        ) : null}
      </Layer>
      {unsaved.dialog}
    </DialogFrame>
  );
}

/** A new item's form, or an item's; locked meanwhile, it asks to unlock first. */
export function ItemEditor({ id, kind, closing, under, onClose }: { id: string | null; kind: ItemKind | null; closing: boolean; under: string; onClose: () => void }) {
  const titleId = useId();
  const item = useWalletStore(state => (id ? state.items[id] : undefined));
  const [kept, setKept] = useState(item);
  if (item && item !== kept) setKept(item);
  const shown = item ?? (closing ? kept : undefined);
  const status = useVaultStatus();
  const tierOpen = !kind || status === 'open' || (status === 'cards' && tierOfKind(kind) === 'cards');
  if (id && shown && !shown.locked && shown.deletedAt === null) {
    return (
      <Layer open={!closing} onDismiss={onClose} routed full labelledBy={titleId}>
        <EditorForm kind={shown.kind} item={shown} closing={closing} under={under} onClose={onClose} />
      </Layer>
    );
  }
  if (!id && kind && tierOpen) {
    return (
      <Layer open={!closing} onDismiss={onClose} routed full labelledBy={titleId}>
        <EditorForm kind={kind} item={null} closing={closing} under={under} onClose={onClose} />
      </Layer>
    );
  }
  return (
    <Layer open={!closing} onDismiss={onClose} routed labelledBy={titleId}>
      <DialogFrame title={id && !shown ? t('Not found') : t('Locked')} titleId={titleId} onClose={onClose}>
        {id && !shown ? <p className="t-body">{t('This card or paper is no longer in your wallet.')}</p> : <UnlockPanel what={t('Unlock the vault to add or change what it holds.')} />}
      </DialogFrame>
    </Layer>
  );
}
