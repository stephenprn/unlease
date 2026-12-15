/**
 * A session, as it runs and as it went. Made for the gym floor, one thumb, a glance between sets:
 *
 * - **Running, in the weight room:** the chronometer large in the head with « Terminer »; the rest
 *   above everything when one runs (`RestPanel`); then the set to do now on its own card: the
 *   exercise's name, how its machine is set, « Série 2 sur 4 », last time's numbers, the numbers as
 *   large steppers and « Série faite » as the one filled button, full width. Under it, every exercise
 *   with its sets as rows (a row pressed brings its set to the card), « + Série », and « Ajouter un
 *   exercice ». Ticking a set moves the card to the next one and starts the rest.
 * - **Running, another activity:** its emblem, the chronometer, « Terminer ».
 * - **Over:** when and how long, what it holds (sets, weight lifted, distance), the records it set,
 *   each exercise's sets (a set pressed opens it on the card to correct it), an activity's numbers,
 *   how it felt, a note; « Enregistrer comme séance type », the bin.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import { t, tx } from '@unlease/core/i18n';
import { formatDay, formatClock, plural } from '@unlease/core/services/format';
import { activityOf, WEIGHTS, type Metric } from '@unlease/sport/data/catalogue';
import type { Exercise } from '@unlease/sport/models/exercise';
import { EFFORTS, type Session, type SessionExercise, type SessionSet, type SetKind, type SetValues } from '@unlease/sport/models/session';
import type { SportSettings } from '@unlease/sport/models/settings';
import { equipmentName, exerciseOf, type ExerciseBook } from '@unlease/sport/services/exercises';
import { routinesById, sessionLook } from '@unlease/sport/services/history';
import { lastPerformance, previousSet } from '@unlease/sport/services/previous';
import { newRecords, RECORD_NAMES, recordWords } from '@unlease/sport/services/records';
import { addExercise, addSet, currentStep, elapsedSeconds, moveExercise, removeExercise, removeSet, sessionTotals, stepAfter, swapExercise, TRACK_FIELDS, undoneSets, updateSet, type Step } from '@unlease/sport/services/session';
import { formatClockTime, formatDistance, formatLength, formatVolume, fromKg, toKg, weightFigure, weightStep } from '@unlease/sport/services/units';
import { createId } from '@unlease/core/services/ids';
import { formatNumber } from '@unlease/core/services/format';

import { useMinute } from '@shared/app/hooks/useMinute';
import { showUndo } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { Checkbox } from '@shared/ui/components/Checkbox';
import { Confirm } from '@shared/ui/components/Dialog';
import { EmblemStone } from '@shared/ui/components/Emblem';
import { EmptyLine } from '@shared/ui/components/EmptyLine';
import { Icon } from '@shared/ui/components/Icon';
import { IconButton } from '@shared/ui/components/IconButton';
import { Menu, type MenuItem } from '@shared/ui/components/Menu';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { TextField } from '@shared/ui/components/TextField';
import { navigate } from '@shared/ui/router';
import { unlockSound } from '../../app/alert';
import { changeSession, createRoutine, finish, saveSessionNote, setEffort, setMetrics, toggleSet, trashSession } from '../../app/store/actions';
import { sessionList, useBook, useSportStore } from '../../app/store/library';
import { useTick } from '../../app/useTick';
import { ExercisePicker } from '../features/ExercisePicker';
import { RestPanel } from '../features/RestPanel';
import { Stepper } from '../features/Stepper';
import { HOME, paths } from '../routes';
import styles from '../sport.module.css';

const KIND_NAMES: Readonly<Record<SetKind, string>> = { work: tx('Working set'), warmup: tx('Warm-up'), drop: tx('Drop set'), failure: tx('To failure') };
/** A set's tag in its row: its number, or a letter for a warm-up, a drop set, a set to failure. */
const KIND_TAGS: Readonly<Record<Exclude<SetKind, 'work'>, string>> = { warmup: tx('W [set]'), drop: tx('D [set]'), failure: tx('F [set]') };
const NEXT_KIND: Readonly<Record<SetKind, SetKind>> = { work: 'warmup', warmup: 'drop', drop: 'failure', failure: 'work' };
const EFFORT_NAMES: Readonly<Record<number, string>> = { 1: tx('Easy'), 2: tx('Steady'), 3: tx('Hard'), 4: tx('Very hard'), 5: tx('All out') };
const METRIC_NAMES: Readonly<Record<Metric, string>> = { distance: tx('Distance'), elevation: tx('Elevation gain'), laps: tx('Laps [pool]'), rounds: tx('Rounds') };

/** A set's numbers said in a row: « 60 kg × 10 », « 1:30 », « 20:00 · 3,2 km · niv. 8 ». */
export function setWords(set: SetValues, exercise: Exercise, settings: Pick<SportSettings, 'unit'>): string {
  const parts: string[] = [];
  const weight = set.weight !== null && set.weight > 0 ? `${exercise.track === 'assisted' ? '−' : exercise.track === 'reps' ? '+' : ''}${weightFigure(set.weight, settings.unit)} ${settings.unit}` : null;
  if (exercise.track === 'cardio') {
    if (set.seconds !== null) parts.push(formatClockTime(set.seconds));
    if (set.distance !== null) parts.push(formatDistance(set.distance));
    if (set.level !== null) parts.push(t('level {level}', { level: set.level }));
  } else if (exercise.track === 'time') {
    if (set.seconds !== null) parts.push(formatClockTime(set.seconds));
    if (weight) parts.push(weight);
  } else {
    if (weight && set.reps !== null) return t('{weight} × {reps}', { weight, reps: set.reps });
    if (set.reps !== null) parts.push(t('{reps} reps', { reps: set.reps }));
    if (weight) parts.push(weight);
  }
  return parts.join(' · ') || '–';
}

// ── the card: the set to do now ────────────────────────────────────────────

function SetCard({ session, step, book, settings, live, onDone }: { readonly session: Session; readonly step: Step; readonly book: ExerciseBook; readonly settings: SportSettings; readonly live: boolean; readonly onDone: () => void }) {
  const entry = session.exercises.find(each => each.key === step.key);
  const set = entry?.sets[step.index];
  const sessions = useSportStore(state => state.sessions);
  const last = entry ? lastPerformance(Object.values(sessions), entry.exercise, { before: session.startedAt, except: session.id }) : null;
  if (!entry || !set) return null;
  const exercise = exerciseOf(book, entry.exercise);
  const before = previousSet(last, entry.sets, step.index);
  const unit = settings.unit;
  const sameKind = entry.sets.filter(each => each.kind === set.kind);
  const rank = entry.sets.slice(0, step.index + 1).filter(each => each.kind === set.kind).length;
  const change = (patch: Partial<SetValues>): void => {
    changeSession(session.id, current => updateSet(current, entry.key, step.index, patch));
  };
  const fields = TRACK_FIELDS[exercise.track];
  const weightLabel = exercise.track === 'assisted' ? t('Help') : exercise.track === 'reps' || exercise.track === 'time' ? t('Added weight') : t('Weight');
  return (
    <OutlinedBox kind="panel" lift="card" className={`${styles.card} paper`} aria-label={t('Set to do')}>
      <div className={styles.cardHead}>
        <h2 className={`${styles.cardTitle} t-title`}>{exercise.name}</h2>
        <span className={`${styles.cardStep} t-meta-strong tabular`}>
          {set.kind === 'work' ? t('Set {count} of {total}', { count: rank, total: sameKind.length }) : `${t(KIND_NAMES[set.kind])} · ${rank}/${sameKind.length}`}
        </span>
      </div>
      {exercise.setting || before ? (
        <p className={`${styles.cardMeta} t-meta`}>
          {exercise.setting ? (
            <span className={styles.metaSlot}>
              <Icon name="settings" size={14} />
              {exercise.setting}
            </span>
          ) : null}
          {before ? <span className={styles.metaSlot}>{t('Last time {set}', { set: setWords(before, exercise, settings) })}</span> : null}
        </p>
      ) : null}
      <div className={styles.steppers} data-count={fields.length}>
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
          if (field === 'seconds')
            return (
              <Stepper
                key={field}
                label={t('Time [length]')}
                value={set.seconds}
                hint={before?.seconds ?? null}
                step={exercise.track === 'cardio' ? 60 : 5}
                whole
                format={formatClockTime}
                onChange={value => change({ seconds: value })}
              />
            );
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
      </div>
      {live ? (
        <Button
          icon="check"
          stretch
          className={styles.doneButton}
          onClick={() => {
            unlockSound();
            toggleSet(session.id, entry.key, step.index);
            onDone();
          }}
        >
          {set.done ? t('Done again') : t('Set done')}
        </Button>
      ) : (
        <Button kind="tonal" stretch className={styles.bigButton} onClick={onDone}>
          {t('Done')}
        </Button>
      )}
    </OutlinedBox>
  );
}

// ── the exercises and their sets ───────────────────────────────────────────

function SetRow({ session, entry, set, index, exercise, settings, focused, onFocus }: { readonly session: Session; readonly entry: SessionExercise; readonly set: SessionSet; readonly index: number; readonly exercise: Exercise; readonly settings: SportSettings; readonly focused: boolean; readonly onFocus: () => void }) {
  const number = entry.sets.slice(0, index + 1).filter(each => each.kind === 'work').length;
  const tag = set.kind === 'work' ? String(number) : t(KIND_TAGS[set.kind]);
  const live = session.endedAt === null;
  return (
    <li className={styles.setRow} data-done={set.done || undefined} data-focused={focused || undefined}>
      <button
        type="button"
        className={`${styles.setTag} t-meta-strong tabular`}
        data-kind={set.kind}
        onClick={() => changeSession(session.id, current => updateSet(current, entry.key, index, { kind: NEXT_KIND[set.kind] }))}
        aria-label={t('{kind}: change its kind', { kind: t(KIND_NAMES[set.kind]) })}
        data-tip={t(KIND_NAMES[set.kind])}
      >
        {tag}
      </button>
      <button type="button" className={styles.setMain} onClick={onFocus} aria-current={focused || undefined}>
        <span className="t-body tabular">{setWords(set, exercise, settings)}</span>
      </button>
      {live || !set.done ? (
        <Checkbox
          checked={set.done}
          recede
          label={set.done ? t('Mark the set as not done') : t('Mark the set as done')}
          onToggle={() => {
            unlockSound();
            toggleSet(session.id, entry.key, index);
          }}
        />
      ) : null}
      <IconButton icon="close" label={t('Remove the set')} compact onClick={() => changeSession(session.id, current => removeSet(current, entry.key, index))} className={styles.setRemove} />
    </li>
  );
}

function ExerciseBlock({ session, entry, position, count, book, settings, focus, onFocus, onSwap }: { readonly session: Session; readonly entry: SessionExercise; readonly position: number; readonly count: number; readonly book: ExerciseBook; readonly settings: SportSettings; readonly focus: Step | null; readonly onFocus: (step: Step) => void; readonly onSwap: (key: string) => void }) {
  const exercise = exerciseOf(book, entry.exercise);
  const machine = equipmentName(exercise);
  const more = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState(false);
  const items: MenuItem[] = [
    { label: t('Open its progress'), icon: 'progress', onSelect: () => navigate(paths.exercise(exercise.id)) },
    { label: t('Swap for another exercise'), icon: 'shuffle', onSelect: () => onSwap(entry.key) },
    ...(position > 0 ? [{ label: t('Move up'), icon: 'arrowUp' as const, onSelect: () => changeSession(session.id, current => moveExercise(current, entry.key, position - 1)) }] : []),
    ...(position < count - 1 ? [{ label: t('Move down'), icon: 'arrowDown' as const, onSelect: () => changeSession(session.id, current => moveExercise(current, entry.key, position + 1)) }] : []),
    {
      label: t('Remove from the session'),
      icon: 'trash',
      danger: true,
      separatorBefore: true,
      onSelect: () => showUndo(t('Exercise removed'), changeSession(session.id, current => removeExercise(current, entry.key))),
    },
  ];
  return (
    <section className={styles.exercise} aria-label={exercise.name}>
      <header className={styles.exerciseHead}>
        <div className={styles.exerciseTitles}>
          <h3 className="t-body-strong">{exercise.name}</h3>
          {machine || exercise.setting ? <span className="t-meta">{[machine, exercise.setting].filter(Boolean).join(' · ')}</span> : null}
        </div>
        <IconButton ref={more} icon="more" label={t('More on {exercise}', { exercise: exercise.name })} onClick={() => setMenu(true)} hasPopup="menu" expanded={menu} />
        <Menu open={menu} anchor={more} onDismiss={() => setMenu(false)} items={items} label={exercise.name} />
      </header>
      <ol className={styles.sets}>
        {entry.sets.map((set, index) => (
          <SetRow key={index} session={session} entry={entry} set={set} index={index} exercise={exercise} settings={settings} focused={focus?.key === entry.key && focus.index === index} onFocus={() => onFocus({ key: entry.key, index })} />
        ))}
      </ol>
      <Button kind="text" icon="plus" small onClick={() => changeSession(session.id, current => addSet(current, entry.key))}>
        {t('Set [add]')}
      </Button>
    </section>
  );
}

function Exercises({ session, book, settings, focus, onFocus }: { readonly session: Session; readonly book: ExerciseBook; readonly settings: SportSettings; readonly focus: Step | null; readonly onFocus: (step: Step) => void }) {
  const [picking, setPicking] = useState(false);
  const [swapping, setSwapping] = useState<string | null>(null);
  return (
    <>
      <div className={styles.exercises}>
        {session.exercises.map((entry, index) => (
          <ExerciseBlock
            key={entry.key}
            session={session}
            entry={entry}
            position={index}
            count={session.exercises.length}
            book={book}
            settings={settings}
            focus={focus}
            onFocus={onFocus}
            onSwap={key => {
              setSwapping(key);
              setPicking(true);
            }}
          />
        ))}
      </div>
      <Button kind="tonal" icon="plus" stretch className={styles.bigButton} onClick={() => setPicking(true)}>
        {t('Add an exercise')}
      </Button>
      <ExercisePicker
        open={picking}
        onClose={() => {
          setPicking(false);
          setSwapping(null);
        }}
        onPick={id => {
          const key = createId();
          if (swapping) changeSession(session.id, current => swapExercise(current, swapping, id));
          else changeSession(session.id, current => addExercise(current, id, sessionList(useSportStore.getState()), key));
          setPicking(false);
          setSwapping(null);
          if (!swapping) onFocus({ key, index: 0 });
        }}
      />
    </>
  );
}

// ── running ────────────────────────────────────────────────────────────────

function Chronometer({ session }: { readonly session: Session }) {
  const now = useTick(1000, session.endedAt === null);
  return (
    <span className={`${styles.chrono} tabular`} role="timer" aria-label={t('Time of the session')}>
      {formatClockTime(elapsedSeconds(session, now))}
    </span>
  );
}

/** « Terminer »: asks first when sets are left undone in the weight room (they go). */
function FinishButton({ session }: { readonly session: Session }) {
  const [asking, setAsking] = useState(false);
  const left = undoneSets(session);
  const done = (): void => {
    finish(session.id);
    setAsking(false);
  };
  return (
    <>
      <Button
        kind="tonal"
        icon="stop"
        onClick={() => {
          if (left > 0 && session.activity === WEIGHTS) setAsking(true);
          else done();
        }}
        className={styles.bigButton}
      >
        {t('Finish')}
      </Button>
      <Confirm
        open={asking}
        title={t('Finish the session?')}
        message={t('{sets} not done will be left out.', { sets: plural(left, 'set') })}
        confirmLabel={t('Finish')}
        onConfirm={done}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}

function RunningHead({ session, title }: { readonly session: Session; readonly title: string }) {
  return (
    <header className={styles.liveHead}>
      <div className={styles.liveTitles}>
        <h1 className={`${styles.liveTitle} t-title`}>{title}</h1>
        <Chronometer session={session} />
      </div>
      <FinishButton session={session} />
    </header>
  );
}

function LiveWeights({ session, title }: { readonly session: Session; readonly title: string }) {
  const book = useBook();
  const settings = useSportStore(state => state.settings);
  const [chosen, setChosen] = useState<Step | null>(null);
  // The card shows the set chosen while it is still there, else the first not done.
  const focus = chosen && session.exercises.some(entry => entry.key === chosen.key && entry.sets[chosen.index]) ? chosen : currentStep(session);
  return (
    <div className={`${styles.screen} ${styles.live}`}>
      <RunningHead session={session} title={title} />
      <RestPanel sessionId={session.id} />
      {focus ? (
        <SetCard
          session={session}
          step={focus}
          book={book}
          settings={settings}
          live
          onDone={() => {
            const fresh = useSportStore.getState().sessions[session.id];
            setChosen(fresh ? stepAfter(fresh, focus) : null);
          }}
        />
      ) : session.exercises.length > 0 ? (
        <OutlinedBox kind="panel" className={`${styles.allDone} paper`}>
          <Icon name="check" size={28} />
          <p className="t-body-strong">{t('Every set is done.')}</p>
          <p className="t-meta">{t('Add an exercise, or finish the session.')}</p>
        </OutlinedBox>
      ) : null}
      {session.exercises.length === 0 ? <EmptyLine text={t('Add your first exercise: the chronometer is running.')} glyph="dumbbell" align="center" /> : null}
      <Exercises session={session} book={book} settings={settings} focus={focus} onFocus={setChosen} />
    </div>
  );
}

function LiveActivity({ session, title }: { readonly session: Session; readonly title: string }) {
  const activity = activityOf(session.activity);
  return (
    <div className={`${styles.screen} ${styles.live}`}>
      <div className={styles.activityLive}>
        <EmblemStone id={session.activity} emblem={activity.art} color={activity.color} size={64} width={120} height={120} />
        <h1 className={`${styles.liveTitle} t-title`}>{title}</h1>
        <Chronometer session={session} />
        <FinishButton session={session} />
      </div>
    </div>
  );
}

// ── over ───────────────────────────────────────────────────────────────────

function Effort({ session }: { readonly session: Session }) {
  return (
    <div className={styles.chips} role="radiogroup" aria-label={t('How it felt')}>
      {EFFORTS.map(value => (
        <button key={value} type="button" role="radio" aria-checked={session.effort === value} className={styles.chip} onClick={() => setEffort(session.id, session.effort === value ? null : value)}>
          {t(EFFORT_NAMES[value]!)}
        </button>
      ))}
    </div>
  );
}

function Note({ session }: { readonly session: Session }) {
  const [text, setText] = useState(session.note);
  const since = useRef<string>(session.note);
  useEffect(() => {
    if (session.note !== since.current) {
      since.current = session.note;
      setText(session.note);
    }
  }, [session.note]);
  const save = (): void => {
    since.current = saveSessionNote(session.id, since.current, text);
  };
  return <TextField label={t('Note')} value={text} onChange={setText} onBlur={save} multiline maxLength={4000} placeholder={t('How it went, what to change next time')} />;
}

function Metrics({ session }: { readonly session: Session }) {
  const activity = activityOf(session.activity);
  if (activity.metrics.length === 0) return null;
  const set = (metric: Metric, value: number | null): void => {
    const next = { ...session.metrics };
    if (value === null) delete next[metric];
    else next[metric] = value;
    setMetrics(session.id, next);
  };
  return (
    <div className={styles.steppers} data-count={activity.metrics.length}>
      {activity.metrics.map(metric =>
        metric === 'distance' ? (
          <Stepper key={metric} label={t(METRIC_NAMES[metric])} unit="km" value={session.metrics.distance === undefined ? null : session.metrics.distance / 1000} step={0.5} format={value => formatNumber(value, 2)} onChange={value => set(metric, value === null ? null : value * 1000)} />
        ) : (
          <Stepper key={metric} label={t(METRIC_NAMES[metric])} unit={metric === 'elevation' ? 'm' : undefined} value={session.metrics[metric] ?? null} step={metric === 'elevation' ? 10 : 1} whole format={value => formatNumber(value, 0)} onChange={value => set(metric, value)} />
        ),
      )}
    </div>
  );
}

function Summary({ session, title }: { readonly session: Session; readonly title: string }) {
  const book = useBook();
  const settings = useSportStore(state => state.settings);
  const sessions = useSportStore(state => state.sessions);
  const now = useMinute();
  const totals = sessionTotals(session, book, now);
  const records = useMemo(() => newRecords(session, Object.values(sessions), id => exerciseOf(book, id).track), [session, sessions, book]);
  const [editing, setEditing] = useState<Step | null>(null);
  const weights = session.activity === WEIGHTS;
  const facts = [formatLength(totals.seconds), totals.sets > 0 ? plural(totals.sets, 'set') : null, totals.volume > 0 ? formatVolume(totals.volume, settings.unit) : null, totals.distance > 0 ? formatDistance(totals.distance) : null].filter((fact): fact is string => fact !== null);
  return (
    <div className={styles.screen}>
      <header className={styles.summaryHead}>
        <h1 className={`${styles.pageTitle} t-display`}>{title}</h1>
        <p className="t-meta">
          {t('{day}, {from} to {to}', { day: formatDay(session.startedAt, now), from: formatClock(session.startedAt), to: formatClock(session.endedAt ?? now) })}
        </p>
      </header>
      <ul className={styles.facts} aria-label={t('In all')}>
        {facts.map(fact => (
          <li key={fact} className={`${styles.fact} t-title tabular`}>
            {fact}
          </li>
        ))}
      </ul>
      {records.length > 0 ? (
        <OutlinedBox kind="panel" className={`${styles.records} paper`} aria-label={t('Records')}>
          <h2 className={`${styles.sectionTitle} t-section`}>
            <Icon name="trophy" size={20} />
            {plural(records.length, 'new record', 'new records')}
          </h2>
          <ul className={styles.recordList}>
            {records.map(record => (
              <li key={`${record.exercise}:${record.kind}`} className={styles.recordRow}>
                <span className="t-body">{exerciseOf(book, record.exercise).name}</span>
                <span className="t-meta">{t(RECORD_NAMES[record.kind])}</span>
                <span className={`${styles.recordValue} t-body-strong tabular`}>{recordWords(record, settings.unit)}</span>
              </li>
            ))}
          </ul>
        </OutlinedBox>
      ) : null}
      {weights ? (
        <>
          {editing ? <SetCard session={session} step={editing} book={book} settings={settings} live={false} onDone={() => setEditing(null)} /> : null}
          {session.exercises.length > 0 ? <Exercises session={session} book={book} settings={settings} focus={editing} onFocus={setEditing} /> : <EmptyLine text={t('No set was done in this session.')} glyph="dumbbell" />}
        </>
      ) : (
        <Metrics session={session} />
      )}
      <section className={styles.block} aria-label={t('How it felt')}>
        <h2 className={`${styles.sectionTitle} t-section`}>{t('How it felt')}</h2>
        <Effort session={session} />
      </section>
      <Note session={session} />
      <div className={styles.footActions}>
        {weights && session.routineId === null && session.exercises.length > 0 ? (
          <Button
            kind="tonal"
            icon="list"
            onClick={() => {
              const id = createRoutine(title, session);
              navigate(paths.routine(id));
            }}
          >
            {t('Save as a routine')}
          </Button>
        ) : null}
        <Button
          kind="dangerText"
          icon="trash"
          onClick={() => {
            const undo = trashSession(session.id);
            navigate(paths.history);
            showUndo(t('Session moved to the bin'), undo);
          }}
        >
          {t('Delete')}
        </Button>
      </div>
    </div>
  );
}

export function SessionScreen({ id }: { readonly id: string }) {
  const session = useSportStore(state => state.sessions[id]);
  const routines = useSportStore(state => state.routines);
  const look = useMemo(() => (session ? sessionLook(session, routinesById(Object.values(routines))) : null), [session, routines]);
  if (!session || !look || session.deletedAt !== null) {
    return (
      <div className={styles.screen}>
        <EmptyLine text={t('This session is no longer here.')} glyph="dumbbell" action={{ label: t('Back to Sport'), onClick: () => navigate(HOME) }} />
      </div>
    );
  }
  if (session.endedAt === null) return session.activity === WEIGHTS ? <LiveWeights session={session} title={look.title} /> : <LiveActivity session={session} title={look.title} />;
  return <Summary session={session} title={look.title} />;
}

