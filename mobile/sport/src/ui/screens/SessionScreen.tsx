/**
 * A session on the phone, as it runs and as it went (the web's twin). Made for the gym floor: one
 * thumb, a glance between sets, nothing smaller than a fingertip.
 *
 * - **Running, in the weight room:** the chronometer large under the bar with « Terminer »; the rest
 *   above everything when one runs (`RestPanel`); the set to do now on its own card: the exercise, how
 *   its machine is set, « Série 2 sur 4 », last time's numbers, the numbers as large steppers and
 *   « Série faite » as the one filled button, full width. Under it each exercise with its sets as rows
 *   (a row pressed brings its set to the card), « + Série », « Ajouter un exercice ». Ticking a set
 *   moves the card on and starts the rest, which the engine rings with the app closed.
 * - **Running, another activity:** its cut-out on its stone, the chronometer, « Terminer ».
 * - **Over:** when and how long, what it held, the records it set, each exercise's sets (one pressed
 *   opens on the card to correct it), an activity's numbers, how it felt, a note; « Enregistrer comme
 *   séance type », the bin.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { t, tx } from '@unlease/core/i18n';
import { createId } from '@unlease/core/services/ids';
import { formatClock, formatDay, formatNumber, plural } from '@unlease/core/services/format';
import { SHAPES } from '@unlease/design/shapes';
import { activityOf, WEIGHTS, type Metric } from '@unlease/sport/data/catalogue';
import { EFFORTS, type Session, type SessionExercise, type SessionSet, type SetKind, type SetValues } from '@unlease/sport/models/session';
import { equipmentName, exerciseOf, type ExerciseBook } from '@unlease/sport/services/exercises';
import { routinesById, sessionLook } from '@unlease/sport/services/history';
import { lastPerformance, previousSet } from '@unlease/sport/services/previous';
import { newRecords, RECORD_NAMES, recordWords } from '@unlease/sport/services/records';
import { addExercise, addSet, currentStep, elapsedSeconds, moveExercise, removeExercise, removeSet, sessionTotals, stepAfter, swapExercise, TRACK_FIELDS, undoneSets, updateSet, type Step } from '@unlease/sport/services/session';
import { formatClockTime, formatDistance, formatLength, formatVolume, fromKg, readDuration, toKg, weightStep } from '@unlease/sport/services/units';
import { stravaActivityUrl } from '@unlease/sport/services/strava';
import { setWords } from '@unlease/sport/services/words';
import type { SportSettings } from '@unlease/sport/models/settings';
import { changeSession, createRoutine, finish, saveSessionNote, setEffort, setMetrics, toggleSet, trashSession } from '@app/store/actions';
import { useBook, useLibraryStore } from '@app/store/libraryStore';
import { useMinute } from '@shared/app/hooks/useMinute';
import { showSnack } from '@shared/app/store/uiStore';
import { AppText, Button, Checkbox, Dialog, EdgeScrollView, EmblemStone, EmptyLine, Ground, Icon, IconButton, ListRow, Organic, Sheet, Tappable, TextField, TopBar } from '@shared/ui/components';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import { ExerciseSheet } from '../features/ExerciseSheet';
import { RestPanel } from '../features/RestPanel';
import { Stepper } from '../features/Stepper';
import { useTick } from '../features/useTick';
import type { ScreenProps } from '../navigation/types';

const KIND_NAMES: Readonly<Record<SetKind, string>> = { work: tx('Working set'), warmup: tx('Warm-up'), drop: tx('Drop set'), failure: tx('To failure') };
const KIND_TAGS: Readonly<Record<Exclude<SetKind, 'work'>, string>> = { warmup: tx('W [set]'), drop: tx('D [set]'), failure: tx('F [set]') };
const NEXT_KIND: Readonly<Record<SetKind, SetKind>> = { work: 'warmup', warmup: 'drop', drop: 'failure', failure: 'work' };
const EFFORT_NAMES: Readonly<Record<number, string>> = { 1: tx('Easy'), 2: tx('Steady'), 3: tx('Hard'), 4: tx('Very hard'), 5: tx('All out') };
const METRIC_NAMES: Readonly<Record<Metric, string>> = { distance: tx('Distance'), elevation: tx('Elevation gain'), laps: tx('Laps [pool]'), rounds: tx('Rounds') };

const showUndo = (message: string, undo: () => void): void => void showSnack(message, { label: t('Undo'), run: undo }, { tone: 'success' });

// ── the card: the set to do now ────────────────────────────────────────────

function SetCard({ session, step, book, settings, live, onDone }: { session: Session; step: Step; book: ExerciseBook; settings: SportSettings; live: boolean; onDone: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const sessions = useLibraryStore(s => s.sessions);
  const entry = session.exercises.find(each => each.key === step.key);
  const set = entry?.sets[step.index];
  if (!entry || !set) return null;
  const last = lastPerformance(Object.values(sessions), entry.exercise, { before: session.startedAt, except: session.id });
  const exercise = exerciseOf(book, entry.exercise);
  const before = previousSet(last, entry.sets, step.index);
  const unit = settings.unit;
  const sameKind = entry.sets.filter(each => each.kind === set.kind);
  const rank = entry.sets.slice(0, step.index + 1).filter(each => each.kind === set.kind).length;
  const change = (patch: Partial<SetValues>): void => {
    changeSession(session.id, current => updateSet(current, entry.key, step.index, patch));
  };
  const weightLabel = exercise.track === 'assisted' ? t('Help') : exercise.track === 'reps' || exercise.track === 'time' ? t('Added weight') : t('Weight');
  const fields = TRACK_FIELDS[exercise.track];
  return (
    <Organic outline="panel" style={styles.card} accessibilityLabel={t('Set to do')}>
      <View style={styles.cardHead}>
        <AppText variant="title" style={styles.grow}>
          {exercise.name}
        </AppText>
        <AppText variant="metaStrong" style={styles.tabular}>
          {set.kind === 'work' ? t('Set {count} of {total}', { count: rank, total: sameKind.length }) : `${t(KIND_NAMES[set.kind])} · ${rank}/${sameKind.length}`}
        </AppText>
      </View>
      {exercise.setting || before ? (
        <View style={styles.cardMeta}>
          {exercise.setting ? <AppText variant="meta">{exercise.setting}</AppText> : null}
          {before ? <AppText variant="meta">{t('Last time {set}', { set: setWords(before, exercise.track, unit) })}</AppText> : null}
        </View>
      ) : null}
      <View style={styles.steppers}>
        {fields.map(field => {
          if (field === 'weight')
            return (
              <Stepper
                key={field}
                label={weightLabel}
                unit={unit}
                value={set.weight === null ? null : fromKg(set.weight, unit)}
                hint={before && before.weight !== null ? fromKg(before.weight, unit) : null}
                step={weightStep(unit)}
                format={value => formatNumber(value, 2)}
                onChange={value => change({ weight: value === null ? null : toKg(value, unit) })}
              />
            );
          if (field === 'reps') return <Stepper key={field} label={t('Reps')} value={set.reps} hint={before?.reps ?? null} step={1} whole format={value => formatNumber(value, 0)} onChange={value => change({ reps: value })} />;
          if (field === 'seconds') return <Stepper key={field} label={t('Time [length]')} value={set.seconds} hint={before?.seconds ?? null} step={exercise.track === 'cardio' ? 60 : 5} whole format={formatClockTime} read={text => readDuration(text, exercise.track === 'cardio' ? 60 : 1)} onChange={value => change({ seconds: value })} />;
          if (field === 'distance')
            return (
              <Stepper
                key={field}
                label={t('Distance')}
                unit="km"
                value={set.distance === null ? null : set.distance / 1000}
                hint={before && before.distance !== null ? before.distance / 1000 : null}
                step={0.1}
                format={value => formatNumber(value, 2)}
                onChange={value => change({ distance: value === null ? null : value * 1000 })}
              />
            );
          return <Stepper key={field} label={t('Level')} value={set.level} hint={before?.level ?? null} step={1} whole format={value => formatNumber(value, 0)} onChange={value => change({ level: value })} />;
        })}
      </View>
      {live ? (
        <Button
          icon="check"
          large
          label={set.done ? t('Done again') : t('Set done')}
          onPress={() => {
            toggleSet(session.id, entry.key, step.index);
            onDone();
          }}
          style={styles.doneButton}
        />
      ) : (
        <Button kind="tonal" label={t('Done')} onPress={onDone} style={styles.big} />
      )}
    </Organic>
  );
}

// ── the exercises and their sets ───────────────────────────────────────────

function SetRow({ session, entry, set, index, track, unit, focused, onFocus }: { session: Session; entry: SessionExercise; set: SessionSet; index: number; track: Parameters<typeof setWords>[1]; unit: SportSettings['unit']; focused: boolean; onFocus: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const number = entry.sets.slice(0, index + 1).filter(each => each.kind === 'work').length;
  const tag = set.kind === 'work' ? String(number) : t(KIND_TAGS[set.kind]);
  return (
    <View style={[styles.setRow, focused ? styles.setRowOn : null]}>
      <Tappable
        onPress={() => changeSession(session.id, current => updateSet(current, entry.key, index, { kind: NEXT_KIND[set.kind] }))}
        style={styles.setTag}
        accessibilityRole="button"
        accessibilityLabel={t('{kind}: change its kind', { kind: t(KIND_NAMES[set.kind]) })}
      >
        <AppText variant="labelStrong" color={set.kind === 'work' ? theme.color.inkMuted : theme.color.waiting}>
          {tag}
        </AppText>
      </Tappable>
      <Tappable onPress={onFocus} onLongPress={() => changeSession(session.id, current => removeSet(current, entry.key, index))} style={styles.setMain} accessibilityRole="button" accessibilityHint={t('Remove the set')}>
        <AppText variant="body" color={set.done ? theme.color.inkMuted : theme.color.ink} style={styles.tabular}>
          {setWords(set, track, unit)}
        </AppText>
      </Tappable>
      <Checkbox checked={set.done} recede label={set.done ? t('Mark the set as not done') : t('Mark the set as done')} onToggle={() => toggleSet(session.id, entry.key, index)} />
    </View>
  );
}

function ExerciseBlock({ session, entry, book, settings, focus, onFocus, onMenu }: { session: Session; entry: SessionExercise; book: ExerciseBook; settings: SportSettings; focus: Step | null; onFocus: (step: Step) => void; onMenu: (key: string) => void }) {
  const styles = useThemedStyles(makeStyles);
  const exercise = exerciseOf(book, entry.exercise);
  const machine = equipmentName(exercise);
  return (
    <View style={styles.exercise}>
      <View style={styles.exerciseHead}>
        <View style={styles.grow}>
          <AppText variant="bodyStrong">{exercise.name}</AppText>
          {machine || exercise.setting ? <AppText variant="meta">{[machine, exercise.setting].filter(Boolean).join(' · ')}</AppText> : null}
        </View>
        <IconButton icon="more" label={t('More on {exercise}', { exercise: exercise.name })} onPress={() => onMenu(entry.key)} />
      </View>
      {entry.sets.map((set, index) => (
        <SetRow key={index} session={session} entry={entry} set={set} index={index} track={exercise.track} unit={settings.unit} focused={focus?.key === entry.key && focus.index === index} onFocus={() => onFocus({ key: entry.key, index })} />
      ))}
      <Button kind="text" small icon="plus" label={t('Set [add]')} onPress={() => changeSession(session.id, current => addSet(current, entry.key))} style={styles.addSet} />
    </View>
  );
}

function Exercises({ session, book, settings, focus, onFocus, onMenu, onAdd }: { session: Session; book: ExerciseBook; settings: SportSettings; focus: Step | null; onFocus: (step: Step) => void; onMenu: (key: string) => void; onAdd: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <>
      {session.exercises.map(entry => (
        <ExerciseBlock key={entry.key} session={session} entry={entry} book={book} settings={settings} focus={focus} onFocus={onFocus} onMenu={onMenu} />
      ))}
      <Button kind="tonal" icon="plus" label={t('Add an exercise')} onPress={onAdd} style={[styles.big, styles.inset]} />
    </>
  );
}

/**
 * An exercise's menu and the exercise picker, laid over the whole screen (a sheet takes the place of
 * the view it is rendered in: never inside the scrolling page). Returns how to open each, and the
 * sheets to render at the screen's root.
 */
function useExerciseSheets({ session, book, onFocus, onProgress }: { session: Session; book: ExerciseBook; onFocus: (step: Step) => void; onProgress: (id: string) => void }) {
  const styles = useThemedStyles(makeStyles);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // What the menu shows stays while it slides away.
  const shown = useRef<string | null>(null);
  if (menuFor !== null) shown.current = menuFor;
  const [picking, setPicking] = useState(false);
  const [swapping, setSwapping] = useState<string | null>(null);
  const position = session.exercises.findIndex(each => each.key === shown.current);
  const entry = position >= 0 ? session.exercises[position] : undefined;
  const exercise = entry ? exerciseOf(book, entry.exercise) : null;
  const act = (run: () => void): void => {
    setMenuFor(null);
    run();
  };
  const sheets = (
    <>
      <Sheet visible={menuFor !== null && entry !== undefined} onDismiss={() => setMenuFor(null)} title={exercise?.name}>
        {entry && exercise ? (
          <View style={styles.sheetRows}>
            <ListRow icon="progress" title={t('Open its progress')} onPress={() => act(() => onProgress(exercise.id))} />
            <ListRow
              icon="shuffle"
              title={t('Swap for another exercise')}
              onPress={() =>
                act(() => {
                  setSwapping(entry.key);
                  setPicking(true);
                })
              }
            />
            {position > 0 ? <ListRow icon="arrowUp" title={t('Move up')} onPress={() => act(() => changeSession(session.id, current => moveExercise(current, entry.key, position - 1)))} /> : null}
            {position < session.exercises.length - 1 ? <ListRow icon="arrowDown" title={t('Move down')} onPress={() => act(() => changeSession(session.id, current => moveExercise(current, entry.key, position + 1)))} /> : null}
            <ListRow icon="trash" danger title={t('Remove from the session')} onPress={() => act(() => showUndo(t('Exercise removed'), changeSession(session.id, current => removeExercise(current, entry.key))))} />
          </View>
        ) : null}
      </Sheet>
      <ExerciseSheet
        visible={picking}
        title={swapping ? t('Swap for another exercise') : undefined}
        onDismiss={() => {
          setPicking(false);
          setSwapping(null);
        }}
        onPick={id => {
          const key = createId();
          if (swapping) changeSession(session.id, current => swapExercise(current, swapping, id));
          else changeSession(session.id, current => addExercise(current, id, Object.values(useLibraryStore.getState().sessions), key));
          setPicking(false);
          if (!swapping) onFocus({ key, index: 0 });
          setSwapping(null);
        }}
      />
    </>
  );
  return { menu: setMenuFor, add: () => setPicking(true), sheets };
}

// ── running ────────────────────────────────────────────────────────────────

function Chronometer({ session, size = 56 }: { session: Session; size?: number }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const now = useTick(1000, session.endedAt === null);
  return (
    <AppText variant="display" color={theme.color.ink} style={[styles.chrono, { fontSize: size, lineHeight: size * 1.1 }]} accessibilityRole="timer" accessibilityLabel={t('Time of the session')}>
      {formatClockTime(elapsedSeconds(session, now))}
    </AppText>
  );
}

/** « Terminer », and its question when sets are left undone: the button goes where it stands, the dialog at the screen's root. */
function useFinish(session: Session, style?: StyleProp<ViewStyle>) {
  const styles = useThemedStyles(makeStyles);
  const [asking, setAsking] = useState(false);
  const left = undoneSets(session);
  const done = (): void => {
    setAsking(false);
    finish(session.id);
  };
  return {
    button: <Button kind="tonal" icon="stop" label={t('Finish')} onPress={() => (left > 0 && session.activity === WEIGHTS ? setAsking(true) : done())} style={[styles.big, style]} />,
    dialog: <Dialog visible={asking} title={t('Finish the session?')} message={t('{sets} not done will be left out.', { sets: plural(left, 'set') })} confirmLabel={t('Finish')} onConfirm={done} onCancel={() => setAsking(false)} />,
  };
}

function LiveWeights({ session, title, navigation }: { session: Session; title: string; navigation: ScreenProps<'Session'>['navigation'] }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const book = useBook();
  const settings = useLibraryStore(s => s.settings);
  const [chosen, setChosen] = useState<Step | null>(null);
  const focus = chosen && session.exercises.some(entry => entry.key === chosen.key && entry.sets[chosen.index]) ? chosen : currentStep(session);
  const finishing = useFinish(session);
  const exercises = useExerciseSheets({ session, book, onFocus: setChosen, onProgress: id => navigation.navigate('Exercise', { id }) });
  return (
    <>
      <TopBar title={title} onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <EdgeScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.liveHead}>
            <Chronometer session={session} />
            {finishing.button}
          </View>
          <RestPanel sessionId={session.id} />
          {focus ? (
            <SetCard
              session={session}
              step={focus}
              book={book}
              settings={settings}
              live
              onDone={() => {
                const fresh = useLibraryStore.getState().sessions[session.id];
                setChosen(fresh ? stepAfter(fresh, focus) : null);
              }}
            />
          ) : session.exercises.length > 0 ? (
            <Organic outline="panel" style={styles.allDone}>
              <Icon name="check" size={28} color={theme.color.ink} />
              <AppText variant="bodyStrong">{t('Every set is done.')}</AppText>
              <AppText variant="meta">{t('Add an exercise, or finish the session.')}</AppText>
            </Organic>
          ) : (
            <EmptyLine text={t('Add your first exercise: the chronometer is running.')} glyph="dumbbell" align="center" />
          )}
          <Exercises session={session} book={book} settings={settings} focus={focus} onFocus={setChosen} onMenu={exercises.menu} onAdd={exercises.add} />
        </EdgeScrollView>
      </KeyboardAvoidingView>
      {exercises.sheets}
      {finishing.dialog}
    </>
  );
}

function LiveActivity({ session, title, navigation }: { session: Session; title: string; navigation: ScreenProps<'Session'>['navigation'] }) {
  const styles = useThemedStyles(makeStyles);
  const activity = activityOf(session.activity);
  const finishing = useFinish(session, styles.activityFinish);
  return (
    <>
      <TopBar onBack={() => navigation.goBack()} />
      <View style={styles.activity}>
        <EmblemStone id={session.activity} emblem={activity.art} color={activity.color} size={64} width={120} height={120} />
        <AppText variant="title">{title}</AppText>
        <Chronometer session={session} size={88} />
        {finishing.button}
      </View>
      {finishing.dialog}
    </>
  );
}

// ── over ───────────────────────────────────────────────────────────────────

function Effort({ session }: { session: Session }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t('How it felt')}>
      {EFFORTS.map(value => {
        const on = session.effort === value;
        return (
          <Tappable key={value} onPress={() => setEffort(session.id, on ? null : value)} style={[styles.chip, on ? styles.chipOn : null]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
            <AppText variant={on ? 'labelStrong' : 'label'} color={on ? theme.color.onActionContainer : theme.color.ink}>
              {t(EFFORT_NAMES[value]!)}
            </AppText>
          </Tappable>
        );
      })}
    </View>
  );
}

function Note({ session }: { session: Session }) {
  const [text, setText] = useState(session.note);
  const since = useRef(session.note);
  useEffect(() => {
    if (session.note !== since.current) {
      since.current = session.note;
      setText(session.note);
    }
  }, [session.note]);
  return <TextField label={t('Note')} value={text} onChangeText={setText} onBlur={() => (since.current = saveSessionNote(session.id, since.current, text))} multiline maxLength={4000} placeholder={t('How it went, what to change next time')} />;
}

function Metrics({ session }: { session: Session }) {
  const styles = useThemedStyles(makeStyles);
  const activity = activityOf(session.activity);
  if (activity.metrics.length === 0) return null;
  const set = (metric: Metric, value: number | null): void => {
    const next = { ...session.metrics };
    if (value === null) delete next[metric];
    else next[metric] = value;
    setMetrics(session.id, next);
  };
  return (
    <View style={[styles.steppers, styles.inset]}>
      {activity.metrics.map(metric =>
        metric === 'distance' ? (
          <Stepper key={metric} label={t(METRIC_NAMES[metric])} unit="km" value={session.metrics.distance === undefined ? null : session.metrics.distance / 1000} step={0.5} format={value => formatNumber(value, 2)} onChange={value => set(metric, value === null ? null : value * 1000)} />
        ) : (
          <Stepper key={metric} label={t(METRIC_NAMES[metric])} unit={metric === 'elevation' ? 'm' : undefined} value={session.metrics[metric] ?? null} step={metric === 'elevation' ? 10 : 1} whole format={value => formatNumber(value, 0)} onChange={value => set(metric, value)} />
        ),
      )}
    </View>
  );
}

function Summary({ session, title, navigation }: { session: Session; title: string; navigation: ScreenProps<'Session'>['navigation'] }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const book = useBook();
  const settings = useLibraryStore(s => s.settings);
  const sessions = useLibraryStore(s => s.sessions);
  const now = useMinute();
  const totals = sessionTotals(session, book, now);
  const records = useMemo(() => newRecords(session, Object.values(sessions), id => exerciseOf(book, id).track), [session, sessions, book]);
  const [editing, setEditing] = useState<Step | null>(null);
  const exercises = useExerciseSheets({ session, book, onFocus: setEditing, onProgress: id => navigation.navigate('Exercise', { id }) });
  const weights = session.activity === WEIGHTS;
  // The Strava activity it was imported from.
  const strava = session.strava;
  const facts = [formatLength(totals.seconds), totals.sets > 0 ? plural(totals.sets, 'set') : null, totals.volume > 0 ? formatVolume(totals.volume, settings.unit) : null, totals.distance > 0 ? formatDistance(totals.distance) : null].filter((fact): fact is string => fact !== null);
  return (
    <>
      <TopBar title={title} onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <EdgeScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.summaryHead}>
            <AppText variant="meta">{t('{day}, {from} to {to}', { day: formatDay(session.startedAt, now), from: formatClock(session.startedAt), to: formatClock(session.endedAt ?? now) })}</AppText>
            {strava ? (
              // Strava's own words for its link back, bold and underlined, as its guidelines ask.
              <Tappable accessibilityRole="link" onPress={() => void Linking.openURL(stravaActivityUrl(strava)).catch(() => undefined)} style={styles.stravaLink}>
                <AppText variant="metaStrong" color={theme.color.link} style={styles.underline}>
                  {t('View on Strava')}
                </AppText>
              </Tappable>
            ) : null}
            <View style={styles.facts}>
              {facts.map(fact => (
                <AppText key={fact} variant="title" style={styles.tabular}>
                  {fact}
                </AppText>
              ))}
            </View>
          </View>
          {records.length > 0 ? (
            <Organic outline="panel" style={styles.records}>
              <View style={styles.recordsHead}>
                <Icon name="trophy" size={20} color={theme.color.ink} />
                <AppText variant="bodyStrong">{plural(records.length, 'new record', 'new records')}</AppText>
              </View>
              {records.map(record => (
                <View key={`${record.exercise}:${record.kind}`} style={styles.recordRow}>
                  <View style={styles.grow}>
                    <AppText variant="body">{exerciseOf(book, record.exercise).name}</AppText>
                    <AppText variant="meta">{t(RECORD_NAMES[record.kind])}</AppText>
                  </View>
                  <AppText variant="bodyStrong" style={styles.tabular}>
                    {recordWords(record, settings.unit)}
                  </AppText>
                </View>
              ))}
            </Organic>
          ) : null}
          {weights ? (
            <>
              {editing ? <SetCard session={session} step={editing} book={book} settings={settings} live={false} onDone={() => setEditing(null)} /> : null}
              {session.exercises.length > 0 ? <Exercises session={session} book={book} settings={settings} focus={editing} onFocus={setEditing} onMenu={exercises.menu} onAdd={exercises.add} /> : <EmptyLine text={t('No set was done in this session.')} glyph="dumbbell" style={styles.noSets} />}
            </>
          ) : (
            <Metrics session={session} />
          )}
          <View style={styles.inset}>
            <AppText variant="section" style={styles.sectionTitle}>
              {t('How it felt')}
            </AppText>
            <Effort session={session} />
          </View>
          <View style={styles.inset}>
            <Note session={session} />
          </View>
          <View style={[styles.footActions, styles.inset]}>
            {weights && session.routineId === null && session.exercises.length > 0 ? <Button kind="tonal" icon="list" label={t('Save as a routine')} onPress={() => navigation.navigate('Routine', { id: createRoutine(title, session) })} /> : null}
            <Button
              kind="dangerText"
              icon="trash"
              label={t('Delete')}
              onPress={() => {
                const undo = trashSession(session.id);
                navigation.goBack();
                showUndo(t('Session moved to the bin'), undo);
              }}
            />
          </View>
        </EdgeScrollView>
      </KeyboardAvoidingView>
      {exercises.sheets}
    </>
  );
}

export function SessionScreen({ navigation, route }: ScreenProps<'Session'>) {
  const styles = useThemedStyles(makeStyles);
  const session = useLibraryStore(s => s.sessions[route.params.id]);
  const routines = useLibraryStore(s => s.routines);
  const look = useMemo(() => (session ? sessionLook(session, routinesById(Object.values(routines))) : null), [session, routines]);
  let body: React.ReactNode;
  if (!session || !look || session.deletedAt !== null)
    body = (
      <>
        <TopBar onBack={() => navigation.goBack()} />
        <EmptyLine text={t('This session is no longer here.')} glyph="dumbbell" action={{ label: t('Back to Sport'), onPress: () => navigation.navigate('Home') }} />
      </>
    );
  else if (session.endedAt === null) body = session.activity === WEIGHTS ? <LiveWeights session={session} title={look.title} navigation={navigation} /> : <LiveActivity session={session} title={look.title} navigation={navigation} />;
  else body = <Summary session={session} title={look.title} navigation={navigation} />;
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
    content: { paddingBottom: 64, gap: 16 },
    grow: { flex: 1, minWidth: 0 },
    tabular: { fontVariant: ['tabular-nums'] },
    inset: { marginHorizontal: 12 },
    big: { minHeight: 56 },
    liveHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 20 },
    chrono: { letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
    activity: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20, paddingHorizontal: 24, paddingBottom: 64 },
    // Under the chronometer, centred as everything of the activity is, wide enough for the thumb.
    activityFinish: { alignSelf: 'center', minWidth: 200 },
    card: { marginHorizontal: 12, padding: 16, gap: 16, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.hairline, boxShadow: theme.lift.card },
    cardHead: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
    cardMeta: { marginTop: -8, gap: 2 },
    steppers: { gap: 12 },
    // The one filled button of the card, across it: the press a set ends with.
    doneButton: { minHeight: 64, alignSelf: 'stretch' },
    allDone: { marginHorizontal: 12, alignItems: 'center', gap: 4, paddingVertical: 24, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.hairline },
    exercise: { gap: 2, marginHorizontal: 12 },
    exerciseHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12 },
    setRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, paddingHorizontal: 4, ...corners(SHAPES.tab) },
    setRowOn: { backgroundColor: theme.color.actionContainer },
    setTag: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: theme.color.hairline, backgroundColor: theme.color.paper, ...corners(SHAPES.small) },
    setMain: { flex: 1, minHeight: 48, justifyContent: 'center', paddingHorizontal: 8, ...corners(SHAPES.small) },
    addSet: { alignSelf: 'flex-start' },
    sheetRows: { paddingHorizontal: 6, paddingBottom: 16 },
    summaryHead: { paddingHorizontal: 24, paddingTop: 4, gap: 6 },
    // Its words on the head's column, its press tint a little around them.
    stravaLink: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center', paddingHorizontal: 6, marginHorizontal: -6, ...corners(SHAPES.small) },
    underline: { textDecorationLine: 'underline' },
    // On the column of the summary's head.
    noSets: { marginHorizontal: 24 },
    facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, rowGap: 4 },
    records: { marginHorizontal: 12, padding: 16, gap: 8, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.hairline },
    recordsHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    recordRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.color.hairline },
    sectionTitle: { marginHorizontal: 12, marginBottom: 8 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderWidth: 1, borderColor: theme.color.hairline, backgroundColor: theme.color.paper, ...corners(SHAPES.chip) },
    chipOn: { backgroundColor: theme.color.actionContainer, borderColor: 'transparent' },
    footActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  });
}
