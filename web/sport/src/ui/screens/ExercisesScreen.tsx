/**
 * The exercises: those done lately first, each with when and what last time; then the whole
 * catalogue by muscle, one's own beside it. A search reads French and English names, machines and
 * muscles. A row opens the exercise: its records, its progress, its settings.
 */
import { useMemo, useState } from 'react';

import { t } from '@unlease/core/i18n';
import { formatRelative } from '@unlease/core/services/format';
import { byMuscle, equipmentName, recentExercises, searchExercises } from '@unlease/sport/services/exercises';
import { lastPerformance } from '@unlease/sport/services/previous';
import type { Exercise } from '@unlease/sport/models/exercise';

import { useMinute } from '@shared/app/hooks/useMinute';
import { EmptyLine } from '@shared/ui/components/EmptyLine';
import { TextField } from '@shared/ui/components/TextField';
import { Link } from '@shared/ui/router';
import { useBook, useSportStore } from '../../app/store/library';
import { paths } from '../routes';
import styles from '../sport.module.css';
import { setWords } from './SessionScreen';

function Row({ exercise, meta }: { readonly exercise: Exercise; readonly meta: string | null }) {
  return (
    <li>
      <Link to={paths.exercise(exercise.id)} className={styles.exerciseRow}>
        <span className="t-body">{exercise.name}</span>
        {meta ? <span className="t-meta">{meta}</span> : null}
      </Link>
    </li>
  );
}

export function ExercisesScreen() {
  const now = useMinute();
  const [query, setQuery] = useState('');
  const sessions = useSportStore(state => state.sessions);
  const settings = useSportStore(state => state.settings);
  const book = useBook();
  const all = useMemo(() => Object.values(sessions), [sessions]);
  const found = useMemo(() => searchExercises(book, query), [book, query]);
  const recent = useMemo(() => (query.trim() ? [] : recentExercises(book, all, 12)), [book, all, query]);
  const groups = useMemo(() => byMuscle(found), [found]);
  const lastOf = (exercise: Exercise): string | null => {
    const last = lastPerformance(all, exercise.id);
    const set = last?.sets.find(each => each.kind !== 'warmup') ?? last?.sets[0];
    return last && set ? `${formatRelative(last.at, now)} · ${setWords(set, exercise, settings)}` : null;
  };
  return (
    <div className={styles.screen}>
      <header className={styles.pageHead}>
        <h1 className={`${styles.pageTitle} t-display`}>{t('Exercises')}</h1>
      </header>
      <TextField ariaLabel={t('Search an exercise or a machine')} placeholder={t('Search an exercise or a machine')} value={query} onChange={setQuery} enterKeyHint="search" />
      {recent.length > 0 ? (
        <section className={styles.block} aria-labelledby="sport-recent">
          <h2 id="sport-recent" className={`${styles.sectionTitle} t-section`}>
            {t('Done lately')}
          </h2>
          <ul className={styles.exerciseRows}>
            {recent.map(exercise => (
              <Row key={exercise.id} exercise={exercise} meta={lastOf(exercise)} />
            ))}
          </ul>
        </section>
      ) : null}
      {groups.map(group => (
        <section key={group.muscle} className={styles.block} aria-label={group.name}>
          <h2 className={`${styles.sectionTitle} t-section`}>{group.name}</h2>
          <ul className={styles.exerciseRows}>
            {group.exercises.map(exercise => (
              <Row key={exercise.id} exercise={exercise} meta={equipmentName(exercise)} />
            ))}
          </ul>
        </section>
      ))}
      {groups.length === 0 ? <EmptyLine text={t('No exercise by that name.')} glyph="search" replayKey={query} /> : null}
    </div>
  );
}
