/**
 * Picking an exercise: beside the page (the side sheet; the screen's own sheet under 720px), a search
 * that reads French and English names, machines and muscles; before anything is typed, the exercises
 * done lately, then every one by muscle. Each row is pressed whole: its name, its machine. At the
 * foot, « Créer un exercice »: a name, a muscle, how it is counted, for a machine the catalogue does
 * not know.
 */
import { useMemo, useState } from 'react';

import { getLocale, t, tx } from '@unlease/core/i18n';
import { MUSCLE_NAMES, MUSCLES, TRACKS, type Muscle, type Track } from '@unlease/sport/data/catalogue';
import type { Exercise } from '@unlease/sport/models/exercise';
import { byMuscle, equipmentName, recentExercises, searchExercises } from '@unlease/sport/services/exercises';

import { Button } from '@shared/ui/components/Button';
import { DialogFrame } from '@shared/ui/components/Dialog';
import { EmptyLine } from '@shared/ui/components/EmptyLine';
import { Icon } from '@shared/ui/components/Icon';
import { Layer } from '@shared/ui/components/Layer';
import { SelectField } from '@shared/ui/components/SelectField';
import { TextField } from '@shared/ui/components/TextField';
import { createExercise } from '../../app/store/actions';
import { bookOf, sessionList, useSportStore } from '../../app/store/library';
import styles from '../sport.module.css';

export const TRACK_NAMES: Readonly<Record<Track, string>> = {
  weight: tx('Weight and reps'),
  reps: tx('Reps, bodyweight'),
  assisted: tx('Reps, assisted'),
  time: tx('Time held'),
  cardio: tx('Time and distance'),
};

function Row({ exercise, onPick }: { readonly exercise: Exercise; readonly onPick: (id: string) => void }) {
  const machine = equipmentName(exercise);
  return (
    <li>
      <button type="button" className={styles.pickRow} onClick={() => onPick(exercise.id)}>
        <span className={`${styles.pickName} t-body`}>{exercise.name}</span>
        {machine ? <span className="t-meta">{machine}</span> : null}
      </button>
    </li>
  );
}

function NewExercise({ initialName, onMade, onCancel }: { readonly initialName: string; readonly onMade: (id: string) => void; readonly onCancel: () => void }) {
  const [name, setName] = useState(initialName);
  const [muscle, setMuscle] = useState<Muscle>('full');
  const [track, setTrack] = useState<Track>('weight');
  const [error, setError] = useState<string | null>(null);
  return (
    <div className={styles.newExercise}>
      <TextField label={t('Name')} value={name} onChange={setName} error={error} autoFocus maxLength={80} />
      <SelectField<Muscle> label={t('Muscle group')} value={muscle} options={MUSCLES.map(each => ({ value: each, label: t(MUSCLE_NAMES[each]) }))} onChange={setMuscle} />
      <SelectField<Track> label={t('Counted as')} value={track} options={TRACKS.map(each => ({ value: each, label: t(TRACK_NAMES[each]) }))} onChange={setTrack} />
      <div className={styles.formActions}>
        <Button kind="text" onClick={onCancel}>
          {t('Cancel')}
        </Button>
        <Button
          onClick={() => {
            if (!name.trim()) {
              setError(t('Give it a name.'));
              return;
            }
            onMade(createExercise({ name, muscle, equipment: null, track }));
          }}
        >
          {t('Create')}
        </Button>
      </div>
    </div>
  );
}

export function ExercisePicker({ open, onClose, onPick }: { readonly open: boolean; readonly onClose: () => void; readonly onPick: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [making, setMaking] = useState(false);
  const state = useSportStore();
  const book = bookOf(state, getLocale());
  const found = useMemo(() => searchExercises(book, query), [book, query]);
  const recent = useMemo(() => (query.trim() ? [] : recentExercises(book, sessionList(state))), [book, query, state]);
  const groups = useMemo(() => byMuscle(found), [found]);
  const pick = (id: string): void => {
    onPick(id);
    setQuery('');
    setMaking(false);
  };
  return (
    <Layer open={open} onDismiss={onClose} kind="side" label={t('Add an exercise')}>
      <DialogFrame title={t('Add an exercise')} onClose={onClose} kind="list" className={styles.picker}>
        <div className={styles.pickSearch}>
          <TextField ariaLabel={t('Search an exercise or a machine')} placeholder={t('Search an exercise or a machine')} value={query} onChange={setQuery} autoFocus enterKeyHint="search" />
        </div>
        {making ? (
          <NewExercise initialName={query} onMade={pick} onCancel={() => setMaking(false)} />
        ) : (
          <>
            {recent.length > 0 ? (
              <section className={styles.pickGroup} aria-label={t('Lately')}>
                <h3 className={`${styles.pickHead} t-meta-strong`}>{t('Lately')}</h3>
                <ul className={styles.pickList}>
                  {recent.map(exercise => (
                    <Row key={exercise.id} exercise={exercise} onPick={pick} />
                  ))}
                </ul>
              </section>
            ) : null}
            {groups.map(group => (
              <section key={group.muscle} className={styles.pickGroup} aria-label={group.name}>
                <h3 className={`${styles.pickHead} t-meta-strong`}>{group.name}</h3>
                <ul className={styles.pickList}>
                  {group.exercises.map(exercise => (
                    <Row key={exercise.id} exercise={exercise} onPick={pick} />
                  ))}
                </ul>
              </section>
            ))}
            {groups.length === 0 ? <EmptyLine text={t('No exercise by that name.')} glyph="search" replayKey={query} /> : null}
            <button type="button" className={styles.pickCreate} onClick={() => setMaking(true)}>
              <Icon name="plus" size={20} />
              <span className="t-body">{query.trim() ? t('Create “{name}”', { name: query.trim() }) : t('Create an exercise')}</span>
            </button>
          </>
        )}
      </DialogFrame>
    </Layer>
  );
}
