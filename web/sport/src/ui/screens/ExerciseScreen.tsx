/**
 * An exercise and one's progress on it: its name, its machine and muscle; its records; a chart of
 * each session's best (the heaviest weight, the estimated one-rep max, the volume; reps, a time or a
 * distance for what is counted so), over three months, a year or always; the sessions that hold it,
 * newest first, each with its sets; then what is kept of it: its rest, how its machine is set, hidden
 * from the picker (one's own: its name).
 */
import { useMemo, useState } from 'react';

import { t, tx } from '@unlease/core/i18n';
import { formatDay, formatNumber } from '@unlease/core/services/format';
import { MUSCLE_NAMES } from '@unlease/sport/data/catalogue';
import { REST_CHOICES } from '@unlease/sport/models/settings';
import { equipmentName, exerciseOf } from '@unlease/sport/services/exercises';
import { routinesById, sessionLook } from '@unlease/sport/services/history';
import { CHART_SPAN_NAMES, CHART_SPANS, exerciseSeries, SERIES_NAMES, TRACK_SERIES, withinSpan, type ChartSpan, type SeriesKind } from '@unlease/sport/services/progress';
import { exerciseRecords, RECORD_NAMES, recordWords } from '@unlease/sport/services/records';
import { formatClockTime, formatDistance, formatLength, fromKg } from '@unlease/sport/services/units';
import { isLive } from '@unlease/sport/models/session';

import { useMinute } from '@shared/app/hooks/useMinute';
import { SwitchMark } from '@shared/ui/components/Checkbox';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { Segmented } from '@shared/ui/components/Segmented';
import { SelectField } from '@shared/ui/components/SelectField';
import { TextField } from '@shared/ui/components/TextField';
import { Link } from '@shared/ui/router';
import { keepOnExercise } from '../../app/store/actions';
import { useBook, useSportStore } from '../../app/store/library';
import { LineChart } from '../features/Chart';
import { paths } from '../routes';
import styles from '../sport.module.css';
import { setWords } from './SessionScreen';

const DEFAULT_REST = tx('As in Settings');

function BlurField({ label, value, onSave, placeholder }: { readonly label: string; readonly value: string; readonly onSave: (value: string) => void; readonly placeholder?: string }) {
  const [text, setText] = useState(value);
  return <TextField label={label} value={text} onChange={setText} onBlur={() => text !== value && onSave(text)} placeholder={placeholder} maxLength={120} />;
}

export function ExerciseScreen({ id }: { readonly id: string }) {
  const now = useMinute();
  const sessions = useSportStore(state => state.sessions);
  const routines = useSportStore(state => state.routines);
  const settings = useSportStore(state => state.settings);
  const book = useBook();
  const exercise = exerciseOf(book, id);
  const all = useMemo(() => Object.values(sessions), [sessions]);
  const kinds = TRACK_SERIES[exercise.track];
  const [kind, setKind] = useState<SeriesKind>(kinds[0]!);
  const [span, setSpan] = useState<ChartSpan>('3m');
  const series = useMemo(() => exerciseSeries(all, id, exercise.track, kind), [all, id, exercise.track, kind]);
  const shown = useMemo(() => withinSpan(series, span, now), [series, span, now]);
  const best = useMemo(() => exerciseRecords(all, id, exercise.track), [all, id, exercise.track]);
  const done = useMemo(
    () =>
      all
        .filter(session => isLive(session) && session.endedAt !== null && session.exercises.some(entry => entry.exercise === id && entry.sets.some(set => set.done)))
        .sort((a, b) => b.startedAt - a.startedAt)
        .slice(0, 30),
    [all, id],
  );
  const byId = useMemo(() => routinesById(Object.values(routines)), [routines]);
  const format = (value: number): string => {
    if (kind === 'seconds') return exercise.track === 'cardio' ? formatLength(value) : formatClockTime(value);
    if (kind === 'distance') return formatDistance(value);
    if (kind === 'reps') return formatNumber(value, 0);
    return `${formatNumber(fromKg(value, settings.unit), kind === 'volume' ? 0 : 1)} ${settings.unit}`;
  };
  const machine = equipmentName(exercise);
  return (
    <div className={styles.screen}>
      <header className={styles.pageHead}>
        <div className={styles.pageTitles}>
          <h1 className={`${styles.pageTitle} t-display`}>{exercise.name}</h1>
          <p className="t-meta">{[t(MUSCLE_NAMES[exercise.muscle]), machine].filter(Boolean).join(' · ')}</p>
        </div>
      </header>
      {done.length === 0 ? (
        <EmptyState scene="progress" title={t('Not done yet')} text={t('Its records and its progress show here once a session holds it.')} />
      ) : (
        <>
          {best.length > 0 ? (
            <dl className={styles.recordFigures} aria-label={t('Records')}>
              {best.map(record => (
                <div key={record.kind} className={styles.recordFigure}>
                  <dt className="t-meta">{t(RECORD_NAMES[record.kind])}</dt>
                  <dd className="t-title tabular">{recordWords(record, settings.unit)}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          <OutlinedBox kind="panel" className={`${styles.chartPanel} paper`}>
            <div className={styles.chartControls}>
              {kinds.length > 1 ? <Segmented<SeriesKind> label={t('What the chart shows')} value={kind} options={kinds.map(each => ({ value: each, label: t(SERIES_NAMES[each]) }))} onChange={setKind} /> : <span className="t-body-strong">{t(SERIES_NAMES[kind])}</span>}
              <Segmented<ChartSpan> label={t('Over')} value={span} options={CHART_SPANS.map(each => ({ value: each, label: t(CHART_SPAN_NAMES[each]) }))} onChange={setSpan} />
            </div>
            {shown.length > 0 ? <LineChart points={shown} format={format} label={t(SERIES_NAMES[kind])} now={now} /> : <p className={`${styles.chartEmpty} t-meta`}>{t('Nothing in this span.')}</p>}
          </OutlinedBox>
          <section className={styles.block} aria-labelledby="sport-done">
            <h2 id="sport-done" className={`${styles.sectionTitle} t-section`}>
              {t('Sessions')}
            </h2>
            <ul className={styles.sessionRows}>
              {done.map(session => {
                const sets = session.exercises.filter(entry => entry.exercise === id).flatMap(entry => entry.sets.filter(set => set.done));
                return (
                  <li key={session.id}>
                    <Link to={paths.session(session.id)} className={styles.historyRow}>
                      <span className="t-body-strong">{formatDay(session.startedAt, now)}</span>
                      <span className="t-meta">{sessionLook(session, byId).title}</span>
                      <span className={`${styles.historySets} t-body tabular`}>{sets.map(set => setWords(set, exercise, settings)).join(', ')}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
      <section className={styles.block} aria-labelledby="sport-kept">
        <h2 id="sport-kept" className={`${styles.sectionTitle} t-section`}>
          {t('Settings [exercise]')}
        </h2>
        <div className={styles.formStack}>
          {exercise.custom ? <BlurField label={t('Name')} value={exercise.name} onSave={name => name.trim() && keepOnExercise(id, { name: name.trim() })} /> : null}
          <BlurField label={t('Machine setting')} value={exercise.setting} placeholder={t('Seat 4, back 2')} onSave={setting => keepOnExercise(id, { setting: setting.trim() })} />
          <SelectField<string>
            label={t('Rest between sets')}
            value={exercise.rest === null ? '' : String(exercise.rest)}
            options={[{ value: '', label: t(DEFAULT_REST) }, ...REST_CHOICES.map(seconds => ({ value: String(seconds), label: formatClockTime(seconds) }))]}
            onChange={value => keepOnExercise(id, { rest: value === '' ? null : Number(value) })}
            icon="timer"
          />
          <button type="button" role="switch" aria-checked={exercise.hidden} className={styles.toggle} onClick={() => keepOnExercise(id, { hidden: !exercise.hidden })}>
            <span className="t-body">{t('Hide from the list of exercises')}</span>
            <SwitchMark checked={exercise.hidden} />
          </button>
        </div>
      </section>
    </div>
  );
}
