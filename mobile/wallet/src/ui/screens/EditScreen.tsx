/**
 * A card's or a paper's form, a page of its own. What it asks follows the kind: a card's shop, number,
 * barcode format and colour; a gift card's balance; a paper's type (changed in place: an identity card
 * found to be a residence permit), holder, number, dates and whom it concerns; a document's type, issuer, date, end and how long to keep it. Its two sides (or its pages)
 * come from the camera, the photos or a PDF, sealed as they come in. Days are typed as written on the
 * paper (« 12/03/2031 »). A card can be filled from a Google Wallet link, pasted from the clipboard
 * or into its number (`services/googleWallet`): the number, and the name and barcode when the link
 * carries them. Leaving with changes asks first.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, StyleSheet, View } from 'react-native';

import { getLocale, t } from '@unlease/core/i18n';
import { isLineColor } from '@unlease/design/colors';
import type { GlyphName } from '@unlease/design/glyphs';
import { contactName } from '@unlease/contacts/services/names';
import { BARCODE_FORMATS, barcodeProblem, guessFormat, type BarcodeFormat } from '@unlease/wallet/models/barcode';
import { DOCUMENT_TYPES, type DocumentType } from '@unlease/wallet/models/documentTypes';
import { CARD_KINDS, EMPTY_DETAILS, EMPTY_TICKET, IDENTITY_KINDS, ITEM_LIMITS, TICKET_MODES, tierOfKind, type FileRole, type ItemDetails, type ItemKind, type TicketMode, type WalletFile, type WalletItem } from '@unlease/wallet/models/item';
import { deviceZone, readClock, today as todayOf } from '@unlease/calendar/services/time';
import { readDay, typedDay } from '@unlease/wallet/services/days';
import { readGoogleWalletLink, type GoogleWalletCard } from '@unlease/wallet/services/googleWallet';
import { joinWhen, splitWhen } from '@unlease/wallet/services/passes';
import { barcodeProblemWords, documentTypeGlyph, documentTypeName, formatName, kindName, KIND_GLYPHS, pointsTyped, readPoints, routeWords, ticketModeName, TICKET_GLYPHS } from '@unlease/wallet/services/words';
import { addItem, deleteItem, itemKey, prepareItem, updateItem } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { useVaultStatus } from '@app/store/vault';
import { pickForItem, pickPass, type PickSource } from '@app/pick';
import { dropShared, PASS_MIME, readSharedPass, sealShared, type Shared } from '@app/intake';
import { readWithClaude } from '@app/read';
import { useServerFeature } from '@shared/app/hooks/useServerFeature';
import type { ReadTicket } from '@unlease/wallet/sync/routes';
import type { PassImport } from '@unlease/wallet/services/pkpass';
import { dropPicked } from '@app/files';
import { showSnack } from '@shared/app/store/uiStore';
import { readClipboard } from '@shared/platform/clipboard';
import { AppText, Button, Dialog, EdgeScrollView, FormFoot, Ground, Icon, IconButton, LineColorPicker, ListRow, Organic, PickerField, Sheet, SheetScroll, Tappable, TextField, TopBar, useUnsaved } from '@shared/ui/components';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import { SwitchRow } from '@shared/ui/features/appearance/SwitchRow';

import { useOpenedFile } from '../features/FileView';
import { LockPanel } from '../features/vault/LockPanel';
import type { ScreenProps } from '../navigation/types';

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
    issuedOn: typedDay(d.issuedOn),
    expiresOn: typedDay(d.expiresOn),
    birthDate: typedDay(d.birthDate),
    nationality: d.nationality,
    person: d.personContactId ?? '',
    amount: d.balance ? String(d.balance.amount) : '',
    currency: d.balance?.currency ?? 'EUR',
    docType: d.docType ?? 'other',
    docDate: typedDay(d.docDate),
    keep: d.keepUntil === 'forever' ? 'forever' : d.keepUntil ? 'date' : 'rule',
    keepUntil: d.keepUntil && d.keepUntil !== 'forever' ? typedDay(d.keepUntil) : '',
    labels: d.labels.join(', '),
    notes: item?.notes ?? '',
    files: d.files,
    pin: d.pin,
    points: pointsTyped(d.points),
    level: d.level,
    tap: d.tap,
    offer: d.offer,
    mode: ticket.mode,
    startDay: typedDay(start.day),
    startClock: start.clock ?? '',
    endDay: typedDay(end.day),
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

/** Points typed: dated today when they changed, else as they were read. */
function pointsOf(kind: ItemKind, draft: Draft, base: ItemDetails): Pick<ItemDetails, 'points' | 'pointsOn'> {
  const points = kind === 'card' ? readPoints(draft.points) : null;
  if (points === null) return { points: null, pointsOn: null };
  return { points, pointsOn: points === base.points ? base.pointsOn : todayOf(Date.now()) };
}

function ticketOf(draft: Draft, base: ItemDetails): ItemDetails['ticket'] {
  const clock = (typed: string): string | null => (typed.trim() ? readClock(typed) : null);
  const startDay = readDay(draft.startDay);
  const start = joinWhen(startDay, clock(draft.startClock));
  const end = joinWhen(readDay(draft.endDay) ?? (draft.endClock.trim() ? startDay : null), clock(draft.endClock));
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

function detailsOf(kind: ItemKind, draft: Draft, base: ItemDetails): ItemDetails {
  const cards = tierOfKind(kind) === 'cards';
  const number = draft.number.trim();
  const amount = Number(draft.amount.replace(',', '.'));
  return {
    ...base,
    issuer: draft.issuer.trim(),
    holder: draft.holder.trim(),
    number: !cards || draft.format === 'none' ? number : '',
    barcode: cards && draft.format !== 'none' && number ? { format: draft.format, value: number } : null,
    color: cards ? draft.color : null,
    issuedOn: readDay(draft.issuedOn),
    expiresOn: readDay(draft.expiresOn),
    birthDate: readDay(draft.birthDate, true),
    nationality: draft.nationality.trim().toUpperCase().slice(0, 3),
    personContactId: draft.person || null,
    balance: kind === 'giftCard' && draft.amount.trim() && Number.isFinite(amount) ? { amount, currency: draft.currency } : null,
    docType: kind === 'document' ? draft.docType : null,
    docDate: kind === 'document' ? readDay(draft.docDate) : null,
    keepUntil: kind !== 'document' ? null : draft.keep === 'forever' ? 'forever' : draft.keep === 'date' ? readDay(draft.keepUntil) : null,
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

/** A ticket's fields as Claude read them, over what is typed only where nothing is (days as the form types them). */
function ticketFromRead(current: Draft, read: ReadTicket): Partial<Draft> {
  const start = splitWhen(read.start ?? '');
  const end = splitWhen(read.end ?? '');
  return {
    mode: read.mode,
    startDay: current.startDay || typedDay(start.day),
    startClock: current.startClock || (start.clock ?? ''),
    endDay: current.endDay || (end.day && end.day !== start.day ? typedDay(end.day) : ''),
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

const clockProblem = (typed: string): string | null => (typed.trim() && !readClock(typed) ? t('Type an hour: 14:30.') : null);

const dayProblem = (typed: string, past = false): string | null => (typed.trim() && !readDay(typed, past) ? t('Type the day as written: 12/03/2031.') : null);

const ROLE_WORDS: Readonly<Record<FileRole, string>> = { front: 'Front [side]', back: 'Back [side]', page: 'Page', photo: 'Photo' };

function Thumb({ itemId, file, index, onRemove }: { itemId: string | null; file: WalletFile; index: number; onRemove: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const uri = useOpenedFile(itemId ?? '', file);
  return (
    <View style={styles.thumb}>
      <Organic outline="card" style={[styles.thumbFrame, { backgroundColor: theme.color.paperHigh }]}>
        {file.mime === 'application/pdf' ? <Icon name="pdf" size={28} color={theme.color.inkMuted} /> : uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <Icon name="image" size={24} color={theme.color.inkMuted} />}
      </Organic>
      <AppText variant="labelSmall">{file.role === 'page' ? `${t('Page')} ${index + 1}` : t(ROLE_WORDS[file.role])}</AppText>
      <IconButton icon="close" size={18} label={t('Remove')} onPress={onRemove} style={styles.thumbRemove} />
    </View>
  );
}

interface Choice<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly icon?: GlyphName;
}

function ChoiceSheet<T extends string>({ title, choices, value, visible, onChoose, onDismiss }: { title: string; choices: readonly Choice<T>[]; value: T; visible: boolean; onChoose: (value: T) => void; onDismiss: () => void }) {
  const theme = useTheme();
  return (
    <Sheet visible={visible} onDismiss={onDismiss} title={title}>
      <SheetScroll>
        {choices.map(choice => (
          <ListRow
            key={choice.value}
            title={choice.label}
            icon={choice.icon}
            trailing={choice.value === value ? <Icon name="check" size={22} color={theme.color.focus} /> : undefined}
            accessibilityRole="radio"
            accessibilityState={{ checked: choice.value === value }}
            onPress={() => {
              onChoose(choice.value);
              onDismiss();
            }}
          />
        ))}
      </SheetScroll>
    </Sheet>
  );
}

function EditForm({ kind: startKind, item, shared, onDone }: { kind: ItemKind; item: WalletItem | null; shared?: Shared; onDone: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [kind, setKind] = useState<ItemKind>(startKind);
  const [draft, setDraft] = useState<Draft>(() => draftOf(startKind, item));
  const [prepared] = useState(() => (item ? null : prepareItem(startKind)));
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [sent, setSent] = useState(false);
  const [sheet, setSheet] = useState<'kind' | 'cardKind' | 'mode' | 'format' | 'docType' | 'person' | 'keep' | 'currency' | 'source' | null>(null);
  const [role, setRole] = useState<FileRole>('front');
  const [consent, setConsent] = useState(false);
  const [reading, setReading] = useState(false);
  const claude = useServerFeature('claude');
  const contacts = useLibraryStore(s => s.contacts);
  const cards = tierOfKind(kind) === 'cards';
  const identity = !cards && kind !== 'document';
  const set = (patch: Partial<Draft>): void => setDraft(current => ({ ...current, ...patch }));
  const initial = useMemo(() => draftOf(startKind, item), [startKind, item]);
  const dirty = kind !== startKind || JSON.stringify(initial) !== JSON.stringify(draft);
  const unsaved = useUnsaved(dirty);
  const itemId = item?.id ?? prepared?.id ?? null;

  const numberProblem = cards && draft.format !== 'none' && draft.number.trim() ? barcodeProblem(draft.format, draft.number.trim()) : null;
  const problems = {
    title: (kind === 'card' || kind === 'giftCard' || kind === 'coupon' || kind === 'document') && !draft.title.trim() ? (kind === 'document' ? t('Name the document.') : t('Name the shop or the card.')) : null,
    points: kind === 'card' && draft.points.trim() && readPoints(draft.points) === null ? t('Type a number of points.') : null,
    startDay: kind === 'ticket' ? dayProblem(draft.startDay) : null,
    endDay: kind === 'ticket' ? dayProblem(draft.endDay) : null,
    startClock: kind === 'ticket' ? clockProblem(draft.startClock) : null,
    endClock: kind === 'ticket' ? clockProblem(draft.endClock) : null,
    number: numberProblem && draft.format !== 'none' ? barcodeProblemWords(numberProblem, draft.format) : null,
    issuedOn: dayProblem(draft.issuedOn),
    expiresOn: dayProblem(draft.expiresOn),
    birthDate: dayProblem(draft.birthDate, true),
    docDate: dayProblem(draft.docDate),
    keepUntil: draft.keep === 'date' ? dayProblem(draft.keepUntil) : null,
  };
  const shown = (name: keyof typeof problems): string | null => (sent ? problems[name] : null);

  // A card from Google Wallet: what its link gives, over what is typed only where it says something.
  const takeGoogle = (card: GoogleWalletCard): void => {
    if (!item && card.kind !== kind) setKind(card.kind);
    const number = card.number || draft.number;
    const title = draft.title.trim() || card.title;
    setDraft(current => ({ ...current, title, number, format: card.barcode?.format ?? (card.number ? guessFormat(card.number) : current.format) }));
    if (!card.number) showSnack(t('This Google Wallet link holds no card number: type it from the card.'), undefined, { tone: 'warning' });
    else if (!title) showSnack(t('Number taken from Google Wallet. Name the shop, and check the barcode’s type against the card.'), undefined, { tone: 'success' });
    else showSnack(t('Card filled from Google Wallet. Check the barcode against the card.'), undefined, { tone: 'success' });
  };
  const pasteGoogle = async (): Promise<void> => {
    const card = readGoogleWalletLink(await readClipboard());
    if (card) takeGoogle(card);
    else showSnack(t('No Google Wallet link copied. In Google Wallet, open the card, share it, then copy the link.'), undefined, { tone: 'warning' });
  };

  // An Apple Wallet pass: the form filled from it, the pictures already added kept.
  const importPass = async (): Promise<void> => {
    const outcome = await pickPass();
    if (outcome.status === 'error') showSnack(outcome.message, undefined, { tone: 'error' });
    if (outcome.status === 'ok') fillFromPass(outcome.pass);
  };
  const fillFromPass = (pass: PassImport): void => {
    setKind(pass.kind);
    const filled = draftOf(pass.kind, { title: pass.title, notes: pass.notes, details: { ...EMPTY_DETAILS, ...pass.details } } as WalletItem);
    setDraft(current => ({ ...filled, files: current.files }));
    showSnack(t('Filled from the pass. Check it against the original before saving.'), undefined, { tone: 'success' });
  };

  // Handed by another app: a pass fills the form, pictures and a PDF become its sides, once.
  const took = useRef(false);
  useEffect(() => {
    if (!shared || item || took.current) return;
    took.current = true;
    if (shared.mime === PASS_MIME) {
      void readSharedPass(shared).then(pass => pass && fillFromPass(pass));
      return;
    }
    if (!prepared) {
      dropShared(shared);
      return;
    }
    void sealShared(prepared.key, shared, startKind, kindName(startKind)).then(files => {
      setPicked(current => [...current, ...files.map(file => file.id)]);
      setDraft(current => ({ ...current, files: [...current.files, ...files].slice(0, ITEM_LIMITS.files) }));
    });
    // Once, as the form opens with what was handed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // « Remplir avec Claude »: on the person's say, after saying what is sent; only empty fields are filled.
  const fill = async (): Promise<void> => {
    setConsent(false);
    const key = keyOf();
    if (!key) return;
    setReading(true);
    try {
      const read = await readWithClaude(key, draft.files, kind);
      if (!read) {
        showSnack(t('Add a picture of it first.'), undefined, { tone: 'error' });
        return;
      }
      setDraft(current => ({
        ...current,
        title: current.title || read.title || '',
        issuer: current.issuer || read.issuer || '',
        holder: current.holder || read.holder || '',
        issuedOn: current.issuedOn || typedDay(read.issuedOn),
        expiresOn: current.expiresOn || typedDay(read.expiresOn),
        birthDate: current.birthDate || typedDay(read.birthDate),
        docType: kind === 'document' && current.docType === 'other' && read.docType ? read.docType : current.docType,
        docDate: current.docDate || typedDay(read.docDate),
        amount: current.amount || (read.amount !== null ? String(read.amount) : ''),
        notes: current.notes || (cards ? '' : read.summary || ''),
        offer: current.offer || read.offer || '',
        points: current.points || (read.points !== null ? pointsTyped(read.points) : ''),
        ...(read.ticket ? ticketFromRead(current, read.ticket) : {}),
        number: current.number || read.number || read.ticket?.code || '',
      }));
      showSnack(t('Filled in by Claude: check each field against the paper.'), undefined, { tone: 'success' });
    } catch {
      showSnack(t('Claude couldn’t read it this time.'), undefined, { tone: 'error' });
    } finally {
      if (!prepared) key.fill(0);
      setReading(false);
    }
  };

  const keyOf = (): Uint8Array | null => (prepared ? prepared.key : item ? itemKey(item.id) : null);

  const take = async (source: PickSource): Promise<void> => {
    const key = keyOf();
    if (!key) return;
    try {
      const outcome = await pickForItem(key, source, role, item?.title || draft.title.trim() || kindName(kind), role === 'page' ? 10 : 1);
      if (outcome.status === 'error') showSnack(outcome.message, undefined, { tone: 'error' });
      if (outcome.status !== 'ok') return;
      setPicked(current => [...current, ...outcome.files.map(file => file.id)]);
      setDraft(current => {
        const others = role === 'page' || role === 'photo' ? current.files : current.files.filter(file => file.role !== role);
        return { ...current, files: [...others, ...outcome.files].slice(0, ITEM_LIMITS.files) };
      });
    } finally {
      if (!prepared) key.fill(0);
    }
  };

  const save = (): void => {
    setSent(true);
    if (Object.values(problems).some(Boolean)) return;
    const details = detailsOf(kind, draft, item?.details ?? EMPTY_DETAILS);
    const ticket = details.ticket;
    const title = draft.title.trim() || (kind === 'emergency' ? t('In case of emergency') : ticket ? routeWords(ticket) || ticketModeName(ticket.mode) : kindName(kind));
    if (item) updateItem(item.id, { title, details, notes: draft.notes, ...(item.kind !== kind ? { kind } : {}) });
    else if (prepared) addItem(prepared, { kind, title, details, notes: draft.notes, text: '' });
    const kept = new Set(details.files.map(file => file.id));
    dropPicked(picked.filter(id => !kept.has(id)));
    unsaved.saved();
    onDone();
  };

  const cancel = (): void => {
    dropPicked(picked);
    onDone();
  };

  const remove = (): void => {
    if (!item) return;
    const undo = deleteItem(item.id);
    unsaved.saved();
    onDone();
    showSnack(t('{name} deleted', { name: item.title || kindName(kind) }), { label: t('Undo'), run: undo });
  };

  const people: Choice<string>[] = [
    { value: '', label: t('You') },
    ...Object.values(contacts)
      .filter(contact => contact.deletedAt === null)
      .map(contact => ({ value: contact.id, label: contactName(contact) }))
      .sort((a, b) => a.label.localeCompare(b.label, getLocale())),
  ];
  const personName = people.find(choice => choice.value === draft.person)?.label ?? t('You');
  const sides: FileRole[] = kind === 'document' ? ['page'] : kind === 'emergency' ? [] : ['front', 'back'];
  const keepChoices: Choice<Draft['keep']>[] = [
    { value: 'rule', label: t('As long as France asks') },
    { value: 'forever', label: t('For good') },
    { value: 'date', label: t('Until a date') },
  ];

  return (
    <>
      <TopBar title={item ? t('Edit {name}', { name: item.title || kindName(kind) }) : kindName(kind)} onBack={unsaved.guard(cancel)} closes />
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <EdgeScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {!item && cards ? (
            <View style={styles.imports}>
              {kind === 'card' || kind === 'giftCard' ? <Button kind="tonal" icon="link" label={t('Paste a Google Wallet link')} onPress={() => void pasteGoogle()} /> : null}
              <Button kind="tonal" icon="ticket" label={t('Import a .pkpass')} onPress={() => void importPass()} />
            </View>
          ) : null}
          {sides.length > 0 ? (
            <View style={styles.files}>
              {draft.files.map((file, index) => (
                <Thumb key={file.id} itemId={itemId} file={file} index={index} onRemove={() => set({ files: draft.files.filter(each => each.id !== file.id) })} />
              ))}
              {sides.map(side =>
                side === 'page' || !draft.files.some(file => file.role === side) ? (
                  <Tappable
                    key={side}
                    outline="card"
                    style={[styles.addFile, { borderColor: theme.color.dashed }]}
                    onPress={() => {
                      setRole(side);
                      setSheet('source');
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={side === 'page' ? t('Add pages') : t(ROLE_WORDS[side])}>
                    <Icon name={side === 'page' ? 'scan' : 'camera'} size={24} color={theme.color.link} />
                    <AppText variant="label" color={theme.color.link}>
                      {side === 'page' ? t('Add pages') : t(ROLE_WORDS[side])}
                    </AppText>
                  </Tappable>
                ) : null,
              )}
            </View>
          ) : null}

          {claude && draft.files.some(file => file.mime.startsWith('image/')) ? <Button kind="text" icon="sparkle" label={t('Fill in with Claude')} busy={reading} onPress={() => setConsent(true)} style={styles.claude} /> : null}

          {identity ? <PickerField label={t('Type')} value={kindName(kind)} icon={KIND_GLYPHS[kind]} onPress={() => setSheet('kind')} /> : null}
          {cards && !item ? <PickerField label={t('Type')} value={kindName(kind)} icon={KIND_GLYPHS[kind]} onPress={() => setSheet('cardKind')} /> : null}
          {kind === 'ticket' ? <PickerField label={t('Travel by')} value={ticketModeName(draft.mode)} icon={TICKET_GLYPHS[draft.mode]} onPress={() => setSheet('mode')} /> : null}

          <TextField
            label={kind === 'card' || kind === 'giftCard' || kind === 'coupon' ? t('Shop or card') : identity ? t('Name in the wallet') : t('Name')}
            placeholder={kind === 'document' ? t('Tax notice 2026, flat lease…') : kind === 'card' ? t('Bakery, library, gym…') : kind === 'ticket' ? t('Paris → Lyon, a concert…') : kindName(kind)}
            value={draft.title}
            onChangeText={title => set({ title })}
            error={shown('title')}
            optional={!(kind === 'card' || kind === 'giftCard' || kind === 'coupon' || kind === 'document')}
            maxLength={200}
          />

          {kind === 'document' ? (
            <>
              <PickerField label={t('Type')} value={documentTypeName(draft.docType)} icon={KIND_GLYPHS.document} onPress={() => setSheet('docType')} />
              <TextField label={t('Issued by')} placeholder={t('Tax office, insurer, landlord…')} value={draft.issuer} onChangeText={issuer => set({ issuer })} optional />
            </>
          ) : null}

          {kind === 'coupon' ? <TextField label={t('Offer')} placeholder={t('−20 % on everything, a free coffee…')} value={draft.offer} onChangeText={offer => set({ offer })} optional maxLength={400} /> : null}

          {kind === 'ticket' ? (
            <>
              {draft.mode === 'event' || draft.mode === 'other' ? (
                <TextField label={t('Venue')} value={draft.venue} onChangeText={venue => set({ venue })} optional maxLength={200} />
              ) : (
                <View style={styles.pair}>
                  <View style={styles.half}>
                    <TextField label={t('From')} value={draft.from} onChangeText={from => set({ from })} optional maxLength={200} />
                  </View>
                  <View style={styles.half}>
                    <TextField label={t('To')} value={draft.to} onChangeText={to => set({ to })} optional maxLength={200} />
                  </View>
                </View>
              )}
              <View style={styles.pair}>
                <View style={styles.half}>
                  <TextField label={draft.mode === 'event' || draft.mode === 'other' ? t('Day') : t('Leaves on')} placeholder={t('DD/MM/YYYY')} keyboardType="numbers-and-punctuation" value={draft.startDay} onChangeText={startDay => set({ startDay })} error={shown('startDay')} optional />
                </View>
                <View style={styles.half}>
                  <TextField label={t('Time [of day]')} placeholder="14:30" keyboardType="numbers-and-punctuation" value={draft.startClock} onChangeText={startClock => set({ startClock })} error={shown('startClock')} optional />
                </View>
              </View>
              <View style={styles.pair}>
                <View style={styles.half}>
                  <TextField label={draft.mode === 'event' || draft.mode === 'other' ? t('Ends on') : t('Arrives on')} placeholder={t('DD/MM/YYYY')} keyboardType="numbers-and-punctuation" value={draft.endDay} onChangeText={endDay => set({ endDay })} error={shown('endDay')} optional />
                </View>
                <View style={styles.half}>
                  <TextField label={t('Time [of day]')} placeholder="16:32" keyboardType="numbers-and-punctuation" value={draft.endClock} onChangeText={endClock => set({ endClock })} error={shown('endClock')} optional />
                </View>
              </View>
              <View style={styles.pair}>
                <View style={styles.half}>
                  <TextField label={t('Seat')} placeholder={draft.mode === 'train' ? t('Carriage 12, seat 64') : draft.mode === 'flight' ? '14C' : undefined} value={draft.seat} onChangeText={seat => set({ seat })} optional maxLength={200} />
                </View>
                <View style={styles.half}>
                  <TextField label={draft.mode === 'flight' ? t('Gate') : draft.mode === 'train' ? t('Platform') : t('Entrance')} value={draft.gate} onChangeText={gate => set({ gate })} optional maxLength={100} />
                </View>
              </View>
              {draft.mode === 'event' || draft.mode === 'other' ? null : (
                <TextField label={draft.mode === 'flight' ? t('Flight') : t('Train or line')} placeholder={draft.mode === 'flight' ? 'AF 1234' : draft.mode === 'train' ? 'TGV 6611' : undefined} value={draft.service} onChangeText={service => set({ service })} optional maxLength={100} autoCapitalize="characters" />
              )}
              <TextField label={t('Booking reference')} help={t('Tickets with the same reference are shown together.')} value={draft.reference} onChangeText={reference => set({ reference })} optional maxLength={100} autoCapitalize="characters" autoCorrect={false} />
              <TextField label={t('Passenger or holder')} value={draft.holder} onChangeText={holder => set({ holder })} optional autoCorrect={false} />
              <TextField label={t('Sold by')} placeholder={t('SNCF, Air France, Ticketmaster…')} value={draft.issuer} onChangeText={issuer => set({ issuer })} optional />
            </>
          ) : null}

          {cards && kind !== 'emergency' ? (
            <>
              <TextField
                label={kind === 'coupon' ? t('Code') : kind === 'ticket' ? t('Ticket number') : t('Card number')}
                value={draft.number}
                onChangeText={number => {
                  // A Google Wallet link pasted here fills the card instead.
                  const google = readGoogleWalletLink(number);
                  if (google) takeGoogle(google);
                  else set({ number, format: draft.format === 'code128' && number.trim() ? guessFormat(number.trim()) : draft.format });
                }}
                autoCapitalize="characters"
                autoCorrect={false}
                error={shown('number')}
                optional
                help={kind === 'ticket' ? t('What the barcode holds, as printed under it. Without it, keep the ticket’s picture or PDF to show at the gate.') : t('Type it as written under the barcode, add the card’s picture, or paste a Google Wallet link.')}
              />
              <PickerField label={t('Barcode')} value={draft.format === 'none' ? t('No barcode') : formatName(draft.format)} icon="barcode" onPress={() => setSheet('format')} />
              <View style={styles.colour}>
                <AppText variant="metaStrong" style={styles.colourLabel}>
                  {t('Colour')}
                </AppText>
                <LineColorPicker value={draft.color && isLineColor(draft.color) ? draft.color : 'grey'} onChange={color => set({ color })} flush accessibilityLabel={t('Colour')} />
              </View>
            </>
          ) : null}

          {identity || kind === 'emergency' ? (
            <>
              <TextField label={t('Name on it')} value={draft.holder} onChangeText={holder => set({ holder })} optional autoCorrect={false} />
              <PickerField label={t('For')} value={personName} icon="person" onPress={() => setSheet('person')} />
            </>
          ) : null}
          {identity ? (
            <>
              <TextField label={t('Number [paper]')} value={draft.number} onChangeText={number => set({ number })} optional autoCapitalize="characters" autoCorrect={false} />
              <View style={styles.pair}>
                <View style={styles.half}>
                  <TextField label={t('Issued on')} placeholder={t('DD/MM/YYYY')} keyboardType="numbers-and-punctuation" value={draft.issuedOn} onChangeText={issuedOn => set({ issuedOn })} error={shown('issuedOn')} optional />
                </View>
                <View style={styles.half}>
                  <TextField label={t('Born on')} placeholder={t('DD/MM/YYYY')} keyboardType="numbers-and-punctuation" value={draft.birthDate} onChangeText={birthDate => set({ birthDate })} error={shown('birthDate')} optional />
                </View>
              </View>
              <TextField label={t('Nationality')} placeholder={t('Three letters: FRA…')} value={draft.nationality} onChangeText={nationality => set({ nationality })} optional maxLength={3} autoCapitalize="characters" />
            </>
          ) : null}

          {kind === 'giftCard' ? (
            <View style={styles.pair}>
              <View style={styles.half}>
                <TextField label={t('Balance')} keyboardType="decimal-pad" value={draft.amount} onChangeText={amount => set({ amount })} optional />
              </View>
              <View style={styles.half}>
                <PickerField label={t('Currency')} value={draft.currency} onPress={() => setSheet('currency')} />
              </View>
            </View>
          ) : null}

          {kind === 'giftCard' || kind === 'coupon' ? <TextField label={t('PIN')} help={t('Shown on the card when it is open, never on its tile.')} value={draft.pin} onChangeText={pin => set({ pin })} optional maxLength={100} autoCorrect={false} /> : null}
          {kind === 'card' ? (
            <>
              <View style={styles.pair}>
                <View style={styles.half}>
                  <TextField label={t('Points')} keyboardType="decimal-pad" value={draft.points} onChangeText={points => set({ points })} error={shown('points')} optional />
                </View>
                <View style={styles.half}>
                  <TextField label={t('Status [loyalty]')} placeholder={t('Gold, Premium member…')} value={draft.level} onChangeText={level => set({ level })} optional maxLength={100} />
                </View>
              </View>
              <SwitchRow icon="card" title={t('Opens a door by tapping')} supporting={t('A badge that a reader reads by NFC, as some gyms’ turnstiles do. No app but the issuer’s can answer such a reader: Wallet keeps the card to remind you to bring the plastic one.')} value={draft.tap} onChange={tap => set({ tap })} />
            </>
          ) : null}

          {kind !== 'emergency' && kind !== 'ticket' ? (
            <View style={styles.pair}>
              {kind === 'document' ? (
                <View style={styles.half}>
                  <TextField label={t('Date of the document')} placeholder={t('DD/MM/YYYY')} keyboardType="numbers-and-punctuation" value={draft.docDate} onChangeText={docDate => set({ docDate })} error={shown('docDate')} optional />
                </View>
              ) : null}
              {/* A TextField's style is its input's: the box around it takes the row's share. */}
              <View style={styles.half}>
                <TextField
                  label={kind === 'document' ? t('Ends on') : t('Valid until')}
                  placeholder={t('DD/MM/YYYY')}
                  keyboardType="numbers-and-punctuation"
                  value={draft.expiresOn}
                  onChangeText={expiresOn => set({ expiresOn })}
                  error={shown('expiresOn')}
                  optional
                />
              </View>
            </View>
          ) : null}

          {kind === 'document' ? (
            <>
              <PickerField label={t('Keep it')} value={keepChoices.find(choice => choice.value === draft.keep)!.label} icon="archive" onPress={() => setSheet('keep')} />
              {draft.keep === 'date' ? <TextField label={t('Keep until')} placeholder={t('DD/MM/YYYY')} keyboardType="numbers-and-punctuation" value={draft.keepUntil} onChangeText={keepUntil => set({ keepUntil })} error={shown('keepUntil')} /> : null}
              <TextField label={t('Labels')} placeholder={t('Flat, car…')} value={draft.labels} onChangeText={labels => set({ labels })} optional />
            </>
          ) : null}

          <TextField
            label={kind === 'emergency' ? t('What to know') : t('Notes')}
            placeholder={kind === 'emergency' ? t('Blood type, allergies, treatments, people to call…') : undefined}
            multiline
            value={draft.notes}
            onChangeText={notes => set({ notes })}
            optional={kind !== 'emergency'}
          />
          {item ? <Button kind="dangerText" icon="trash" label={t('Delete')} onPress={remove} style={styles.delete} /> : null}
        </EdgeScrollView>
        <FormFoot screen>
          <Button kind="text" label={t('Cancel')} onPress={unsaved.guard(cancel)} />
          <Button icon="check" label={t('Save')} onPress={save} />
        </FormFoot>
      </KeyboardAvoidingView>

      <ChoiceSheet title={t('Type')} visible={sheet === 'kind'} value={kind} choices={IDENTITY_KINDS.map(each => ({ value: each as ItemKind, label: kindName(each), icon: KIND_GLYPHS[each] }))} onChoose={setKind} onDismiss={() => setSheet(null)} />
      <ChoiceSheet
        title={t('Type')}
        visible={sheet === 'cardKind'}
        value={kind}
        choices={CARD_KINDS.map(each => ({ value: each as ItemKind, label: kindName(each), icon: KIND_GLYPHS[each] }))}
        onChoose={next => {
          setKind(next);
          // A new kind's barcode, while nothing is typed.
          if (!draft.number.trim()) set({ format: startFormat(next) });
        }}
        onDismiss={() => setSheet(null)}
      />
      <ChoiceSheet title={t('Travel by')} visible={sheet === 'mode'} value={draft.mode} choices={TICKET_MODES.map(mode => ({ value: mode, label: ticketModeName(mode), icon: TICKET_GLYPHS[mode] }))} onChoose={mode => set({ mode })} onDismiss={() => setSheet(null)} />
      <ChoiceSheet title={t('Barcode')} visible={sheet === 'format'} value={draft.format} choices={[...BARCODE_FORMATS.map(format => ({ value: format as BarcodeFormat | 'none', label: formatName(format) })), { value: 'none' as const, label: t('No barcode') }]} onChoose={format => set({ format })} onDismiss={() => setSheet(null)} />
      <ChoiceSheet title={t('Type')} visible={sheet === 'docType'} value={draft.docType} choices={DOCUMENT_TYPES.map(type => ({ value: type, label: documentTypeName(type), icon: documentTypeGlyph(type) }))} onChoose={docType => set({ docType })} onDismiss={() => setSheet(null)} />
      <ChoiceSheet title={t('For')} visible={sheet === 'person'} value={draft.person} choices={people} onChoose={person => set({ person })} onDismiss={() => setSheet(null)} />
      <ChoiceSheet title={t('Keep it')} visible={sheet === 'keep'} value={draft.keep} choices={keepChoices} onChoose={keep => set({ keep })} onDismiss={() => setSheet(null)} />
      <ChoiceSheet title={t('Currency')} visible={sheet === 'currency'} value={draft.currency} choices={['EUR', 'CHF', 'GBP', 'USD', 'CAD'].map(code => ({ value: code, label: code }))} onChoose={currency => set({ currency })} onDismiss={() => setSheet(null)} />
      <Sheet visible={sheet === 'source'} onDismiss={() => setSheet(null)} title={role === 'page' ? t('Add pages') : t(ROLE_WORDS[role])}>
        <SheetScroll>
          <ListRow icon="camera" title={t('Take a photo')} onPress={() => { setSheet(null); void take('camera'); }} />
          <ListRow icon="image" title={t('Choose from the photos')} onPress={() => { setSheet(null); void take('photos'); }} />
          {kind === 'document' || kind === 'ticket' ? <ListRow icon="pdf" title={t('Choose a PDF')} onPress={() => { setSheet(null); void take('pdf'); }} /> : null}
        </SheetScroll>
      </Sheet>
      <Dialog
        visible={consent}
        title={t('Fill in with Claude')}
        message={t('Its pictures are opened on this device and sent once, through your server, to Claude, which reads its fields. Your server keeps nothing of them; Anthropic’s own policy applies to what it receives. Everything else in your wallet stays sealed.')}
        confirmLabel={t('Send to Claude')}
        onConfirm={() => void fill()}
        onCancel={() => setConsent(false)}
      />
      {unsaved.dialog}
    </>
  );
}

export function EditScreen({ navigation, route }: ScreenProps<'Edit'>) {
  const styles = useThemedStyles(makeStyles);
  const status = useVaultStatus();
  const item = useLibraryStore(s => (route.params.id ? s.items[route.params.id] : undefined));
  const done = (): void => navigation.goBack();
  const kind = route.params.kind ?? null;
  let body: React.ReactNode;
  if (route.params.id) {
    if (!item || item.deletedAt !== null) body = <TopBar title={t('Not found')} onBack={done} />;
    else if (item.locked)
      body = (
        <>
          <TopBar title={t('Locked')} onBack={done} />
          <LockPanel subject="paper" />
        </>
      );
    else body = <EditForm kind={item.kind} item={item} onDone={done} />;
  } else if (kind) {
    const open = status === 'open' || (status === 'cards' && tierOfKind(kind) === 'cards');
    body = open ? (
      <EditForm kind={kind} item={null} shared={route.params.shared} onDone={done} />
    ) : (
      <>
        <TopBar title={kindName(kind)} onBack={done} />
        <LockPanel subject={tierOfKind(kind) === 'cards' ? 'cards' : 'paper'} />
      </>
    );
  }
  return (
    <View style={styles.screen}>
      <Ground />
      {body}
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    fill: { flex: 1 },
    imports: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    claude: { alignSelf: 'flex-start' },
    content: { padding: 16, paddingBottom: 32, gap: 14 },
    files: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    thumb: { width: 104, gap: 4 },
    thumbFrame: { width: 104, height: 66, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    thumbRemove: { position: 'absolute', top: -6, right: -6 },
    addFile: { width: 104, height: 66, alignItems: 'center', justifyContent: 'center', gap: 2, borderWidth: 1.5, borderStyle: 'dashed' },
    pair: { flexDirection: 'row', gap: 12 },
    half: { flex: 1 },
    colour: { gap: 8 },
    colourLabel: { marginLeft: 4 },
    delete: { alignSelf: 'flex-start' },
  });
}
