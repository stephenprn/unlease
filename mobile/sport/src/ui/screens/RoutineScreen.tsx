/**
 * A routine on the phone (the web's twin): its look (its cut-out on its stone, pressed to change it
 * and its pigment), its name, « Commencer » as the screen's one filled button, its exercises in order,
 * each with how many sets and the numbers aimed at, its rest; « Ajouter un exercice »; the bin.
 */
import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { createId } from '@unlease/core/services/ids';
import { formatNumber } from '@unlease/core/services/format';
import { EMBLEMS } from '@unlease/design/emblems';
import { SHAPES } from '@unlease/design/shapes';
import { SPORT_EMBLEMS } from '@unlease/design/sportEmblems';
import type { SportArt } from '@unlease/sport/data/catalogue';
import type { RoutineExercise } from '@unlease/sport/models/routine';
import { equipmentName, exerciseOf, type ExerciseBook } from '@unlease/sport/services/exercises';
import { addRoutineExercise, moveRoutineExercise, removeRoutineExercise, setCount, setTargets } from '@unlease/sport/services/routines';
import { MAIN_FIELD } from '@unlease/sport/services/session';
import { formatClockTime, fromKg, readDuration, toKg, weightStep } from '@unlease/sport/services/units';
import { changeRoutine, trashRoutine } from '@app/store/actions';
import { useBook, useLibraryStore } from '@app/store/libraryStore';
import { showSnack } from '@shared/app/store/uiStore';
import { AppText, Button, EdgeScrollView, Emblem, EmblemStone, EmptyLine, Ground, IconButton, LineColorPicker, ListRow, Organic, Sheet, SheetScroll, Tappable, TextField, TopBar } from '@shared/ui/components';
import { corners } from '@shared/ui/theme/shape';
import { useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import { ExerciseSheet } from '../features/ExerciseSheet';
import { Stepper } from '../features/Stepper';
import type { ScreenProps } from '../navigation/types';
import { begin } from './HomeScreen';

const ARTS: readonly SportArt[] = [...SPORT_EMBLEMS, ...EMBLEMS];

const showUndo = (message: string, undo: () => void): void => void showSnack(message, { label: t('Undo'), run: undo }, { tone: 'success' });

function LookSheet({ id, visible, onDismiss }: { id: string; visible: boolean; onDismiss: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const routine = useLibraryStore(s => s.routines[id]);
  if (!routine) return null;
  return (
    <Sheet visible={visible} onDismiss={onDismiss} title={t('Its look')} tall>
      {() => (
        <SheetScroll contentContainerStyle={styles.look}>
          <View style={styles.arts} accessibilityRole="radiogroup" accessibilityLabel={t('Cut-out')}>
            {ARTS.map(art => (
              <Tappable key={art} onPress={() => changeRoutine(id, current => ({ ...current, art }))} style={[styles.art, routine.art === art ? styles.artOn : null]} accessibilityRole="radio" accessibilityState={{ checked: routine.art === art }} accessibilityLabel={art}>
                <Emblem emblem={art} color={routine.color} size={30} />
              </Tappable>
            ))}
          </View>
          <LineColorPicker value={routine.color} onChange={color => color && changeRoutine(id, current => ({ ...current, color }))} accessibilityLabel={t('Colour')} />
        </SheetScroll>
      )}
    </Sheet>
  );
}

function Entry({ id, entry, book, onMenu }: { id: string; entry: RoutineExercise; book: ExerciseBook; onMenu: (key: string) => void }) {
  const styles = useThemedStyles(makeStyles);
  const unit = useLibraryStore(s => s.settings.unit);
  const exercise = exerciseOf(book, entry.exercise);
  const work = entry.sets.filter(set => set.kind !== 'warmup');
  const first = work[0] ?? entry.sets[0];
  const loaded = exercise.track === 'weight' || exercise.track === 'assisted';
  return (
    <Organic outline="card" style={styles.entry}>
      <View style={styles.entryHead}>
        <View style={styles.grow}>
          <AppText variant="bodyStrong">{exercise.name}</AppText>
          {equipmentName(exercise) ? <AppText variant="meta">{equipmentName(exercise)}</AppText> : null}
        </View>
        <IconButton icon="more" label={t('More on {exercise}', { exercise: exercise.name })} onPress={() => onMenu(entry.key)} />
      </View>
      <Stepper label={t('Sets')} value={work.length} step={1} whole format={value => formatNumber(value, 0)} onChange={value => changeRoutine(id, current => setCount(current, entry.key, Math.max(1, value ?? 1) + (entry.sets.length - work.length)))} />
      {loaded ? (
        <Stepper
          label={exercise.track === 'assisted' ? t('Help') : t('Weight')}
          unit={unit}
          value={first && first.weight !== null ? fromKg(first.weight, unit) : null}
          step={weightStep(unit)}
          format={value => formatNumber(value, 2)}
          onChange={value => changeRoutine(id, current => setTargets(current, entry.key, { weight: value === null ? null : toKg(value, unit) }))}
        />
      ) : null}
      {MAIN_FIELD[exercise.track] === 'reps' ? (
        <Stepper label={t('Reps')} value={first?.reps ?? null} step={1} whole format={value => formatNumber(value, 0)} onChange={value => changeRoutine(id, current => setTargets(current, entry.key, { reps: value }))} />
      ) : (
        <Stepper label={t('Time [length]')} value={first?.seconds ?? null} step={exercise.track === 'cardio' ? 60 : 5} whole format={formatClockTime} read={text => readDuration(text, exercise.track === 'cardio' ? 60 : 1)} onChange={value => changeRoutine(id, current => setTargets(current, entry.key, { seconds: value }))} />
      )}
    </Organic>
  );
}

/** An exercise's menu, over the whole screen: moved, or taken out of the routine. */
function EntryMenu({ id, entryKey, exercises, book, onDismiss }: { id: string; entryKey: string | null; exercises: readonly RoutineExercise[]; book: ExerciseBook; onDismiss: () => void }) {
  const styles = useThemedStyles(makeStyles);
  // What it shows stays while it slides away.
  const shown = useRef<string | null>(null);
  if (entryKey !== null) shown.current = entryKey;
  const position = exercises.findIndex(each => each.key === shown.current);
  const entry = position >= 0 ? exercises[position] : undefined;
  const act = (run: () => void): void => {
    onDismiss();
    run();
  };
  return (
    <Sheet visible={entryKey !== null && entry !== undefined} onDismiss={onDismiss} title={entry ? exerciseOf(book, entry.exercise).name : undefined}>
      {entry ? (
        <View style={styles.sheetRows}>
          {position > 0 ? <ListRow icon="arrowUp" title={t('Move up')} onPress={() => act(() => changeRoutine(id, current => moveRoutineExercise(current, entry.key, position - 1)))} /> : null}
          {position < exercises.length - 1 ? <ListRow icon="arrowDown" title={t('Move down')} onPress={() => act(() => changeRoutine(id, current => moveRoutineExercise(current, entry.key, position + 1)))} /> : null}
          <ListRow icon="trash" danger title={t('Remove from the routine')} onPress={() => act(() => showUndo(t('Exercise removed'), changeRoutine(id, current => removeRoutineExercise(current, entry.key))))} />
        </View>
      ) : null}
    </Sheet>
  );
}

export function RoutineScreen({ navigation, route }: ScreenProps<'Routine'>) {
  const styles = useThemedStyles(makeStyles);
  const id = route.params.id;
  const routine = useLibraryStore(s => s.routines[id]);
  const book = useBook();
  const [title, setTitle] = useState(routine?.title ?? '');
  const [picking, setPicking] = useState(false);
  const [look, setLook] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  if (!routine || routine.deletedAt !== null)
    return (
      <View style={styles.screen}>
        <Ground />
        <TopBar onBack={() => navigation.goBack()} />
        <EmptyLine text={t('This routine is no longer here.')} glyph="list" action={{ label: t('Back to Sport'), onPress: () => navigation.navigate('Home') }} />
      </View>
    );
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar onBack={() => navigation.goBack()} />
      {/* A number typed low on the page rises above the keyboard. */}
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <EdgeScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.head}>
            <Tappable onPress={() => setLook(true)} accessibilityRole="button" accessibilityLabel={t('Change its look')} style={styles.lookButton}>
              <EmblemStone id={routine.id} emblem={routine.art} color={routine.color} size={40} width={72} height={72} />
            </Tappable>
            <View style={styles.grow}>
              <TextField
                value={title}
                onChangeText={setTitle}
                onBlur={() => title !== routine.title && changeRoutine(id, current => ({ ...current, title: title.trim().slice(0, 120) }))}
                placeholder={t('Upper body, legs…')}
                accessibilityLabel={t('Name of the routine')}
                autoFocus={routine.title === '' && routine.exercises.length === 0}
                maxLength={120}
              />
            </View>
          </View>
          <Button icon="go" label={t('Start the routine')} disabled={routine.exercises.length === 0} onPress={() => begin(navigation as never, { routineId: id })} style={[styles.start, styles.inset]} large />
          {routine.exercises.length === 0 ? <EmptyLine text={t('Add the exercises you do in this routine.')} glyph="dumbbell" align="center" /> : null}
          {routine.exercises.map(entry => (
            <Entry key={entry.key} id={id} entry={entry} book={book} onMenu={setMenuFor} />
          ))}
          <Button kind="tonal" icon="plus" label={t('Add an exercise')} onPress={() => setPicking(true)} style={[styles.big, styles.inset]} />
          <Button
            kind="dangerText"
            icon="trash"
            label={t('Delete the routine')}
            onPress={() => {
              const undo = trashRoutine(id);
              navigation.goBack();
              showUndo(t('Routine moved to the bin'), undo);
            }}
            style={styles.inset}
          />
        </EdgeScrollView>
      </KeyboardAvoidingView>
      <ExerciseSheet
        visible={picking}
        onDismiss={() => setPicking(false)}
        onPick={exercise => {
          changeRoutine(id, current => addRoutineExercise(current, exercise, createId()));
          setPicking(false);
        }}
      />
      <EntryMenu id={id} entryKey={menuFor} exercises={routine.exercises} book={book} onDismiss={() => setMenuFor(null)} />
      <LookSheet id={id} visible={look} onDismiss={() => setLook(false)} />
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    fill: { flex: 1 },
    content: { paddingBottom: 48, gap: 16 },
    grow: { flex: 1, minWidth: 0 },
    inset: { marginHorizontal: 12 },
    big: { minHeight: 56 },
    start: { minHeight: 72 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16 },
    lookButton: { ...corners(SHAPES.card) },
    entry: { marginHorizontal: 12, padding: 16, gap: 12, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.hairline },
    entryHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    sheetRows: { paddingHorizontal: 6, paddingBottom: 16 },
    look: { paddingHorizontal: 16, paddingBottom: 24, gap: 20 },
    arts: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
    art: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', ...corners(SHAPES.small) },
    artOn: { backgroundColor: theme.color.actionContainer },
  });
}
