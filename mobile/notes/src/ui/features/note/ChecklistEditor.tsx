/**
 * The checklist editor, with Keep's keyboard habits: Enter splits the item at the caret (what
 * follows starts the next one), Backspace at the start of an item joins it to the one above (an
 * empty one goes), a multi-line paste becomes several items, and × offers the item back.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, Keyboard, Linking, StyleSheet, TextInput, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { LayoutAnimationConfig, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, type AnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useShallow } from 'zustand/react/shallow';

import { noteBackdrop } from '@unlease/design/backgrounds';
import { GEOMETRY } from '@unlease/design/palette';
import { SHAPES } from '@unlease/design/shapes';
import { t } from '@unlease/core/i18n';
import { plural } from '@unlease/core/services/format';
import { lineLinkAt } from '@unlease/core/services/url';
import { TEXT_LIMITS } from '@unlease/notes/sync/types';
import { addCheck, deleteCheck, mergeIntoPrevious, moveCheck, pasteChecks, saveTypedText, splitCheck, toggleCheck } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { setTickedFolded, useTickedFolded } from '@app/store/tickedFoldStore';
import { useNoteHistoryContext } from '@app/hooks/useNoteHistory';
import { showSnack } from '@shared/app/store/uiStore';
import { haptic } from '@shared/platform/haptics';

import { AnimatedOrganic, AppText, Checkbox, Grain, Icon, IconButton, Organic, Tappable } from '../../components';
import { useGrowingInput } from '@shared/ui/components/useGrowingInput';
import { LinkedWords } from './noteText';
import { duration, listIn, listInAtOnce, listMove, listOut, spatial, standard } from '@shared/ui/theme/motion';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import { variantStyle } from '@shared/ui/theme/typography';

type InputRef = React.ComponentRef<typeof TextInput>;

/** Items glide to their new place when one is ticked, added, removed or dropped (the suite's list motion); an item typed fades in at once, under the caret. */
const ROW_MOVE = listMove;
const ROW_IN = listInAtOnce;
/** The ticked group (and what arrives in it) comes in once the open list has closed ranks above it. */
const ROW_IN_LATE = listIn;
/** Out of the way before the next item slides into its place. */
const ROW_OUT = listOut;
/**
 * A long list opens at once: its first draw holds a screenful of items (an item is a 48 row at least)
 * and a few more; the others follow once that is on screen, a batch at a time, with no motion.
 */
const ROW_PITCH = 48;
const FIRST_SLACK = 4;
const REST_AFTER_MS = 60;
const ROWS_PER_BATCH = 40;
/** Two Enters closer than this are one press echoed (a hardware key submits on its press and again in the next item). */
const SPLIT_ECHO_MS = 150;

/** An item to focus once its input exists, and where its caret goes. */
interface Focus {
  readonly id: string;
  readonly caret: number | 'end';
}

/** × on an item: it goes, and the slip offers it back (the keyboard would cover the slip). */
function removeItem(id: string): void {
  Keyboard.dismiss();
  showSnack(t('Item deleted'), { label: t('Undo'), run: deleteCheck(id) }, { tone: 'success' });
}

export interface ChecklistEditorProps {
  readonly noteId: string;
  readonly editable: boolean;
  /** For a checklist just created from the board. */
  readonly autoFocusFirst?: boolean;
  /** The address the caret stands on in an item (null once it leaves it): the screen offers to open it (`CaretLink`). */
  readonly onLinkAtCaret?: (href: string | null) => void;
}

function ChecklistEditorComponent({ noteId, editable, autoFocusFirst = false, onLinkAtCaret }: ChecklistEditorProps) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const { open, done } = useLibraryStore(
    useShallow(s => {
      const ids = s.checksByNote[noteId] ?? [];
      const openIds: string[] = [];
      const doneIds: string[] = [];
      for (const id of ids) {
        const item = s.checks[id];
        if (!item) continue;
        (item.checked ? doneIds : openIds).push(id);
      }
      return { open: openIds.join(','), done: doneIds.join(',') };
    }),
  );
  // An item taken up is a strip of the note's own paper lifted off it, so it hides what it passes over.
  const color = useLibraryStore(s => s.notes[noteId]?.color ?? null);
  const paper = useMemo(() => [noteBackdrop(theme.mode, color, null), corners(SHAPES.tab), { boxShadow: theme.lift.raised }], [theme, color]);
  // One item is taken up at a time, and follows `drag`; one just dropped settles into its slot by `settle`.
  // Kept here rather than on every item, which a long list would pay for as it opens.
  const drag = useSharedValue(0);
  const settle = useSharedValue(0);
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value }] }));
  const settleStyle = useAnimatedStyle(() => ({ transform: [{ translateY: settle.value }] }));
  const openIds = useMemo(() => (open ? open.split(',') : []), [open]);
  const doneIds = useMemo(() => (done ? done.split(',') : []), [done]);
  // The ticked group folded or open as this phone last left it, for this list.
  const showDone = !useTickedFolded(noteId);
  // How many items are drawn (open ones first, then the ticked ones): all of them once the list is whole.
  const firstRows = useMemo(() => Math.ceil(Dimensions.get('window').height / ROW_PITCH) + FIRST_SLACK, []);
  const drawable = openIds.length + (showDone ? doneIds.length : 0);
  const [limit, setLimit] = useState(() => (drawable <= firstRows ? Infinity : firstRows));
  // Items come in and glide once the list has been drawn whole: those drawn to fill it just appear.
  const [moving, setMoving] = useState(limit === Infinity);
  useEffect(() => {
    if (limit === Infinity) {
      setMoving(true);
      return;
    }
    const timer = setTimeout(() => setLimit(n => (n + ROWS_PER_BATCH >= drawable ? Infinity : n + ROWS_PER_BATCH)), moving ? 0 : REST_AFTER_MS);
    return () => clearTimeout(timer);
  }, [limit, drawable, moving]);
  const toggleDone = useCallback(() => {
    // A long ticked group unfolds as the list opens: a screenful, then the rest.
    if (!showDone && doneIds.length > firstRows) setLimit(openIds.length + firstRows);
    setTickedFolded(noteId, showDone);
  }, [showDone, doneIds.length, openIds.length, firstRows, noteId]);
  const shownOpen = limit >= openIds.length ? openIds : openIds.slice(0, limit);
  const openWhole = shownOpen === openIds;
  const shownDone = !showDone ? [] : limit === Infinity ? doneIds : doneIds.slice(0, Math.max(0, limit - openIds.length));
  const inputs = useRef(new Map<string, InputRef>());
  const pendingFocus = useRef<Focus | null>(autoFocusFirst && openIds[0] ? { id: openIds[0], caret: 'end' } : null);
  const rows = useRef(new Map<string, { y: number; height: number }>());
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  // A dropped item is drawn afresh in its new place (a new key), starting where the finger let it go;
  // while it is held, its old self leaves without a fade, so nothing is seen twice.
  const [held, setHeld] = useState<string | null>(null);
  // An object each time, so the same item dropped twice settles twice.
  const [dropped, setDropped] = useState<{ readonly id: string } | null>(null);
  const [generations, setGenerations] = useState<ReadonlyMap<string, number>>(new Map());
  useEffect(() => {
    if (!dropped) return;
    // Dropped: it finishes the way into its slot from where the finger let it go.
    settle.value = withSpring(0, spatial);
    const timer = setTimeout(() => setDropped(null), 600);
    return () => clearTimeout(timer);
  }, [dropped, settle]);

  // Focus an item just created, split off or joined, once its input exists, the caret where the gesture left it.
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target || !inputs.current.has(target.id)) return;
    pendingFocus.current = null;
    setTimeout(() => {
      const input = inputs.current.get(target.id);
      if (!input) return;
      input.focus();
      const caret = target.caret === 'end' ? useLibraryStore.getState().checks[target.id]?.text.length ?? 0 : target.caret;
      input.setSelection(caret, caret);
    }, 30);
  });

  const register = useCallback((id: string, ref: InputRef | null) => {
    if (ref) inputs.current.set(id, ref);
    else inputs.current.delete(id);
  }, []);

  const addAfter = useCallback(
    (afterId: string | null, text = '') => {
      const id = addCheck(noteId, text, afterId);
      pendingFocus.current = { id, caret: 'end' };
      return id;
    },
    [noteId],
  );

  /**
   * Enter: the caret starts the new item. A hardware Enter (a keyboard, adb) submits twice, on its
   * press and in the item it moved to: a second Enter sooner than a hand can press one is that echo.
   */
  const lastSplit = useRef(0);
  const split = useCallback((id: string, text: string, caret: number) => {
    const now = Date.now();
    if (now - lastSplit.current < SPLIT_ECHO_MS) return;
    lastSplit.current = now;
    const next = splitCheck(id, text, caret);
    if (next) pendingFocus.current = { id: next, caret: 0 };
  }, []);

  /** Backspace at the start of an item: it joins the open item above, the caret where the two meet. */
  const mergeUp = useCallback(
    (id: string, text: string) => {
      const index = openIds.indexOf(id);
      const previous = index > 0 ? openIds[index - 1] : undefined;
      if (previous) pendingFocus.current = { id: previous, caret: mergeIntoPrevious(previous, id, text) };
    },
    [openIds],
  );

  /** Backspace on an empty item: it goes, the caret ends the item above (or starts the one below). */
  const removeEmpty = useCallback(
    (id: string) => {
      const index = openIds.indexOf(id);
      const previous = index > 0 ? openIds[index - 1] : undefined;
      const next = openIds[index + 1];
      deleteCheck(id);
      if (previous) pendingFocus.current = { id: previous, caret: 'end' };
      else if (next) pendingFocus.current = { id: next, caret: 0 };
    },
    [openIds],
  );

  /** A multi-line paste: one write, the caret at the end of the last new item. */
  const pasteLines = useCallback((id: string, since: string, lines: string[]) => {
    const { text, ids } = pasteChecks(id, since, lines);
    const last = ids[ids.length - 1];
    if (last) pendingFocus.current = { id: last, caret: 'end' };
    return text;
  }, []);

  const onLayoutRow = useCallback((id: string, event: LayoutChangeEvent) => {
    rows.current.set(id, { y: event.nativeEvent.layout.y, height: event.nativeEvent.layout.height });
  }, []);

  /** `y` is relative to the list; returns an index into `openIds`. */
  const indexAt = useCallback(
    (y: number) => {
      let index = 0;
      for (const id of openIds) {
        const row = rows.current.get(id);
        if (row && y > row.y + row.height / 2) index += 1;
      }
      return index;
    },
    [openIds],
  );

  /** Where a held item stands in the list: its top as last laid out, moved by the finger. */
  const heldAt = (id: string, moved: number): number => (rows.current.get(id)?.y ?? 0) + moved;
  const onDrag = useCallback((id: string, moved: number) => setDropIndex(indexAt(heldAt(id, moved))), [indexAt]);
  const onHold = useCallback((id: string | null) => {
    setHeld(id);
    if (!id) setDropIndex(null);
  }, []);

  const onDrop = useCallback(
    (id: string, moved: number) => {
      const y = heldAt(id, moved);
      setDropIndex(null);
      const target = indexAt(y);
      const from = openIds.indexOf(id);
      if (target === from || target === from + 1) {
        // Let go over its own place: it eases back still lifted, then lies down.
        setTimeout(() => setHeld(current => (current === id ? null : current)), duration.medium);
        return;
      }
      setHeld(null);
      const before = target > 0 ? openIds[target - 1] ?? null : null;
      const after = openIds[target] ?? null;
      // Where its top will be once the others have moved: under the item it follows, or on the one it precedes.
      const own = rows.current.get(id);
      const above = target > from ? rows.current.get(openIds[target - 1] ?? '') : undefined;
      const below = target <= from ? rows.current.get(openIds[target] ?? '') : undefined;
      const top = above && own ? above.y + above.height - own.height : below ? below.y : y;
      // Drawn first where it was let go, before it settles.
      settle.value = y - top;
      setDropped({ id });
      setGenerations(current => new Map(current).set(id, (current.get(id) ?? 0) + 1));
      moveCheck(id, before === id ? null : before, after === id ? null : after);
    },
    [indexAt, openIds, settle],
  );

  const indicatorTop = (() => {
    if (dropIndex === null) return null;
    const id = openIds[dropIndex] ?? openIds[openIds.length - 1];
    const row = id ? rows.current.get(id) : undefined;
    if (!row) return null;
    return dropIndex < openIds.length ? row.y : row.y + row.height;
  })();

  return (
    // The list as it opens is simply there; what changes after it moves.
    <LayoutAnimationConfig skipEntering skipExiting>
      <View>
        <View>
          {shownOpen.map(id => (
            <OpenRow
              key={`${id}:${generations.get(id) ?? 0}`}
              id={id}
              moving={moving}
              held={held === id}
              settling={dropped?.id === id}
              dragStyle={dragStyle}
              settleStyle={settleStyle}
              drag={drag}
              onLayoutRow={onLayoutRow}
              editable={editable}
              register={register}
              onSplit={split}
              onMergeUp={mergeUp}
              onEmptyBackspace={removeEmpty}
              onPasteLines={pasteLines}
              onDrag={onDrag}
              onDrop={onDrop}
              onHold={onHold}
              onLinkAtCaret={onLinkAtCaret}
              paper={paper}
            />
          ))}
          {indicatorTop !== null ? <View pointerEvents="none" style={[styles.indicator, { top: indicatorTop - 1, backgroundColor: theme.color.ink }]} /> : null}
        </View>
        {editable && openWhole ? (
          <Animated.View layout={ROW_MOVE}>
            <Tappable onPress={() => addAfter(openIds[openIds.length - 1] ?? null)} accessibilityLabel={t('Add an item')} style={styles.addRow}>
              <View style={styles.gripSpace} />
              <View style={styles.addIcon}>
                <Icon name="plus" size={20} color={theme.color.inkMuted} />
              </View>
              <AppText variant="body" color={theme.color.inkMuted} style={styles.columnText}>
                {t('List item')}
              </AppText>
            </Tappable>
          </Animated.View>
        ) : null}
        {doneIds.length > 0 && openWhole ? (
          <Animated.View layout={ROW_MOVE} entering={moving ? ROW_IN_LATE : undefined} exiting={ROW_OUT} style={styles.doneSection}>
            <Tappable onPress={toggleDone} accessibilityLabel={showDone ? t('Hide ticked items') : t('Show ticked items')} style={styles.doneHeader}>
              {/* The chevron in the boxes' column, the count on the items' words. */}
              <View style={styles.gripSpace} />
              <View style={styles.addIcon}>
                <Chevron open={showDone} color={theme.color.inkMuted} />
              </View>
              <AppText variant="metaStrong" style={styles.columnText}>
                {plural(doneIds.length, 'ticked item', 'ticked items')}
              </AppText>
            </Tappable>
            {shownDone.map(id => (
              <Animated.View key={id} layout={ROW_MOVE} entering={moving ? ROW_IN_LATE : undefined} exiting={ROW_OUT}>
                <DoneRow id={id} editable={editable} />
              </Animated.View>
            ))}
          </Animated.View>
        ) : null}
      </View>
    </LayoutAnimationConfig>
  );
}

type Motion = AnimatedStyle<ViewStyle>;

interface OpenRowProps extends Omit<CheckRowProps, 'motion' | 'raised'> {
  /** The list is whole: an item new to it comes in. */
  readonly moving: boolean;
  readonly held: boolean;
  /** Just dropped, it settles into its slot. */
  readonly settling: boolean;
  readonly dragStyle: Motion;
  readonly settleStyle: Motion;
  readonly onLayoutRow: (id: string, event: LayoutChangeEvent) => void;
  /** The paper an item taken up is drawn on. */
  readonly paper: StyleProp<ViewStyle>;
}

/** An open item in its slot, kept from drawing again while the list around it fills or changes. */
const OpenRow = memo(function OpenRowView({ moving, held, settling, dragStyle, settleStyle, onLayoutRow, paper, ...row }: OpenRowProps) {
  const styles = useThemedStyles(makeStyles);
  const raised = held || settling;
  const { id } = row;
  return (
    <Animated.View
      layout={ROW_MOVE}
      entering={!moving || settling ? undefined : ROW_IN}
      exiting={held ? undefined : ROW_OUT}
      onLayout={event => onLayoutRow(id, event)}
      // Held or settling, it rides above every other item, those after it included.
      style={raised ? styles.above : undefined}
    >
      <CheckRow {...row} motion={held ? dragStyle : settling ? settleStyle : null} raised={raised ? paper : null} />
    </Animated.View>
  );
});

/** The group's chevron turns a quarter as it opens or folds. */
function Chevron({ open, color }: { open: boolean; color: string }) {
  const turn = useSharedValue(open ? 0 : -90);
  useEffect(() => {
    turn.value = withTiming(open ? 0 : -90, { duration: duration.short, easing: standard });
  }, [open, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return (
    <Animated.View style={style}>
      <Icon name="chevronDown" size={20} color={color} />
    </Animated.View>
  );
}

interface CheckRowProps {
  readonly id: string;
  readonly editable: boolean;
  readonly register: (id: string, ref: InputRef | null) => void;
  /** Enter: what the field holds, to cut at the caret. */
  readonly onSplit: (id: string, text: string, caret: number) => void;
  /** Backspace at the start of an item that holds text. */
  readonly onMergeUp: (id: string, text: string) => void;
  readonly onEmptyBackspace: (id: string) => void;
  /** Returns the item's own text once written. */
  readonly onPasteLines: (id: string, since: string, lines: string[]) => string;
  /** How far the finger has moved the held item. */
  readonly onDrag: (id: string, moved: number) => void;
  readonly onDrop: (id: string, moved: number) => void;
  /** Taken up (its id) or let go without a drop (null). */
  readonly onHold: (id: string | null) => void;
  readonly onLinkAtCaret?: (href: string | null) => void;
  /** The list's offset of the item held (`drag`), written by this item's grip. */
  readonly drag: SharedValue<number>;
  /** Held or settling: how it moves (the held item's or the settling one's), none for any other. */
  readonly motion: Motion | null;
  /** Taken up or settling: the paper it is drawn on. */
  readonly raised: StyleProp<ViewStyle> | null;
}

/** An address in a ticked item, tapped: the browser, or a slip when nothing opens it. */
const openAddress = (href: string): void => {
  Linking.openURL(href).catch(() => showSnack(t('Couldn’t open this link'), undefined, { tone: 'error' }));
};

const CheckRow = memo(function CheckRowView({ id, editable, register, onSplit, onMergeUp, onEmptyBackspace, onPasteLines, onDrag, onDrop, onHold, onLinkAtCaret, drag, motion, raised }: CheckRowProps) {
  // A long item wraps onto more lines, which stay still as one is added.
  const growing = useGrowingInput();
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const item = useLibraryStore(s => s.checks[id]);
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(item?.text ?? '');
  // The address the caret stands on, told to the screen while the item holds the caret (`CaretLink`).
  const typedNow = useRef(draft);
  typedNow.current = draft;
  const toldLink = useRef(false);
  const tellLink = (): void => {
    if (!onLinkAtCaret) return;
    const { start, end } = selection.current;
    const href = start === end ? lineLinkAt(typedNow.current, start) : null;
    if (href === null && !toldLink.current) return;
    toldLink.current = href !== null;
    onLinkAtCaret(href);
  };
  // The tick is drawn first, then the item leaves for the ticked group: it fades out ticked, one frame later.
  const [ticked, setTicked] = useState(false);
  const tick = useCallback(() => {
    setTicked(true);
    requestAnimationFrame(() => toggleCheck(id));
  }, [id]);
  const lastSaved = useRef(item?.text ?? '');
  // The note editor's « Annuler » and « Rétablir »: a key tells it of typing, and a step taken back shows even in the item being typed in.
  const history = useNoteHistoryContext();
  const replays = history?.replays ?? 0;
  const seenReplays = useRef(replays);
  /** The caret as the field last reported it; the native side reports only a change from 0, 0. */
  const selection = useRef({ start: 0, end: 0 });

  // Follow edits that arrive from another device, unless this row is being typed in; a step undone or redone shows at once.
  useEffect(() => {
    const replayed = seenReplays.current !== replays;
    seenReplays.current = replays;
    if ((!focused || replayed) && item && item.text !== lastSaved.current) {
      lastSaved.current = item.text;
      setDraft(item.text);
    }
  }, [item, focused, replays]);

  const save = useCallback(
    (text: string) => {
      // An edit from another device since the last keystroke is merged in, not overwritten.
      const stored = saveTypedText('check', id, 'text', lastSaved.current, text);
      lastSaved.current = stored;
      if (stored !== text) setDraft(stored);
      return stored;
    },
    [id],
  );

  // Enter cuts the item at the caret, once what is typed is saved (merged with any edit from elsewhere).
  const split = () => {
    const text = save(draft);
    const caret = Math.min(selection.current.start, text.length);
    lastSaved.current = text.slice(0, caret);
    setDraft(lastSaved.current);
    onSplit(id, text, caret);
  };

  const grip = Gesture.Pan()
    .activateAfterLongPress(220)
    .onStart(() => {
      drag.value = 0;
      runOnJS(haptic)('pick');
      runOnJS(onHold)(id);
    })
    .onUpdate(event => {
      drag.value = event.translationY;
      runOnJS(onDrag)(id, event.translationY);
    })
    .onEnd(event => {
      runOnJS(onDrop)(id, event.translationY);
      // A drop that moves it redraws it in its new place; one that does not lets it ease back, after a beat.
      drag.value = withDelay(80, withSpring(0, spatial));
    })
    .onFinalize((_event, success) => {
      if (success) return;
      runOnJS(onHold)(null);
      drag.value = withSpring(0, spatial);
    });

  if (!item) return null;
  return (
    <AnimatedOrganic style={[styles.row, raised, motion]}>
      {raised ? (
        <Organic style={[StyleSheet.absoluteFill, styles.grain]} pointerEvents="none">
          <Grain />
        </Organic>
      ) : null}
      {editable ? (
        <GestureDetector gesture={grip}>
          <View style={styles.grip} accessibilityLabel={t('Hold to move')} accessible>
            <Icon name="grip" size={18} color={theme.color.inkFaint} />
          </View>
        </GestureDetector>
      ) : (
        <View style={styles.gripSpace} />
      )}
      <View style={styles.box}>
        <Checkbox checked={ticked} onToggle={tick} label={item.text ? t('Tick {item}', { item: item.text }) : t('Tick the item')} disabled={!editable} recede />
      </View>
      <TextInput
        ref={ref => {
          register(id, ref);
          growing.attach(ref);
        }}
        editable={editable}
        multiline
        submitBehavior="submit"
        onSubmitEditing={split}
        onSelectionChange={event => {
          selection.current = event.nativeEvent.selection;
          tellLink();
        }}
        onChangeText={text => {
          if (text.includes('\n')) {
            const lines = text.split('\n').map(line => line.trim()).filter(Boolean);
            if (lines.length > 1) {
              const stored = onPasteLines(id, lastSaved.current, lines);
              lastSaved.current = stored;
              setDraft(stored);
              return;
            }
            text = text.replace(/\n/g, '');
          }
          history?.keystroke();
          setDraft(text);
          save(text);
        }}
        onKeyPress={event => {
          if (event.nativeEvent.key !== 'Backspace') return;
          if (draft === '') onEmptyBackspace(id);
          else if (selection.current.start === 0 && selection.current.end === 0) onMergeUp(id, save(draft));
        }}
        onFocus={() => {
          setFocused(true);
          tellLink();
        }}
        onBlur={() => {
          setFocused(false);
          if (toldLink.current) onLinkAtCaret?.(null);
          toldLink.current = false;
        }}
        placeholder={editable ? t('Item') : undefined}
        placeholderTextColor={theme.color.inkFaint}
        selectionColor={theme.color.highlight}
        selectionHandleColor={theme.color.focus}
        cursorColor={theme.color.focus}
        style={[variantStyle(theme, 'editorBody'), styles.input]}
        maxLength={TEXT_LIMITS.check.text}
        accessibilityLabel={t('Item text')}
      >
        <LinkedWords text={draft} style={styles.inputLink} />
      </TextInput>
      {focused && editable ? <IconButton icon="close" label={t('Delete the item')} onPress={() => removeItem(id)} size={20} /> : <View style={styles.trailing} />}
    </AnimatedOrganic>
  );
});

const DoneRow = memo(function DoneRowView({ id, editable }: { id: string; editable: boolean }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const item = useLibraryStore(s => s.checks[id]);
  const [unticked, setUnticked] = useState(false);
  const untick = useCallback(() => {
    setUnticked(true);
    requestAnimationFrame(() => toggleCheck(id));
  }, [id]);
  if (!item) return null;
  return (
    <View style={styles.row}>
      <View style={styles.gripSpace} />
      <View style={styles.box}>
        <Checkbox checked={!unticked} onToggle={untick} label={t('Untick {item}', { item: item.text })} disabled={!editable} recede />
      </View>
      <AppText variant="editorBody" color={theme.color.inkMuted} style={styles.doneText}>
        <LinkedWords text={item.text} style={styles.doneLink} onOpen={openAddress} />
      </AppText>
      {editable ? <IconButton icon="close" label={t('Delete the item')} onPress={() => removeItem(id)} size={20} /> : <View style={styles.trailing} />}
    </View>
  );
});

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'flex-start', minHeight: 48 },
    grip: { width: 28, height: 48, alignItems: 'center', justifyContent: 'center' },
    gripSpace: { width: 28 },
    // The box's 44 target in the row's 48, centred on the item's first line (11 + 26 / 2), as the grip and the × are.
    box: { paddingVertical: 2 },
    input: { flex: 1, paddingTop: 11, paddingBottom: 11, paddingHorizontal: 4, color: theme.color.ink },
    // An address in an item: the item's type in the link's ink, underlined (the screen opens it, `CaretLink`).
    inputLink: { ...variantStyle(theme, 'editorBody'), color: theme.color.link, textDecorationLine: 'underline' },
    trailing: { width: 48 },
    // The add row's and the ticked group's press lie 2 in from their row's top and foot: the rows keep their pitch (a ruled paper's), the press keeps clear of the items next to it.
    addRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48 - GEOMETRY.rowGap, marginVertical: GEOMETRY.rowGap / 2, ...corners(SHAPES.tab) },
    addIcon: { width: 44, alignItems: 'center' },
    // On the items' words: the box's 44, then the field's own 4.
    columnText: { paddingHorizontal: 4 },
    indicator: { position: 'absolute', left: 28, right: 12, height: 2, borderRadius: 1 },
    above: { zIndex: 1 },
    grain: { ...corners(SHAPES.tab), overflow: 'hidden' },
    doneSection: { marginTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.color.hairline, paddingTop: 4 },
    doneHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 48 - GEOMETRY.rowGap, marginVertical: GEOMETRY.rowGap / 2, ...corners(SHAPES.tab) },
    doneText: { flex: 1, paddingTop: 11, paddingBottom: 11, paddingHorizontal: 4, textDecorationLine: 'line-through' },
    // An address in a ticked item opens at a tap: the link's ink, still struck through with the item.
    doneLink: { color: theme.color.link, textDecorationLine: 'underline line-through' },
  });

export const ChecklistEditor = memo(ChecklistEditorComponent);
