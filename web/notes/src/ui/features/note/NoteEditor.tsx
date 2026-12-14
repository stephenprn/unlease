/**
 * The note editor: a text note or a checklist, edited in place and saved as
 * you type, on a sheet over the board (the whole screen on a phone). There is
 * no save button and no "discard?" prompt; leaving an empty new note discards
 * it, as Keep does. The note's colour washes the whole sheet, the way the card
 * is washed, so opening a note feels like lifting that card off the wall.
 * Reminders are Tasks' now: « Ajouter à Tasks », in the note's menu, opens its
 * new task's form filled in with the note, nothing saved before it is there.
 *
 * Under 720px it is the phone's screen (NoteScreen): a top bar (back, pin,
 * archive) and a bottom bar (Ajouter, Couleur et papier, Labels, the
 * date, Plus d'actions). Wider, Keep's dialog: the pin by the title, one bar of
 * actions at the foot, the date and "Fermer".
 *
 * The text takes bold, italic, underline and headings from the bar over the
 * words selected (`RichBody`). Photos come from the image button, a drop on
 * the sheet, or a paste. With focus outside the text fields, E archives and #
 * deletes; Ctrl+Entrée closes.
 *
 * « Annuler » and « Rétablir » step through what was done to the note since it
 * opened (`useNoteHistory`): in the wide bar always, each disabled at its end;
 * on a phone-sized window in the date's place once something is done, as on
 * the phone. ⌘Z and ⌘⇧Z (Ctrl+Z, Ctrl+Maj+Z, Ctrl+Y elsewhere) take them
 * anywhere in the sheet, in its text fields too: one history for the whole note,
 * never the browser's own per field, which would know nothing of the items an
 * Enter split, a colour or a label. A drawing's strokes keep their own pair.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react';

import type { GlyphName } from '@unlease/design/glyphs';
import { t, tc } from '@unlease/core/i18n';
import { isLineColor, isNoteGradient, isRuledPattern } from '@unlease/design/colors';
import { TEXT_LIMITS } from '@unlease/notes/sync/types';
import { cutNotice, formatEdited } from '@unlease/core/services/format';
import { bodyText } from '@unlease/notes/services/noteBody';
import { canBecomeCollection, listConvertedMessage } from '@unlease/notes/services/listToCollection';
import { isLockedNote } from '@unlease/notes/services/lock';
import { useLockState } from '@shared/app/lock';
import { appName, useServerRuns } from '@shared/app/apps';
import { newTaskPlace } from '@shared/app/suitePlaces';

import { EventsMentioning } from '../events/EventsMentioning';
import { useMinute } from '@shared/app/hooks/useMinute';
import { attachFiles } from '../../../app/media/attach';
import {
  canDuplicate,
  convertToChecklist,
  convertToCollection,
  convertToText,
  deleteForever,
  duplicateNote,
  isEmptyNote,
  restoreNotes,
  setArchived,
  setLocked,
  setColor,
  setPattern,
  setLabels,
  setPinned,
  setPeople,
  trashNotes,
  saveTypedText,
  addCheck,
} from '../../../app/store/actions';
import { useHasPeople } from '../../../app/hooks/useNotePeople';
import { NoteHistoryContext, useNoteHistory } from '../../../app/hooks/useNoteHistory';
import { useLibraryStore } from '../../../app/store/library';
import { noteEditedAt } from '@unlease/notes/sync/entities';
import { showError, showSnack, showUndo, showWarning } from '@shared/app/store/ui';
import { takeEditorFocus } from '../../../app/store/notesUi';
import { onBeforePause } from '@shared/app/sync/loop';
import { Button } from '@shared/ui/components/Button';
import { Confirm } from '@shared/ui/components/Dialog';
import { Icon } from '@shared/ui/components/Icon';
import { CaretLink } from './CaretLink';
import { useCaretLink } from './useCaretLink';
import { IconButton } from '@shared/ui/components/IconButton';
import { LabelMark } from '@shared/ui/components/LabelMark';
import { Layer } from '@shared/ui/components/Layer';
import { Menu, type MenuItem } from '@shared/ui/components/Menu';
import { Popover } from '@shared/ui/components/Popover';
import { useScrollEdges } from '@shared/ui/components/scrollEdges';
import { currentPage, openNote } from '../../commands';
import { paths } from '../../routes';
import { isApple, isEditable } from '@shared/ui/dom';
import { navigate } from '@shared/ui/router';
import { NARROW, useMedia } from '@shared/ui/useMedia';
import { NoteFinishPicker } from './NoteFinishPicker';
import { DrawingSheet } from '../drawing/DrawingSheet';
import { ChecklistEditor } from './ChecklistEditor';
import styles from './editor.module.css';
import { LabelPicker } from './LabelPicker';
import { NotLinksDialog } from './NotLinksDialog';
import { PeopleChips } from '../people/PeopleChips';
import { PeoplePicker } from '../people/PeoplePicker';
import { PhotoGrid } from './PhotoGrid';
import { RichBody, type RichBodyHandle } from './RichBody';
import { useAutoGrow } from './useAutoGrow';
import { useKeptCaret } from './useKeptCaret';
import { isShareableId } from '@unlease/core/sync/sharing';
import { useShareFor } from '@shared/app/store/shares';
import { selectAccount, useSettingsStore } from '@shared/app/store/settings';
import { ShareDialog, SharedFaces } from '@shared/ui/features/sharing/ShareDialog';

const SAVE_DELAY_MS = 350;

type Picker = 'color' | 'labels' | 'people' | 'more' | 'add' | null;


/** How many editors show each note: StrictMode mounts twice, and a note is discarded only once nothing shows it. */
const shown = new Map<string, number>();

/** What opens Tasks' form for a note (`@unlease/tasks/services/fromNote`'s `prefillQuery`, which Carnet does not import): its words, and a reference back to it. */
const taskQuery = (title: string, noteId: string): string => [title ? `title=${encodeURIComponent(title.slice(0, 1000))}` : '', `ref=${encodeURIComponent(`note:${noteId}`)}`].filter(Boolean).join('&');

/** The text of a note, for the clipboard. */
function noteText(id: string): string {
  const state = useLibraryStore.getState();
  const note = state.notes[id];
  if (!note) return '';
  const parts = [note.title.trim()];
  if (note.kind === 'text') parts.push(bodyText(note));
  for (const cid of state.checksByNote[id] ?? []) {
    const item = state.checks[cid];
    if (item) parts.push(`${item.checked ? '[x]' : '[ ]'} ${item.text}`);
  }
  return parts.filter(Boolean).join('\n');
}

/** A row of the phone's "Ajouter" sheet (its ListRow): the glyph, what it adds, and what that does. */
function AddRow({ icon, label, supporting, onSelect }: { icon: GlyphName; label: string; supporting?: string; onSelect: () => void }) {
  return (
    <button type="button" className={styles.addRow} onClick={onSelect}>
      <Icon name={icon} size={24} />
      <span className={styles.addText}>
        <span className="t-body">{label}</span>
        {supporting ? <span className="t-meta">{supporting}</span> : null}
      </span>
    </button>
  );
}

/** `closing`: the route has moved on and the layer is animating out; the editor unmounts (saving) once it has left. */
/** A paste the field's limit cuts, which the browser does without a word: say so. */
function noticeCut(event: ClipboardEvent<HTMLTextAreaElement>, limit: number, what: 'Texte' | 'Titre'): void {
  const field = event.currentTarget;
  const room = limit - field.value.length + (field.selectionEnd - field.selectionStart);
  if (event.clipboardData.getData('text').length > room) showWarning(cutNotice(what, limit));
}

export function NoteEditor({ id, closing = false, onClose }: { id: string; closing?: boolean; onClose: () => void }) {
  const live = useLibraryStore(s => s.notes[id]);
  const lockSection = useLockState().section;
  // Editing an item of the list or adding a photo changes the note too.
  const editedAt = useLibraryStore(s => {
    const current = s.notes[id];
    if (!current) return 0;
    return noteEditedAt(current, (s.checksByNote[id] ?? []).flatMap(cid => s.checks[cid] ?? []), (s.attachmentsByNote[id] ?? []).flatMap(aid => s.attachments[aid] ?? []));
  });
  // Sent away by what it did (archived, binned, deleted for good), the note leaves looking as it was, as on the phone.
  const [parting, setParting] = useState<typeof live>(undefined);
  // Opened again while it was leaving, it shows the note as it is now.
  const [wasClosing, setWasClosing] = useState(closing);
  if (closing !== wasClosing) {
    setWasClosing(closing);
    if (!closing) setParting(undefined);
  }
  const note = parting ?? live;
  const part = (): void => setParting(useLibraryStore.getState().notes[id]);
  const labels = useLibraryStore(s => s.labels);
  const now = useMinute();
  const narrow = useMedia(NARROW);
  // The bars meet the words with a hairline once they run on under them (a drawing's tools, on its sheet,
  // draw it themselves); from 720px nothing stays over the words but the sheet's own top, where they fade.
  const drawing = note?.kind === 'drawing' && note.trashedAt === null;
  const scrollEdges = useScrollEdges(narrow ? { top: true, bottom: drawing ? 'inside' : true } : { fade: 'top', bottom: drawing ? 'inside' : true });
  // People are offered once this browser holds some (Contacts' records, synced as Carnet reads them), or the note names some.
  const hasPeople = useHasPeople();
  const tasksRuns = useServerRuns('tasks');
  const titleId = useId();
  const [focus] = useState(takeEditorFocus);
  const [picker, setPicker] = useState<Picker>(null);
  const [sharing, setSharing] = useState(false);
  // Shared with this person as a viewer: its words are read, not changed; where they keep it is still theirs.
  const share = useShareFor({ type: 'note', id });
  const account = useSettingsStore(selectAccount);
  const [dropping, setDropping] = useState(false);
  const [confirmForever, setConfirmForever] = useState(false);
  /** « Transformer en collection » refused: the items that are not links. */
  const [notLinks, setNotLinks] = useState<readonly string[] | null>(null);
  // Whether the list holds something to make links of (its items, or its lines, as stored).
  const convertible = useLibraryStore(s => {
    const current = s.notes[id];
    return !!current && canBecomeCollection(current, s);
  });
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  /** The text's words as they stand, unsaved ones included (the body saves itself). */
  const [bodyWords, setBodyWords] = useState<string | null>(null);
  const typed = useRef<{ title: string | null }>({ title: null });
  /** What the title held when its draft began: the base for merging an edit from another device. */
  const typedFrom = useRef<{ title: string | null }>({ title: null });
  const timers = useRef<{ title: ReturnType<typeof setTimeout> | null }>({ title: null });
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const bodyApi = useRef<RichBodyHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  // The address the caret stands on, in the title, the body or an item: a row to open it, and Ctrl+click (`useCaretLink`).
  const [sheetElement, setSheetElement] = useState<HTMLDivElement | null>(null);
  const caretHref = useCaretLink(sheetElement);
  const colorAnchor = useRef<HTMLButtonElement>(null);
  const labelsAnchor = useRef<HTMLButtonElement>(null);
  const peopleAnchor = useRef<HTMLButtonElement>(null);
  const moreAnchor = useRef<HTMLButtonElement>(null);
  const addAnchor = useRef<HTMLButtonElement>(null);
  const dragDepth = useRef(0);

  const title = titleDraft ?? note?.title ?? '';
  useAutoGrow(titleRef, title);
  useKeptCaret(titleRef, title);

  /** Write what is typed now, and show the stored text again (the body writes its own). */
  const flush = (field: 'title' | 'body'): void => {
    if (field === 'body') {
      bodyApi.current?.flush();
      return;
    }
    const timer = timers.current.title;
    if (timer) clearTimeout(timer);
    timers.current.title = null;
    const value = typed.current.title;
    const from = typedFrom.current.title;
    typed.current.title = null;
    typedFrom.current.title = null;
    // An edit from another device that landed while typing is merged in, not overwritten.
    if (value !== null) saveTypedText('note', id, 'title', from, value);
    setTitleDraft(null);
  };

  // « Annuler » and « Rétablir »: this session's changes, what is typed saved first (a drawing's strokes keep their own pair).
  const history = useNoteHistory(id, !!note && note.deletedAt === null && note.trashedAt === null && note.kind !== 'drawing' && parting === undefined && !closing, () => {
    flush('title');
    flush('body');
  });
  const historyRef = useRef(history);
  useLayoutEffect(() => {
    historyRef.current = history;
  });
  // The browser's own « Annuler » (its menu) in a field of the sheet is the note's too; the body takes its own first.
  const present = !!note && note.deletedAt === null;
  useEffect(() => {
    const surface = surfaceRef.current;
    if (!present || !surface) return;
    const onBeforeInput = (event: InputEvent): void => {
      const steps = historyRef.current;
      if (event.defaultPrevented || !steps.enabled || (event.inputType !== 'historyUndo' && event.inputType !== 'historyRedo')) return;
      event.preventDefault();
      if (event.inputType === 'historyUndo') steps.undo();
      else steps.redo();
    };
    surface.addEventListener('beforeinput', onBeforeInput);
    return () => surface.removeEventListener('beforeinput', onBeforeInput);
  }, [present]);

  const editTitle = (value: string): void => {
    history.keystroke();
    if (typed.current.title === null) typedFrom.current.title = useLibraryStore.getState().notes[id]?.title ?? '';
    typed.current.title = value;
    setTitleDraft(value);
    const timer = timers.current.title;
    if (timer) clearTimeout(timer);
    timers.current.title = setTimeout(() => flush('title'), SAVE_DELAY_MS);
  };

  // Leaving the tab: what is typed is saved before the last push (the body saves its own).
  useEffect(
    () =>
      onBeforePause(() => {
        const timer = timers.current.title;
        if (timer) clearTimeout(timer);
        timers.current.title = null;
        const value = typed.current.title;
        const from = typedFrom.current.title;
        typed.current.title = null;
        typedFrom.current.title = null;
        if (value !== null) saveTypedText('note', id, 'title', from, value);
        setTitleDraft(null);
      }),
    [id],
  );

  // Save what is typed on the way out (Back included; the body saves its own), and discard a note left empty.
  useEffect(() => {
    shown.set(id, (shown.get(id) ?? 0) + 1);
    const pending = typed.current;
    const pendingFrom = typedFrom.current;
    const pendingTimers = timers.current;
    return () => {
      if (pendingTimers.title) clearTimeout(pendingTimers.title);
      const value = pending.title;
      const from = pendingFrom.title;
      pending.title = null;
      pendingFrom.title = null;
      if (value !== null) saveTypedText('note', id, 'title', from, value);
      shown.set(id, (shown.get(id) ?? 1) - 1);
      setTimeout(() => {
        if ((shown.get(id) ?? 0) === 0 && isEmptyNote(id)) deleteForever([id]);
      }, 0);
    };
  }, [id]);

  if (!note || note.deletedAt !== null) {
    return (
      <Layer open={!closing} onDismiss={onClose} label={t('Note not found')} routed>
        <div className={styles.gone}>
          <Icon name="info" size={28} />
          <p className="t-body">{t('This note no longer exists.')}</p>
          <Button onClick={onClose}>{t('Close')}</Button>
        </div>
      </Layer>
    );
  }

  const viewing = share?.role === 'viewer' && note.trashedAt === null;
  const editable = note.trashedAt === null && !viewing;
  // What a viewer may still do: colour, label, pin and archive it for themselves, share's dialog, leave.
  const handled = editable || viewing;
  // A drawing has no lines of text to rule: every paper lies still over its sheet.
  const ruled = note.pattern && isRuledPattern(note.pattern) && note.kind !== 'drawing' ? note.pattern : null;
  const noteLabels = note.labelIds.map(lid => labels[lid]).filter(label => !!label && label.deletedAt === null);

  const close = (): void => {
    flush('title');
    flush('body');
    onClose();
  };

  const archive = (): void => {
    close();
    // An empty note is discarded on the way out: no « Annuler » that could not work.
    if (isEmptyNote(id)) return;
    part();
    const undo = setArchived(id, !note.archived);
    showUndo(note.archived ? t('Note unarchived') : t('Note archived'), undo);
  };

  const trash = (): void => {
    flush('title');
    flush('body');
    if (isEmptyNote(id)) {
      onClose();
      return;
    }
    part();
    const undo = trashNotes([id]);
    onClose();
    showUndo(t('Note moved to the bin'), undo);
  };

  const addPhotos = async (files: readonly File[]): Promise<void> => {
    const images = files.filter(file => file.type.startsWith('image/'));
    if (images.length === 0) return;
    const outcome = await attachFiles(id, images);
    if (outcome.refused > 0) {
      if (outcome.added > 0) showWarning(t('Some files aren’t accepted images.'));
      else showError(t('This file isn’t an accepted image (25 MB at most).'));
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    // ⌘Z and ⌘⇧Z (Ctrl+Y too, off a Mac) anywhere in the sheet: the note's own history (the body already handed it its own).
    const key = event.key.toLowerCase();
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.nativeEvent.isComposing && !event.nativeEvent.defaultPrevented && history.enabled) {
      const redo = (key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey);
      if (key === 'z' || redo) {
        event.preventDefault();
        if (redo) history.redo();
        else history.undo();
        return;
      }
    }
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      close();
      return;
    }
    // Typing in the text never acts on the note (its editable is found by its attribute where nothing is laid out).
    if (!editable || isEditable(event.target) || (event.target as Element).closest?.('[contenteditable="true"]') || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'e' || event.key === 'E') {
      event.preventDefault();
      archive();
    } else if (event.key === '#') {
      event.preventDefault();
      trash();
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLDivElement>): void => {
    if (!editable) return;
    const files = [...event.clipboardData.files].filter(file => file.type.startsWith('image/'));
    if (files.length === 0) return;
    event.preventDefault();
    void addPhotos(files);
  };

  const hasFiles = (event: DragEvent): boolean => [...event.dataTransfer.types].includes('Files');

  const duplicate: MenuItem = {
    label: t('Duplicate'),
    icon: 'copy',
    // An empty note's copy would be discarded the moment it was left: nothing to duplicate yet.
    disabled: !canDuplicate(id, { title, body: bodyWords ?? undefined }),
    onSelect: () => {
      flush('title');
      flush('body');
      if (!canDuplicate(id)) return;
      const copy = duplicateNote(id);
      if (copy) showSnack(t('Note duplicated'), { label: t('Open'), run: () => openNote(copy) }, { tone: 'success' });
    },
  };
  // A text note's lines become items, or a checklist's items lines again.
  const checkboxes: MenuItem & { readonly supporting: string } =
    note.kind === 'text'
      ? {
          label: t('Checkboxes'),
          supporting: t('Each line becomes an item'),
          icon: 'checklist',
          onSelect: () => {
            flush('body');
            convertToChecklist(id);
          },
        }
      : { label: t('Hide checkboxes'), supporting: t('The list turns back into text'), icon: 'note', onSelect: () => convertToText(id) };
  // The web's "Partager": the note's text on the clipboard, so it wears the copy, not the share.
  const copyText: MenuItem = {
    label: t('Copy the text'),
    icon: 'copy',
    onSelect: () => {
      flush('title');
      flush('body');
      if (!navigator.clipboard) {
        showError(t('Couldn’t copy the text'));
        return;
      }
      void navigator.clipboard.writeText(noteText(id)).then(
        () => showSnack(t('Text copied'), undefined, { tone: 'success' }),
        () => showError(t('Couldn’t copy the text')),
      );
    },
  };
  // On a phone-sized window whose browser can hand the words to another app, the phone's « Partager » in the copy's place.
  const shareText: MenuItem = {
    label: t('Share'),
    icon: 'share',
    onSelect: () => {
      flush('title');
      flush('body');
      navigator.share({ title: useLibraryStore.getState().notes[id]?.title || undefined, text: noteText(id) }).catch(() => undefined);
    },
  };
  const canShare = narrow && typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  // A list of addresses (a checklist's items, or a text note's lines) made a collection: the note to the bin, the collection opened.
  const toCollection: MenuItem = {
    label: t('Turn into a collection'),
    icon: 'collections',
    // Nothing in it yet: nothing to make links of.
    disabled: !convertible,
    onSelect: () => {
      flush('title');
      flush('body');
      const under = currentPage();
      const outcome = convertToCollection(id);
      if (outcome.status === 'notLinks') {
        setNotLinks(outcome.lines);
        return;
      }
      if (outcome.status !== 'ok') return;
      part();
      navigate(paths.line(outcome.collectionId), { replace: true });
      showSnack(
        listConvertedMessage(outcome.title, outcome.links),
        {
          label: t('Undo'),
          run: () => {
            outcome.undo();
            // Still on the collection's page: the note comes back in its place, over the page it was opened from.
            if (currentPage() === paths.line(outcome.collectionId)) navigate(paths.note(id), { replace: true, background: under });
            else openNote(id);
          },
        },
        { tone: 'success' },
      );
    },
  };
  // A member's « Supprimer » takes it out of their apps: they leave the share (the owner's note stays).
  const member = share !== null && share.role !== 'owner';
  const remove: MenuItem = { label: member ? t('Leave') : t('Delete'), icon: 'trash', danger: true, shortcut: '#', separatorBefore: true, onSelect: trash };
  const shareWith: MenuItem = { label: share ? t('Shared with…') : t('Share with people'), icon: 'people', onSelect: () => setSharing(true) };
  // Shared only from an account (the server's other people), never the seeded « Non classé ».
  const shareable = account !== null && !account.serverKey && isShareableId(id);
  // Into the protected section while it is on, or back among the others from it: the note leaves the place it was opened on.
  const locked = isLockedNote(note);
  const protect: MenuItem = {
    label: locked ? t('Stop protecting') : t('Protect'),
    icon: locked ? 'unlock' : 'lock',
    onSelect: () => {
      close();
      if (isEmptyNote(id)) return;
      part();
      showUndo(locked ? t('Note back among your notes') : t('Note protected'), setLocked([id], !locked));
    },
  };
  const protects = locked || lockSection;
  // Reminders are Tasks': its form, filled in with the note and pointing back at it, saved there or not at all.
  const toTasks: MenuItem = {
    label: t('Add to {app}', { app: appName('tasks') }),
    icon: 'boxChecked',
    onSelect: () => {
      const typed = (titleDraft ?? note.title).trim() || bodyText(note).split('\n').find(line => line.trim())?.trim() || '';
      navigate(newTaskPlace(taskQuery(typed, id)));
    },
  };
  // The phone's order everywhere (its « Partager », « Dupliquer », « Transformer en collection », « Supprimer »); a drawing has no
  // words to copy. On a phone-sized window the checkboxes are added with the rest, under "Ajouter"; wider, where nothing else adds
  // them, they come before « Supprimer ».
  const menuItems: MenuItem[] = viewing
    ? [...(shareable ? [shareWith] : []), remove]
    : [...(shareable ? [shareWith] : []), ...(note.kind === 'drawing' ? [duplicate] : narrow ? [canShare ? shareText : copyText, duplicate, toCollection] : [copyText, duplicate, checkboxes, toCollection]), ...(tasksRuns && note.kind !== 'links' ? [toTasks] : []), ...(protects ? [protect] : []), remove];
  const sharedFaces = share ? (
    <button type="button" className={styles.sharedFaces} onClick={() => setSharing(true)} aria-label={share.role === 'owner' ? t('Shared with…') : t('Shared by {owner}', { owner: share.owner.name })}>
      <SharedFaces share={share} />
    </button>
  ) : null;

  const pin = (
    <IconButton
      icon="pin"
      label={note.pinned ? t('Unpin') : t('Pin')}
      pressed={note.pinned}
      className={narrow ? undefined : styles.pin}
      onClick={() => setPinned(id, !note.pinned)}
    />
  );
  const archiveButton = <IconButton icon={note.archived ? 'unarchive' : 'archive'} label={note.archived ? t('Unarchive') : t('Archive')} shape={narrow ? 2 : 1} shortcut="E" onClick={archive} />;
  const colorButton = <IconButton ref={colorAnchor} icon="palette" label={t('Colour and paper')} shape={1} hasPopup="dialog" expanded={picker === 'color'} onClick={() => setPicker('color')} />;
  const labelsButton = <IconButton ref={labelsAnchor} icon="tag" label={tc('notes', 'Labels')} shape={2} hasPopup="dialog" expanded={picker === 'labels'} onClick={() => setPicker('labels')} />;
  const offersPeople = hasPeople || note.contactIds.length > 0;
  const peopleButton = offersPeople ? (
    <IconButton ref={peopleAnchor} icon={note.contactIds.length > 0 ? 'people' : 'personPlus'} label={t('People')} shape={0} hasPopup="dialog" expanded={picker === 'people'} onClick={() => setPicker('people')} />
  ) : null;
  const moreButton = <IconButton ref={moreAnchor} icon="more" label={t('More actions')} shape={narrow ? 1 : 2} hasPopup="menu" expanded={picker === 'more'} onClick={() => setPicker('more')} />;
  const forever = <IconButton icon="trash" label={t('Delete forever')} onClick={() => setConfirmForever(true)} />;
  const edited = <p className={`${styles.edited} t-meta`}>{formatEdited(Math.max(editedAt, note.editedAt), now)}</p>;
  const apple = isApple();
  // Redo is undo's glyph, mirrored, as the drawing's tools and the pages' bar draw it.
  const steps = (
    <>
      <IconButton icon="undo" label={t('Undo')} shortcut={apple ? '⌘Z' : 'Ctrl+Z'} disabled={!history.canUndo} shape={narrow ? 3 : 0} onClick={history.undo} />
      <IconButton icon="undo" label={t('Redo')} shortcut={apple ? '⇧⌘Z' : `Ctrl+${t('Shift')}+Z`} disabled={!history.canRedo} shape={narrow ? 0 : 1} className={styles.redo} onClick={history.redo} />
    </>
  );

  // What the note wears sits between the words and the bar; a drawing's tools between the strokes and it.
  const chipped = noteLabels.length > 0 || note.contactIds.length > 0;
  const docked = note.kind === 'drawing' && editable;
  return (
    <NoteHistoryContext.Provider value={history}>
      <Layer
        open={!closing}
        onDismiss={close}
        full
        routed
        labelledBy={titleId}
        panelClassName={styles.panel}
        // A new note starts in its text; an opened one focuses the dialog itself, so E and # work at once.
        initialFocus={focus === 'body' && note.kind === 'text' ? bodyRef : focus === 'check' ? undefined : surfaceRef}
      >
        <div
          ref={surfaceRef}
          tabIndex={-1}
          className={`${styles.surface} ${narrow ? styles.phone : ''} paper`}
          data-line={isLineColor(note.color) ? note.color : undefined}
          data-gradient={isNoteGradient(note.color) ? note.color : undefined}
          data-dropping={dropping || undefined}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onDragEnter={event => {
            if (!editable || !hasFiles(event)) return;
            dragDepth.current += 1;
            setDropping(true);
          }}
          onDragOver={event => {
            if (editable && hasFiles(event)) event.preventDefault();
          }}
          onDragLeave={() => {
            dragDepth.current = Math.max(0, dragDepth.current - 1);
            if (dragDepth.current === 0) setDropping(false);
          }}
          onDrop={event => {
            if (!editable || !hasFiles(event)) return;
            event.preventDefault();
            dragDepth.current = 0;
            setDropping(false);
            void addPhotos([...event.dataTransfer.files]);
          }}
        >
          {narrow ? (
            <div className={styles.topBar}>
              <IconButton icon="back" label={t('Back')} onClick={close} />
              <span className={styles.barSpace} />
              {sharedFaces}
              {handled ? (
                <>
                  {pin}
                  {archiveButton}
                </>
              ) : null}
            </div>
          ) : null}
          {!editable ? (
              <div className={styles.banner}>
                <p className={`${styles.bannerText} t-meta`}>{viewing ? t('{owner} shares this note with you: you can view it.', { owner: share!.owner.name }) : t('A note in the bin can’t be edited.')}</p>
                {viewing ? null : (
                  <Button kind="tonal" small icon="restore" onClick={() => restoreNotes([id])}>
                    {t('Restore')}
                  </Button>
                )}
              </div>
            ) : null}
            {/* Covering papers lie still over the whole sheet; ruled ones scroll with the text they rule. */}
            {note.pattern && !ruled ? <span className={styles.paperLayer} data-pattern={note.pattern} aria-hidden="true" /> : null}
            {/* A drawing's tools stay frosted at its foot (`.dock`): nothing fades or blurs over them. */}
            <div ref={scrollEdges} className={styles.scroll} data-docked={docked || undefined}>
              <div ref={setSheetElement} className={styles.sheet} data-kind={note.kind}>
              <PhotoGrid noteId={id} editable={editable} />
              <div className={styles.head}>
                <textarea
                  ref={titleRef}
                  id={titleId}
                  className={`${styles.titleInput} t-editor-title`}
                  value={title}
                  rows={1}
                  readOnly={!editable}
                  placeholder={t('Title')}
                  maxLength={TEXT_LIMITS.note.title}
                  aria-label={t('Title')}
                  onPaste={event => noticeCut(event, TEXT_LIMITS.note.title, 'Titre')}
                  onChange={event => editTitle(event.target.value.replace(/\r?\n/g, ' '))}
                  onBlur={() => flush('title')}
                  onKeyDown={event => {
                    // Ctrl+Entrée closes the note (the sheet's own keys): it must not start an item first.
                    if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.ctrlKey || event.metaKey) return;
                    event.preventDefault();
                    if (note.kind === 'text') bodyApi.current?.focus('start');
                    else if (note.kind === 'drawing') event.currentTarget.blur();
                    else {
                      const first = document.querySelector<HTMLTextAreaElement>(`[data-note-editor='${id}'] textarea[aria-label='${t('Item text')}']`);
                      if (first) first.focus();
                      else addCheck(id, '');
                    }
                  }}
                />
                {editable && !narrow ? pin : null}
              </div>
              <div data-note-editor={id} className={styles.writing}>
                {note.kind === 'drawing' ? (
                  <DrawingSheet noteId={id} editable={editable} />
                ) : note.kind === 'text' ? (
                  <div className={styles.bodyWrap} data-ruled={ruled ? '' : undefined}>
                    {ruled ? <span className={styles.ruledPaper} data-pattern={ruled} aria-hidden="true" /> : null}
                    <RichBody
                      handle={bodyApi}
                      inputRef={bodyRef}
                      noteId={id}
                      editable={editable}
                      className={`${styles.bodyInput} t-editor-body`}
                      placeholder={t('Note')}
                      label={t('Note text')}
                      takesPictures
                      onText={setBodyWords}
                      still={parting !== undefined}
                    />
                  </div>
                ) : (
                  <div className={styles.checkWrap} data-ruled={ruled ? '' : undefined}>
                    {ruled ? <span className={styles.ruledPaper} data-pattern={ruled} aria-hidden="true" /> : null}
                    <ChecklistEditor noteId={id} editable={editable} autoFocusFirst={focus === 'check'} />
                  </div>
                )}
              </div>
              {/* The events that mention the note, in Agenda. */}
              <EventsMentioning type="note" id={id} className={styles.events} />
              </div>
            </div>
            {/* What the note wears, at its foot above the bar that changes it, as on its card: never lost mid-sheet or after the ticked items. */}
            {chipped ? (
              <div className={styles.chips}>
                {noteLabels.map(label => (
                  <button key={label!.id} type="button" className={styles.chip} onClick={() => setPicker('labels')} aria-label={t('Label {name}. Edit', { name: label!.name })} disabled={!editable}>
                    <LabelMark name={label!.name} color={label!.color} />
                  </button>
                ))}
                <PeopleChips ids={note.contactIds} />
              </div>
            ) : null}
            {narrow ? (
              // The phone's bottom bar; in the bin it keeps the date and "Supprimer définitivement", as on the phone.
              <div className={styles.bottomBar} role="toolbar" aria-label={t('Note actions')}>
                {editable ? (
                  <>
                    <IconButton ref={addAnchor} icon="plus" label={t('Add')} hasPopup="dialog" expanded={picker === 'add'} onClick={() => setPicker('add')} />
                    {colorButton}
                    {labelsButton}
                  </>
                ) : (
                  forever
                )}
                {/* The date, until something is done to the note: then « Annuler » and « Rétablir » in its place, as on the phone. */}
                {/* The address the caret stands on takes the middle while it is there: the bar keeps its height and its buttons. */}
                {caretHref ? <CaretLink href={caretHref} /> : history.started ? <span className={styles.steps}>{steps}</span> : edited}
                {handled ? moreButton : <span className={styles.barEnd} aria-hidden="true" />}
              </div>
            ) : (
              <div className={styles.toolbar} role="toolbar" aria-label={t('Note actions')}>
                {handled ? (
                  <>
                    {colorButton}
                    {labelsButton}
                    {editable ? peopleButton : null}
                    {editable ? <IconButton icon="image" label={t('Add an image')} onClick={() => fileInput.current?.click()} /> : null}
                    {archiveButton}
                    {moreButton}
                    {editable && history.enabled ? steps : null}
                    {sharedFaces}
                  </>
                ) : (
                  forever
                )}
                {caretHref ? <CaretLink href={caretHref} /> : edited}
                <Button kind="text" onClick={close}>
                  {t('Close')}
                </Button>
              </div>
            )}
            {editable && narrow ? (
              // The phone's « Prendre une photo »: the camera, where the browser has one to open.
              <input
                ref={cameraInput}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={event => {
                  const files = [...(event.target.files ?? [])];
                  event.target.value = '';
                  void addPhotos(files);
                }}
              />
            ) : null}
            {editable ? (
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={event => {
                  const files = [...(event.target.files ?? [])];
                  event.target.value = '';
                  void addPhotos(files);
                }}
              />
            ) : null}
        </div>

        <Popover open={picker === 'color'} anchor={colorAnchor} onDismiss={() => setPicker(null)} label={t('Colour and paper')} width={344}>
          <div className={styles.picker}>
            {/* A sheet on a phone, away from its button, says what it holds; by its button, its groups do. */}
            {narrow ? <h2 className={`${styles.pickerTitle} t-title`}>{t('Colour and paper')}</h2> : null}
            <div className={styles.pickerBody}>
              <NoteFinishPicker color={note.color} pattern={note.pattern} onColor={color => setColor(id, color)} onPattern={pattern => setPattern(id, pattern)} />
            </div>
          </div>
        </Popover>
        <LabelPicker open={picker === 'labels'} anchor={labelsAnchor} selected={note.labelIds} onDismiss={() => setPicker(null)} onChange={ids => setLabels(id, ids)} />
        {/* On a phone-sized window it is asked for from « Ajouter », whose button anchors it. */}
        <PeoplePicker open={picker === 'people'} anchor={narrow ? addAnchor : peopleAnchor} selected={note.contactIds} onDismiss={() => setPicker(null)} onChange={ids => setPeople('note', id, ids)} />
        <Menu open={picker === 'more'} anchor={moreAnchor} onDismiss={() => setPicker(null)} items={menuItems} label={t('More actions')} />
        <ShareDialog open={sharing} root={{ type: 'note', id }} title={note.title.trim() || t('Untitled note')} personal={t('Each person keeps their own pin, labels, colour and archive.')} onClose={() => setSharing(false)} />
        <Popover open={narrow && picker === 'add'} anchor={addAnchor} onDismiss={() => setPicker(null)} label={t('Add')} width={320}>
          <div className={styles.addSheet}>
            <AddRow
              icon="camera"
              label={t('Take a photo')}
              onSelect={() => {
                setPicker(null);
                cameraInput.current?.click();
              }}
            />
            <AddRow
              icon="image"
              label={t('Add an image')}
              onSelect={() => {
                setPicker(null);
                fileInput.current?.click();
              }}
            />
            {offersPeople ? (
              <AddRow
                icon="personPlus"
                label={t('People')}
                supporting={t('Who it is for, or about')}
                onSelect={() => setPicker('people')}
              />
            ) : null}
            {note.kind === 'drawing' ? null : (
              <AddRow
                icon={checkboxes.icon}
                label={checkboxes.label}
                supporting={checkboxes.supporting}
                onSelect={() => {
                  setPicker(null);
                  checkboxes.onSelect();
                }}
              />
            )}
          </div>
        </Popover>
        <NotLinksDialog kind={note.kind} lines={notLinks} onClose={() => setNotLinks(null)} />
        <Confirm
          open={confirmForever}
          title={t('Delete forever?')}
          message={t('This note will disappear from all your devices. This can’t be undone.')}
          confirmLabel={t('Delete')}
          danger
          onCancel={() => setConfirmForever(false)}
          onConfirm={() => {
            setConfirmForever(false);
            part();
            deleteForever([id]);
            onClose();
            showSnack(t('Note deleted forever'), undefined, { tone: 'success' });
          }}
        />
      </Layer>
    </NoteHistoryContext.Provider>
  );
}
