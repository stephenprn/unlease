/**
 * The note editor: saved as you type, no save button; leaving an empty new note discards it,
 * as Keep does. The note's colour or gradient paints the whole sheet, its paper under the text.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Share, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StackActions } from '@react-navigation/native';

import { APPS } from '@unlease/core/apps';
import { t, tc } from '@unlease/core/i18n';
import { cutNotice, formatEdited } from '@unlease/core/services/format';
import { TEXT_LIMITS } from '@unlease/notes/sync/types';
import { INBOX_ID } from '@unlease/notes/models/entities';
import { SharedFacesButton, useShareAction } from '@shared/ui/features/sharing/ShareSheet';
import { useMinute } from '@shared/app/hooks/useMinute';
import { pickInto } from '@app/media';
import {
  convertToChecklist,
  convertToCollection,
  convertToText,
  canDuplicate,
  deleteForever,
  duplicateNote,
  isEmptyNote,
  restoreNotes,
  saveTypedText,
  setArchived,
  setColor,
  setLabels,
  setPattern,
  setPeople,
  setLocked,
  setPinned,
  trashNotes,
} from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { useLockOpen, useLockState, useSecureWhile } from '@shared/app/lock';
import { isLockedNote } from '@unlease/notes/services/lock';
import { LockedNote } from '../features/lock/LockedNote';
import { noteEditedAt } from '@unlease/notes/sync/entities';
import { showSnack } from '@shared/app/store/uiStore';
import { onBeforePause } from '@shared/app/sync/syncManager';
import { contactPlace, eventPlace, newTaskPlace, openInApp } from '@shared/app/openApp';
import { selectServerRuns, useSettingsStore } from '@shared/app/store/settingsStore';
import { mentionName } from '@unlease/notes/services/noteMentions';
import { canBecomeCollection, listConvertedMessage, notLinksWords } from '@unlease/notes/services/listToCollection';

import { noteBackdrop, patternBackdrop } from '@unlease/design/backgrounds';
import { isRuledPattern } from '@unlease/design/colors';
import { SHAPES } from '@unlease/design/shapes';

import { AppText, Button, Dialog, EdgeScrollView, EmptyState, footEdge, Grain, Ground, IconButton, LabelMark, ListRow, Menu, MentionSuggestions, Sheet, Tappable, TopBar } from '../components';
import { useGrowingInput } from '@shared/ui/components/useGrowingInput';
import { useKeyboardVisible } from '@shared/ui/components/useKeyboardVisible';
import { CaretChip, CaretLink } from '../features/note/CaretLink';
import { ChecklistEditor } from '../features/note/ChecklistEditor';
import { FormatBar } from '../features/note/FormatBar';
import { NoteColorSheet } from '../features/note/NoteColorSheet';
import { LabelsSheet } from '../features/note/LabelsSheet';
import { PeopleChips } from '../features/people/PeopleChips';
import { PeopleSheet } from '../features/people/PeopleSheet';
import { useHasPeople } from '@app/hooks/useNotePeople';
import { NoteHistoryContext, useNoteHistory } from '@app/hooks/useNoteHistory';
import { PhotoGrid } from '../features/note/PhotoGrid';
import { RichBody } from '../features/note/RichBody';
import { useNoteBody } from '../features/note/useNoteBody';
import { useMentionRows } from '../features/mentions/mentionRows';
import { EventsMentioning } from '../features/events/EventsMentioning';
import { navigationRef } from '../navigation/navigationRef';
import type { ScreenProps } from '../navigation/types';
import { accelerate, decelerate, duration } from '@shared/ui/theme/motion';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import { variantStyle } from '@shared/ui/theme/typography';
import { DrawingSheet } from '../features/drawing/DrawingSheet';

type Sheets = 'color' | 'labels' | 'people' | 'add' | null;

/** Ruled lines on the editor's own lines: 26dp apart, under the baseline of each (8dp of padding above). */
const BODY_RULE = { pitch: 26, offset: 30 };
/** On a checklist, one rule under each 48dp row. */
const CHECK_RULE = { pitch: 48, offset: 47 };
/** How many rules a ruled paper reaches above the text it rules, up to the sheet's top (a whole number, so they stay in step). */
const RULED_REACH = 80;
/** The bottom bar turning into the selection's formatting, and back: one fades into the other in place. */
const BAR_IN = FadeIn.duration(duration.short).easing(decelerate);
const BAR_OUT = FadeOut.duration(duration.short).easing(accelerate);

/** « @ » asks for a person or an event only while this phone holds some (Contacts' and Agenda's records, synced as Carnet reads them). */
const hasPeople = (): boolean => {
  const state = useLibraryStore.getState();
  return state.people.liveContacts.length > 0 || Object.values(state.agenda.events).some(event => event.deletedAt === null && event.trashedAt === null);
};

/** What opens Tasks' form for a note (`@unlease/tasks/services/fromNote`'s `prefillQuery`, which Carnet does not import): its words, and a reference back to it. */
const taskQuery = (words: string, noteId: string): string => [words ? `title=${encodeURIComponent(words.slice(0, 1000))}` : '', `ref=${encodeURIComponent(`note:${noteId}`)}`].filter(Boolean).join('&');

export function NoteScreen({ navigation, route }: ScreenProps<'Note'>) {
  const { id, focus } = route.params;
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardVisible();
  const note = useLibraryStore(s => s.notes[id]);
  const labels = useLibraryStore(s => s.labels);
  // People are offered once this phone holds some (Contacts' records, synced as Carnet reads them).
  const peopleHere = useHasPeople();
  // Editing an item of the list or adding a photo changes the note too.
  const edited = useLibraryStore(s => {
    const current = s.notes[id];
    if (!current) return 0;
    return noteEditedAt(current, (s.checksByNote[id] ?? []).flatMap(cid => s.checks[cid] ?? []), (s.attachmentsByNote[id] ?? []).flatMap(aid => s.attachments[aid] ?? []));
  });
  const now = useMinute();
  const [sheet, setSheet] = useState<Sheets>(null);
  // Reminders are Tasks': « Ajouter à Tasks » opens its form with the note, while the server runs it.
  const tasksRuns = useSettingsStore(selectServerRuns('tasks'));
  const [menu, setMenu] = useState(false);
  const [confirmForever, setConfirmForever] = useState(false);
  /** « Transformer en collection » refused: which items are not links. */
  const [refusal, setRefusal] = useState<ReturnType<typeof notLinksWords> | null>(null);
  const closeRefusal = useCallback(() => setRefusal(null), []);
  // A checklist with an item, or a text note with a line, may become a collection (a text note's typed words count too).
  const convertible = useLibraryStore(s => {
    const current = s.notes[id];
    return !!current && canBecomeCollection(current, s);
  });
  /** Deleted for good from here: the screen leaves without announcing it. */
  const [leaving, setLeaving] = useState(false);
  const [title, setTitle] = useState(note?.title ?? '');
  const saved = useRef({ title: note?.title ?? '' });
  // The title grows with its lines, which stay still as one is added.
  const titleGrowing = useGrowingInput();
  const timers = useRef<{ title?: ReturnType<typeof setTimeout> }>({});
  // Shared with people of the server (« Non classé » never is): its menu's « Partager avec des personnes », the others' faces in the bar, a member's « Quitter ».
  const sharing = useShareAction(id !== INBOX_ID ? { type: 'note', id } : null, note?.title.trim() || t('Untitled note'), t('Each person keeps their own pin, labels, colour and archive.'), { onLeft: () => navigation.goBack() });
  // Shared with this person as a viewer: its words are read, not changed; where they keep it (pin, colour, labels, archive) is still theirs.
  const viewing = sharing.share?.role === 'viewer' && !!note && note.trashedAt === null;
  const editable = !!note && note.trashedAt === null && note.deletedAt === null && !viewing;
  const handled = editable || viewing;
  // A shared note left empty is never discarded on the way out: it is the others' too.
  const shared = useRef(false);
  shared.current = sharing.share !== null;
  // « Annuler » and « Rétablir »: this session's changes to the note, what is typed saved first (a drawing's strokes keep their own pair).
  const flushTyped = useRef<() => void>(() => undefined);
  const history = useNoteHistory(id, editable && note.kind !== 'drawing', useCallback(() => flushTyped.current(), []));
  // A text note's body: its lines, formatted or plain, saved as they are typed (an edit from another device comes in there too).
  const body = useNoteBody(id, note, hasPeople, history);
  const flushBody = body.flush;
  // The address the caret stands on in an item of the list (the body tells its own): a row over the bar opens it.
  const [itemLink, setItemLink] = useState<string | null>(null);
  // « @word » typed: whom or what to mention rides on the keyboard, over the note's bar.
  const mentionRows = useMentionRows(body.mentionQuery?.query ?? null, body.mention);

  // Bring in an edit from another device to the title when it is not being typed in.
  useEffect(() => {
    if (!note) return;
    if (note.title !== saved.current.title && timers.current.title === undefined) {
      saved.current.title = note.title;
      setTitle(note.title);
    }
  }, [note]);

  const flushTitle = useCallback(
    (value: string) => {
      clearTimeout(timers.current.title);
      timers.current.title = undefined;
      if (saved.current.title === value) return;
      // Another device's edit that landed while typing is merged in, not overwritten.
      const stored = saveTypedText('note', id, 'title', saved.current.title, value);
      saved.current.title = stored;
      if (stored !== value) setTitle(stored);
    },
    [id],
  );

  const editTitle = (value: string) => {
    history.keystroke();
    // A paste the limit cut, which the field does without a word.
    const limit = TEXT_LIMITS.note.title;
    if (value.length >= limit && value.length - title.length > 1) showSnack(cutNotice('Titre', limit), undefined, { tone: 'warning' });
    setTitle(value);
    clearTimeout(timers.current.title);
    timers.current.title = setTimeout(() => flushTitle(value), 350);
  };

  // Save what is typed on the way out, and discard a note left empty.
  const latest = useRef({ title });
  latest.current = { title };
  flushTyped.current = () => {
    flushTitle(latest.current.title);
    flushBody();
  };
  // Leaving the app: what is typed is saved before the last push.
  useEffect(
    () =>
      onBeforePause(() => {
        flushTitle(latest.current.title);
        flushBody();
      }),
    [flushTitle, flushBody],
  );
  useEffect(
    () => () => {
      flushTitle(latest.current.title);
      flushBody();
      if (!shared.current && isEmptyNote(id)) deleteForever([id]);
    },
    [flushTitle, flushBody, id],
  );

  // A protected note: shut, the lock in its place; open, no capture of the screen while it shows.
  const lockOpen = useLockOpen();
  const section = useLockState().section;
  const guarded = isLockedNote(note);
  useSecureWhile(guarded && lockOpen);

  if (!note || note.deletedAt !== null) {
    if (leaving) return <View style={styles.screen} />;
    return (
      <View style={styles.screen}>
        <Ground />
        <TopBar onBack={() => navigation.goBack()} />
        <EmptyState scene="trash" title={t('Not found')} text={t('This note no longer exists.')} />
      </View>
    );
  }

  if (guarded && !lockOpen) return <LockedNote onBack={() => navigation.goBack()} />;

  // Dots and grids lie still over the sheet; ruled papers (lines, Seyès) scroll with the text they rule, from the sheet's top to its foot.
  // A drawing has no lines of text to rule: every paper lies still over its sheet.
  const ruled = isRuledPattern(note.pattern) && note.kind !== 'drawing';
  const backdrop = noteBackdrop(theme.mode, note.color, ruled ? null : note.pattern);
  // The keyboard would cover a sheet opened over a focused field.
  const openSheet = (next: Exclude<Sheets, null>) => {
    Keyboard.dismiss();
    setSheet(next);
  };
  const back = () => navigation.goBack();
  const noteLabels = note.labelIds.map(lid => labels[lid]).filter(l => !!l && l.deletedAt === null);
  const chipsShown = !keyboard && (noteLabels.length > 0 || note.contactIds.length > 0);
  const caretLink = note.kind === 'text' ? body.linkAtCaret : note.kind === 'checklist' ? itemLink : null;
  const caretMention = note.kind === 'text' ? body.mentionAtCaret : null;
  const formatting = note.kind === 'text' && editable ? body.range : null;

  /** Saves what is typed; true when the note is empty, so leaving discards it and there is nothing to undo. */
  const discarding = () => {
    flushTitle(title);
    flushBody();
    return isEmptyNote(id);
  };

  const trash = () => {
    if (discarding()) {
      back();
      return;
    }
    const undo = trashNotes([id]);
    back();
    showSnack(t('Note moved to the bin'), { label: t('Undo'), run: undo }, { tone: 'success' });
  };

  /** Into the protected section, or out of it: the note leaves the screen it was found on, as archiving does. */
  const protect = () => {
    if (discarding()) {
      back();
      return;
    }
    const locking = !guarded;
    const undo = setLocked([id], locking);
    back();
    showSnack(locking ? t('Note protected') : t('Note back among your notes'), { label: t('Undo'), run: undo }, { tone: 'success' });
  };

  const archive = () => {
    if (discarding()) {
      back();
      return;
    }
    const undo = setArchived(id, !note.archived);
    back();
    showSnack(note.archived ? t('Note unarchived') : t('Note archived'), { label: t('Undo'), run: undo }, { tone: 'success' });
  };

  /**
   * « Transformer en collection »: every item an address, a collection of them takes the note's place
   * (the note to the bin), opened over it; else the items that are not links, said in a dialog.
   */
  const toCollection = () => {
    flushTitle(title);
    flushBody();
    const outcome = convertToCollection(id);
    if (outcome.status === 'notLinks') {
      setRefusal(notLinksWords(note.kind, outcome.lines));
      return;
    }
    if (outcome.status !== 'ok') return;
    navigation.replace('Line', { id: outcome.collectionId });
    showSnack(
      listConvertedMessage(outcome.title, outcome.links),
      {
        label: t('Undo'),
        run: () => {
          outcome.undo();
          // Still on the collection: the note comes back in its place.
          const route = navigationRef.isReady() ? navigationRef.getCurrentRoute() : undefined;
          if (route?.name === 'Line' && (route.params as { id?: string } | undefined)?.id === outcome.collectionId) navigationRef.dispatch(StackActions.replace('Note', { id }));
        },
      },
      { tone: 'success' },
    );
  };

  const deleteNow = () => {
    setConfirmForever(false);
    setLeaving(true);
    deleteForever([id]);
    back();
    showSnack(t('Note deleted forever'), undefined, { tone: 'success' });
  };

  const shareText = () => {
    // The words alone: a formatted note's marks and headings stay here.
    const parts = [note.title, note.kind === 'text' ? body.text : ''];
    if (note.kind === 'checklist') {
      const s = useLibraryStore.getState();
      for (const cid of s.checksByNote[id] ?? []) {
        const item = s.checks[cid];
        if (item) parts.push(`${item.checked ? '☑' : '☐'} ${item.text}`);
      }
    }
    Share.share({ message: parts.filter(Boolean).join('\n'), title: note.title || undefined }).catch(() => {});
  };

  // Tasks' form, filled in with the note's words and pointing back at it: its app, else its web app.
  const toTasks = () => {
    const words = title.trim() || (note.kind === 'text' ? (body.text.split('\n').find(line => line.trim())?.trim() ?? '') : '');
    openInApp('tasks', newTaskPlace(taskQuery(words, id))).catch(() => undefined);
  };

  return (
    <NoteHistoryContext.Provider value={history}>
      <View style={[styles.screen, backdrop]}>
        <Grain />
        <TopBar
          onBack={back}
          actions={
            handled ? (
              <>
                <SharedFacesButton share={sharing.share} onPress={sharing.open} ring={backdrop.backgroundColor} />
                <IconButton
                  icon="pin"
                  label={note.pinned ? t('Unpin') : t('Pin')}
                  selected={note.pinned}
                  tone="ink"
                  shape={0}
                  onPress={() => setPinned(id, !note.pinned)}
                />
                <IconButton icon={note.archived ? 'unarchive' : 'archive'} shape={1} label={note.archived ? t('Unarchive') : t('Archive')} onPress={archive} />
              </>
            ) : null
          }
        />
        {viewing && sharing.share ? (
          <View style={styles.trashBanner}>
            <AppText variant="meta" style={styles.trashText}>
              {t('{owner} shares this note with you: you can view it.', { owner: sharing.share.owner.name })}
            </AppText>
          </View>
        ) : !editable ? (
          <View style={styles.trashBanner}>
            <AppText variant="meta" style={styles.trashText}>
              {t('A note in the bin can’t be edited.')}
            </AppText>
            <Button kind="tonal" label={t('Restore')} icon="restore" onPress={() => restoreNotes([id])} />
          </View>
        ) : null}
        <KeyboardAvoidingView behavior="padding" style={styles.fill}>
          <EdgeScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <PhotoGrid noteId={id} editable={editable} />
            <View style={styles.text}>
              <TextInput
                ref={titleGrowing.attach}
                value={title}
                onChangeText={editTitle}
                onBlur={() => flushTitle(title)}
                editable={editable}
                // Read only (shared to view, in the bin): no « Titre » inviting words that cannot be typed.
                placeholder={editable ? t('Title') : undefined}
                placeholderTextColor={theme.color.inkFaint}
                selectionColor={theme.color.highlight}
                selectionHandleColor={theme.color.focus}
                cursorColor={theme.color.focus}
                multiline
                submitBehavior="blurAndSubmit"
                autoFocus={focus === 'title'}
                style={[variantStyle(theme, 'editorTitle'), styles.title, note.kind === 'text' ? styles.textTitle : null]}
                maxLength={TEXT_LIMITS.note.title}
                accessibilityLabel={t('Title')}
              />
              {note.kind === 'drawing' ? (
                <DrawingSheet noteId={id} editable={editable} />
              ) : note.kind === 'text' ? (
                <View style={styles.writing}>
                  {ruled ? <View pointerEvents="none" style={[styles.paper, { top: -BODY_RULE.pitch * RULED_REACH }, patternBackdrop(theme.mode, note.pattern, BODY_RULE)]} /> : null}
                  <RichBody editor={body} editable={editable} autoFocus={focus === 'body'} style={styles.body} />
                </View>
              ) : (
                <View style={styles.writing}>
                  {ruled ? <View pointerEvents="none" style={[styles.paper, { top: -CHECK_RULE.pitch * RULED_REACH }, patternBackdrop(theme.mode, note.pattern, CHECK_RULE)]} /> : null}
                  <ChecklistEditor noteId={id} editable={editable} autoFocusFirst={focus === 'check'} onLinkAtCaret={setItemLink} />
                </View>
              )}
            </View>
            {/* The events that mention the note, in Agenda. */}
            {keyboard ? null : <EventsMentioning type="note" id={id} />}
          </EdgeScrollView>
          {/* What the note wears, at its foot above the bar that changes it, as on its card (aside while typing): the two are one footer, its edge on top. */}
          {chipsShown ? (
            <View style={styles.chips}>
              {noteLabels.map(label => (
                <Tappable key={label!.id} onPress={() => openSheet('labels')} disabled={!handled} ownDisabled hitSlop={CHIP_SLOP} style={[styles.chip, CHIP, { borderColor: theme.color.outline }]} accessibilityLabel={t('Label {name}', { name: label!.name })}>
                  <LabelMark name={label!.name} color={label!.color} />
                </Tappable>
              ))}
              <PeopleChips ids={note.contactIds} />
            </View>
          ) : null}
          {body.mentionQuery && editable ? (
            <MentionSuggestions
              rows={mentionRows}
              label={t('Mention a contact or an event')}
              empty={mentionRows.length === 0 && !/\s/.test(body.mentionQuery.query) ? (body.mentionQuery.query.trim() ? t('No contact or event goes by that name.') : t('No contacts yet.')) : null}
            />
          ) : null}
          {/* Lifted onto the keyboard, the bar is already clear of the gesture bar: no second inset. */}
          <View style={[chipsShown ? null : styles.toolbarEdge, { paddingBottom: keyboard ? 0 : insets.bottom }]}>
            {/* Words selected in the text: the bar turns into their formatting in place, and back once nothing is selected. */}
            <View style={styles.toolbarSlot}>
              <LayoutAnimationConfig skipEntering>
                {formatting ? (
                  <Animated.View key="format" entering={BAR_IN} exiting={BAR_OUT} style={styles.toolbarRow} accessibilityRole="toolbar" accessibilityLabel={t('Formatting')}>
                    <FormatBar lines={body.lines} range={formatting} onFormat={body.format} />
                  </Animated.View>
                ) : (
                  <Animated.View key="note" entering={BAR_IN} exiting={BAR_OUT} style={styles.toolbarRow}>
                    {handled ? (
                      <>
                        {/* A viewer adds nothing to it: its colour and labels are still their own. */}
                        {editable ? <IconButton icon="plus" label={t('Add')} onPress={() => openSheet('add')} shape={0} /> : null}
                        <IconButton icon="palette" label={t('Colour and paper')} onPress={() => openSheet('color')} shape={1} />
                        <IconButton icon="tag" label={tc('notes', 'Labels')} onPress={() => openSheet('labels')} shape={2} />
                      </>
                    ) : (
                      // In the bin nothing is edited: the note comes back (the banner) or goes for good.
                      <IconButton icon="trash" label={t('Delete forever')} onPress={() => setConfirmForever(true)} shape={0} />
                    )}
                    {/* The date, until something is done to the note: then « Annuler » and « Rétablir » take its place for the session, as in Keep, each disabled at its end of the history.
                        What the caret stands on (an address, a mention) takes the middle while it is there: the bar keeps its height and its buttons, so nothing jumps. */}
                    <View style={styles.middle}>
                      {caretMention && editable ? (
                        <Animated.View key="mention" entering={BAR_IN} exiting={BAR_OUT} style={styles.middleRow}>
                          {caretMention.type === 'event' ? (
                            // The caret on an event: a tap away in Agenda.
                            <CaretChip icon="calendar" text={mentionName(caretMention)} label={t('Open {name} in {app}', { name: mentionName(caretMention), app: APPS.calendar.name })} onPress={() => openInApp('calendar', eventPlace(caretMention.id)).catch(() => undefined)} />
                          ) : (
                            // The caret on a mention: its person, a tap away in Contacts.
                            <CaretChip icon="person" text={mentionName(caretMention)} label={t('Open {name} in {app}', { name: mentionName(caretMention), app: APPS.contacts.name })} onPress={() => openInApp('contacts', contactPlace(caretMention.id)).catch(() => undefined)} />
                          )}
                        </Animated.View>
                      ) : caretLink ? (
                        <Animated.View key="link" entering={BAR_IN} exiting={BAR_OUT} style={styles.middleRow}>
                          <CaretLink href={caretLink} />
                        </Animated.View>
                      ) : history.started ? (
                        <Animated.View key="history" entering={BAR_IN} exiting={BAR_OUT} style={styles.middleRow}>
                          <IconButton icon="undo" label={t('Undo')} shape={3} disabled={!history.canUndo} onPress={history.undo} />
                          <IconButton icon="undo" label={t('Redo')} shape={0} disabled={!history.canRedo} onPress={history.redo} style={styles.mirrored} />
                        </Animated.View>
                      ) : (
                        <Animated.View key="date" entering={BAR_IN} exiting={BAR_OUT} style={styles.middleRow}>
                          <AppText variant="meta" style={styles.edited} numberOfLines={1}>
                            {formatEdited(edited, now)}
                          </AppText>
                        </Animated.View>
                      )}
                    </View>
                    {handled ? (
                      <IconButton icon="more" label={t('More actions')} shape={1} onPress={() => {
                          Keyboard.dismiss();
                          setMenu(true);
                        }} />
                    ) : (
                      <View style={styles.toolbarEnd} />
                    )}
                  </Animated.View>
                )}
              </LayoutAnimationConfig>
            </View>
          </View>
        </KeyboardAvoidingView>

        <Menu
          visible={menu}
          onDismiss={() => setMenu(false)}
          bottom={56}
          items={
            viewing
              ? // A viewer's: with whom it is shared, and leaving it.
                [...(sharing.item ? [sharing.item] : []), ...(sharing.leave ? [sharing.leave] : [])]
              : [
                ...(sharing.item ? [sharing.item] : []),
                // A drawing's words are its title alone: there is nothing to share as text (as on the web, where it has no « Copier le texte »).
                ...(note.kind === 'drawing' ? [] : [{ label: t('Share'), icon: 'share' as const, onPress: shareText }]),
                {
                  label: t('Duplicate'),
                  icon: 'copy',
                  // An empty note's copy would be discarded the moment it was left: nothing to duplicate yet.
                  disabled: !canDuplicate(id, { title, body: body.text }),
                  onPress: () => {
                    flushTitle(title);
                    flushBody();
                    if (!canDuplicate(id)) return;
                    const copy = duplicateNote(id);
                    // As on the web: the copy is a tap away, opened over this note (Back comes back to it).
                    if (copy) showSnack(t('Note duplicated'), { label: t('Open'), run: () => navigationRef.isReady() && navigationRef.dispatch(StackActions.push('Note', { id: copy })) }, { tone: 'success' });
                  },
                },
                // A checklist's items, or a text note's lines, all addresses: a collection of them.
                ...(note.kind === 'text' || note.kind === 'checklist'
                  ? [{ label: t('Turn into a collection'), icon: 'collections' as const, disabled: !(convertible || (note.kind === 'text' && body.text.trim().length > 0)), onPress: toCollection }]
                  : []),
                // Reminders are Tasks': its form, filled in with the note and pointing back at it, saved there or not at all.
                ...(editable && tasksRuns && note.kind !== 'links' ? [{ label: t('Add to {app}', { app: APPS.tasks.name }), icon: 'boxChecked' as const, onPress: toTasks }] : []),
                // The protected section, while Réglages has it on; « Non classé » never leaves the board.
                ...(editable && (section || guarded) ? [guarded ? { label: t('Stop protecting'), icon: 'unlock' as const, onPress: protect } : { label: t('Protect'), icon: 'lock' as const, onPress: protect }] : []),
                // A member's « Supprimer » is « Quitter »: the owner's note stays theirs.
                sharing.leave ?? { label: t('Delete'), icon: 'trash', onPress: trash, danger: true },
              ]
          }
        />
        <NoteColorSheet
          visible={sheet === 'color'}
          color={note.color}
          pattern={note.pattern}
          onDismiss={() => setSheet(null)}
          onColor={color => setColor(id, color)}
          onPattern={pattern => setPattern(id, pattern)}
        />
        <LabelsSheet visible={sheet === 'labels'} selected={note.labelIds} onDismiss={() => setSheet(null)} onChange={ids => setLabels(id, ids)} />
        <PeopleSheet visible={sheet === 'people'} selected={note.contactIds} onDismiss={() => setSheet(null)} onChange={ids => setPeople('note', id, ids)} />
        <Sheet visible={sheet === 'add'} onDismiss={() => setSheet(null)}>
          <ListRow
            icon="camera"
            title={t('Take a photo')}
            onPress={async () => {
              setSheet(null);
              const outcome = await pickInto(id, 'camera');
              if (outcome.status === 'error') showSnack(outcome.message, undefined, { tone: 'error' });
            }}
          />
          <ListRow
            icon="image"
            title={t('Add an image')}
            onPress={async () => {
              setSheet(null);
              const outcome = await pickInto(id, 'gallery');
              if (outcome.status === 'error') showSnack(outcome.message, undefined, { tone: 'error' });
            }}
          />
          {peopleHere || note.contactIds.length > 0 ? (
            <ListRow icon="personPlus" title={t('People')} supporting={t('Who it is for, or about')} onPress={() => setSheet('people')} />
          ) : null}
          {note.kind === 'text' ? (
            <ListRow
              icon="checklist"
              title={t('Checkboxes')}
              supporting={t('Each line becomes an item')}
              onPress={() => {
                flushBody();
                convertToChecklist(id);
                setSheet(null);
              }}
            />
          ) : note.kind === 'checklist' ? (
            <ListRow
              icon="note"
              title={t('Hide checkboxes')}
              supporting={t('The list turns back into text')}
              onPress={() => {
                convertToText(id);
                setSheet(null);
              }}
            />
          ) : null}
        </Sheet>
        <Dialog
          visible={confirmForever}
          title={t('Delete forever?')}
          message={t('This note will disappear from all your devices. This can’t be undone.')}
          confirmLabel={t('Delete')}
          danger
          onCancel={() => setConfirmForever(false)}
          onConfirm={deleteNow}
        />
        {sharing.sheet}
        {/* « Transformer en collection » refused: which items are not links, and one « OK ». */}
        <Dialog visible={refusal !== null} title={refusal?.title ?? ''} message={refusal?.message} confirmLabel={t('OK')} cancelLabel={null} onConfirm={closeRefusal} onCancel={closeRefusal}>
          <View style={styles.refusal}>
            {(refusal?.items ?? []).map((item, index) => (
              <AppText key={`${index}:${item}`} variant="body" numberOfLines={2}>
                {`• ${item}`}
              </AppText>
            ))}
            {refusal?.more ? <AppText variant="meta">{refusal.more}</AppText> : null}
          </View>
        </Dialog>
      </View>
    </NoteHistoryContext.Provider>
  );
}

/** habits-garden's chips: neighbours never share a shape. */
const CHIP = corners(SHAPES.chip);
/** A 40 high chip reaches 48 under a finger, within the 8 between chips. */
const CHIP_SLOP = 4;

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.paper },
    fill: { flex: 1 },
    // The items that are not links, one a line under the refusal's message.
    refusal: { gap: 4 },
    // At least as tall as the screen, so a ruled paper runs on to its foot; the sheet cuts it.
    content: { flexGrow: 1, overflow: 'hidden' },
    text: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 8 },
    title: { paddingVertical: 8, paddingHorizontal: 0, color: theme.color.ink },
    // A text note's title ends on the body's rules, then one line is skipped: on every paper, so picking one never moves the words.
    textTitle: { paddingBottom: 16 },
    writing: { flexGrow: 1, paddingBottom: 32 },
    paper: { position: 'absolute', left: -16, right: -16, bottom: 0 },
    // A press anywhere under the text writes at its end.
    body: { flexGrow: 1, paddingVertical: 8, paddingHorizontal: 0, minHeight: 200, color: theme.color.ink },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, ...footEdge(theme) },
    chip: { minHeight: 40, borderWidth: 1, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
    toolbarEdge: footEdge(theme),
    // The note's actions and the selection's formatting take turns in it, laid over each other while one fades into the other.
    toolbarSlot: { height: 56 },
    toolbarRow: { ...StyleSheet.absoluteFill, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
    // Between the bar's two groups: the date, or the history's pair, one fading into the other in place.
    middle: { flex: 1, alignSelf: 'stretch' },
    middleRow: { ...StyleSheet.absoluteFill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
    edited: { flex: 1, textAlign: 'center' },
    // « Rétablir » is undo's glyph, mirrored.
    mirrored: { transform: [{ scaleX: -1 }] },
    // As wide as the pebble on the left, so the date sits in the middle of the bar.
    toolbarEnd: { width: 48 },
    trashBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: theme.color.paperHigh },
    trashText: { flex: 1 },
  });
