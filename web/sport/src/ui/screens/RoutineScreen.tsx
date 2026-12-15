/**
 * A routine: its name, its look (a cut-out and a pigment, as a collection of Carnet wears them), its
 * exercises in order, each with how many sets and the numbers aimed at (a weight left empty takes
 * last time's), its rest; « Commencer » as the page's one filled button; the bin at its foot.
 */
import { useRef, useState } from 'react';

import { t } from '@unlease/core/i18n';
import { createId } from '@unlease/core/services/ids';
import { formatNumber } from '@unlease/core/services/format';
import { LINE_COLOR_NAMES, LINE_COLORS } from '@unlease/design/colors';
import { EMBLEM_NAMES, EMBLEMS } from '@unlease/design/emblems';
import { SPORT_EMBLEM_NAMES, SPORT_EMBLEMS } from '@unlease/design/sportEmblems';
import type { SportArt } from '@unlease/sport/data/catalogue';
import type { RoutineExercise } from '@unlease/sport/models/routine';
import { REST_CHOICES } from '@unlease/sport/models/settings';
import { equipmentName, exerciseOf, type ExerciseBook } from '@unlease/sport/services/exercises';
import { addRoutineExercise, moveRoutineExercise, removeRoutineExercise, setCount, setRoutineRest, setTargets } from '@unlease/sport/services/routines';
import { MAIN_FIELD } from '@unlease/sport/services/session';
import { formatClockTime, fromKg, readDuration, toKg, weightStep } from '@unlease/sport/services/units';

import { showUndo } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { Emblem, EmblemStone } from '@shared/ui/components/Emblem';
import { EmptyLine } from '@shared/ui/components/EmptyLine';
import { IconButton } from '@shared/ui/components/IconButton';
import { Layer } from '@shared/ui/components/Layer';
import { DialogFrame } from '@shared/ui/components/Dialog';
import { Menu, type MenuItem } from '@shared/ui/components/Menu';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { SelectField } from '@shared/ui/components/SelectField';
import { TextField } from '@shared/ui/components/TextField';
import { navigate } from '@shared/ui/router';
import { changeRoutine, trashRoutine } from '../../app/store/actions';
import { useBook, useSportStore } from '../../app/store/library';
import { ExercisePicker } from '../features/ExercisePicker';
import { Stepper } from '../features/Stepper';
import { HOME } from '../routes';
import styles from '../sport.module.css';
import { begin } from './HomeScreen';

const ARTS: readonly SportArt[] = [...SPORT_EMBLEMS, ...EMBLEMS];
const artName = (art: SportArt): string => ((SPORT_EMBLEM_NAMES as Readonly<Record<string, string>>)[art] ?? (EMBLEM_NAMES as Readonly<Record<string, string>>)[art] ?? art);

function LookPicker({ routineId, open, onClose }: { readonly routineId: string; readonly open: boolean; readonly onClose: () => void }) {
  const routine = useSportStore(state => state.routines[routineId]);
  if (!routine) return null;
  return (
    <Layer open={open} onDismiss={onClose} kind="center" label={t('Its look')}>
      <DialogFrame title={t('Its look')} onClose={onClose} className={styles.lookDialog}>
        <div className={styles.lookGrid} role="radiogroup" aria-label={t('Cut-out')}>
          {ARTS.map(art => (
            <button key={art} type="button" role="radio" aria-checked={routine.art === art} className={styles.lookTile} data-line={routine.color} onClick={() => changeRoutine(routineId, current => ({ ...current, art }))} aria-label={artName(art)} data-tip={artName(art)}>
              <Emblem emblem={art} color={routine.color} size={30} />
            </button>
          ))}
        </div>
        <div className={styles.swatches} role="radiogroup" aria-label={t('Colour')}>
          {LINE_COLORS.map(color => (
            <button key={color} type="button" role="radio" aria-checked={routine.color === color} className={styles.swatch} data-line={color} onClick={() => changeRoutine(routineId, current => ({ ...current, color }))} aria-label={LINE_COLOR_NAMES[color]} data-tip={LINE_COLOR_NAMES[color]} />
          ))}
        </div>
      </DialogFrame>
    </Layer>
  );
}

function RoutineEntry({ routineId, entry, position, count, book }: { readonly routineId: string; readonly entry: RoutineExercise; readonly position: number; readonly count: number; readonly book: ExerciseBook }) {
  const unit = useSportStore(state => state.settings.unit);
  const exercise = exerciseOf(book, entry.exercise);
  const machine = equipmentName(exercise);
  const more = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState(false);
  const work = entry.sets.filter(set => set.kind !== 'warmup');
  const first = work[0] ?? entry.sets[0];
  const main = MAIN_FIELD[exercise.track];
  const items: MenuItem[] = [
    ...(position > 0 ? [{ label: t('Move up'), icon: 'arrowUp' as const, onSelect: () => changeRoutine(routineId, current => moveRoutineExercise(current, entry.key, position - 1)) }] : []),
    ...(position < count - 1 ? [{ label: t('Move down'), icon: 'arrowDown' as const, onSelect: () => changeRoutine(routineId, current => moveRoutineExercise(current, entry.key, position + 1)) }] : []),
    { label: t('Remove from the routine'), icon: 'trash', danger: true, separatorBefore: position > 0 || position < count - 1, onSelect: () => showUndo(t('Exercise removed'), changeRoutine(routineId, current => removeRoutineExercise(current, entry.key))) },
  ];
  return (
    <OutlinedBox kind="card" className={`${styles.routineEntry} paper`}>
      <header className={styles.exerciseHead}>
        <div className={styles.exerciseTitles}>
          <h3 className="t-body-strong">{exercise.name}</h3>
          {machine ? <span className="t-meta">{machine}</span> : null}
        </div>
        <IconButton ref={more} icon="more" label={t('More on {exercise}', { exercise: exercise.name })} onClick={() => setMenu(true)} hasPopup="menu" expanded={menu} />
        <Menu open={menu} anchor={more} onDismiss={() => setMenu(false)} items={items} label={exercise.name} />
      </header>
      <div className={styles.steppers} data-count={exercise.track === 'weight' || exercise.track === 'assisted' ? 3 : 2}>
        <Stepper label={t('Sets')} value={work.length} step={1} whole format={value => formatNumber(value, 0)} onChange={value => changeRoutine(routineId, current => setCount(current, entry.key, Math.max(1, value ?? 1) + (entry.sets.length - work.length)))} />
        {exercise.track === 'weight' || exercise.track === 'assisted' ? (
          <Stepper
            label={exercise.track === 'assisted' ? t('Help') : t('Weight')}
            unit={unit}
            value={first && first.weight !== null ? fromKg(first.weight, unit) : null}
            step={weightStep(unit)}
            format={value => formatNumber(value, 2)}
            onChange={value => changeRoutine(routineId, current => setTargets(current, entry.key, { weight: value === null ? null : toKg(value, unit) }))}
          />
        ) : null}
        {main === 'reps' ? (
          <Stepper label={t('Reps')} value={first?.reps ?? null} step={1} whole format={value => formatNumber(value, 0)} onChange={value => changeRoutine(routineId, current => setTargets(current, entry.key, { reps: value }))} />
        ) : (
          <Stepper label={t('Time [length]')} value={first?.seconds ?? null} step={exercise.track === 'cardio' ? 60 : 5} whole format={formatClockTime} read={text => readDuration(text, exercise.track === 'cardio' ? 60 : 1)} onChange={value => changeRoutine(routineId, current => setTargets(current, entry.key, { seconds: value }))} />
        )}
      </div>
      <SelectField<string>
        label={t('Rest')}
        value={entry.rest === null ? '' : String(entry.rest)}
        options={[{ value: '', label: exercise.rest !== null ? t('Its own: {time}', { time: formatClockTime(exercise.rest) }) : t('As in Settings') }, ...REST_CHOICES.map(seconds => ({ value: String(seconds), label: formatClockTime(seconds) }))]}
        onChange={value => changeRoutine(routineId, current => setRoutineRest(current, entry.key, value === '' ? null : Number(value)))}
        icon="timer"
      />
    </OutlinedBox>
  );
}

export function RoutineScreen({ id }: { readonly id: string }) {
  const routine = useSportStore(state => state.routines[id]);
  const book = useBook();
  const [title, setTitle] = useState(routine?.title ?? '');
  const [picking, setPicking] = useState(false);
  const [look, setLook] = useState(false);
  if (!routine || routine.deletedAt !== null) {
    return (
      <div className={styles.screen}>
        <EmptyLine text={t('This routine is no longer here.')} glyph="list" action={{ label: t('Back to Sport'), onClick: () => navigate(HOME) }} />
      </div>
    );
  }
  return (
    <div className={styles.screen}>
      <header className={styles.routineHead}>
        <button type="button" className={styles.lookButton} onClick={() => setLook(true)} aria-label={t('Change its look')} data-tip={t('Change its look')}>
          <EmblemStone id={routine.id} emblem={routine.art} color={routine.color} size={40} width={72} height={72} />
        </button>
        <TextField
          ariaLabel={t('Name of the routine')}
          placeholder={t('Upper body, legs…')}
          value={title}
          onChange={setTitle}
          onBlur={() => title !== routine.title && changeRoutine(id, current => ({ ...current, title: title.trim().slice(0, 120) }))}
          className={styles.routineName}
          inputClassName="t-title"
          autoFocus={routine.title === '' && routine.exercises.length === 0}
          maxLength={120}
        />
      </header>
      <Button icon="go" stretch className={styles.startButton} iconSize={28} disabled={routine.exercises.length === 0} onClick={() => begin({ routineId: id })}>
        {t('Start the routine')}
      </Button>
      {routine.exercises.length === 0 ? <EmptyLine text={t('Add the exercises you do in this routine.')} glyph="dumbbell" align="center" /> : null}
      <div className={styles.exercises}>
        {routine.exercises.map((entry, index) => (
          <RoutineEntry key={entry.key} routineId={id} entry={entry} position={index} count={routine.exercises.length} book={book} />
        ))}
      </div>
      <Button kind="tonal" icon="plus" stretch className={styles.bigButton} onClick={() => setPicking(true)}>
        {t('Add an exercise')}
      </Button>
      <div className={styles.footActions}>
        <Button
          kind="dangerText"
          icon="trash"
          onClick={() => {
            const undo = trashRoutine(id);
            navigate(HOME);
            showUndo(t('Routine moved to the bin'), undo);
          }}
        >
          {t('Delete the routine')}
        </Button>
      </div>
      <ExercisePicker
        open={picking}
        onClose={() => setPicking(false)}
        onPick={exercise => {
          changeRoutine(id, current => addRoutineExercise(current, exercise, createId()));
          setPicking(false);
        }}
      />
      <LookPicker routineId={id} open={look} onClose={() => setLook(false)} />
    </div>
  );
}
