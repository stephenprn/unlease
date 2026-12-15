/**
 * An exercise and one's progress on it, on the phone (the web's twin): its muscle and machine; its
 * records; a chart of each session's best (the heaviest weight, the estimated one-rep max, the
 * volume; reps, a time or a distance for what is counted so), over three months, a year or always;
 * the sessions that hold it; then what is kept of it: its rest, how its machine is set, hidden from
 * the picker.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t, tx } from '@unlease/core/i18n';
import { formatDay, formatNumber } from '@unlease/core/services/format';
import { MUSCLE_NAMES } from '@unlease/sport/data/catalogue';
import { isLive } from '@unlease/sport/models/session';
import { REST_CHOICES } from '@unlease/sport/models/settings';
import { equipmentName, exerciseOf } from '@unlease/sport/services/exercises';
import { routinesById, sessionLook } from '@unlease/sport/services/history';
import { CHART_SPAN_NAMES, CHART_SPANS, exerciseSeries, SERIES_NAMES, TRACK_SERIES, withinSpan, type ChartSpan, type SeriesKind } from '@unlease/sport/services/progress';
import { exerciseRecords, RECORD_NAMES, recordWords } from '@unlease/sport/services/records';
import { formatClockTime, formatDistance, formatLength, fromKg } from '@unlease/sport/services/units';
import { setWords } from '@unlease/sport/services/words';
import { keepOnExercise } from '@app/store/actions';
import { useBook, useLibraryStore } from '@app/store/libraryStore';
import { useMinute } from '@shared/app/hooks/useMinute';
import { AppText, EdgeScrollView, EmptyState, Ground, Icon, ListRow, Organic, Segmented, Sheet, Switch, TextField, TopBar } from '@shared/ui/components';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import { LineChart } from '../features/Chart';
import type { ScreenProps } from '../navigation/types';

const DEFAULT_REST = tx('As in Settings');

export function ExerciseScreen({ navigation, route }: ScreenProps<'Exercise'>) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const now = useMinute();
  const id = route.params.id;
  const sessions = useLibraryStore(s => s.sessions);
  const routines = useLibraryStore(s => s.routines);
  const settings = useLibraryStore(s => s.settings);
  const book = useBook();
  const exercise = exerciseOf(book, id);
  const all = useMemo(() => Object.values(sessions), [sessions]);
  const kinds = TRACK_SERIES[exercise.track];
  const [kind, setKind] = useState<SeriesKind>(kinds[0]!);
  const [span, setSpan] = useState<ChartSpan>('3m');
  const [rests, setRests] = useState(false);
  const [setting, setSetting] = useState(exercise.setting);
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
    <View style={styles.screen}>
      <Ground />
      <TopBar title={exercise.name} onBack={() => navigation.goBack()} />
      <EdgeScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AppText variant="meta" style={styles.inset}>
          {[t(MUSCLE_NAMES[exercise.muscle]), machine].filter(Boolean).join(' · ')}
        </AppText>
        {done.length === 0 ? (
          <EmptyState scene="progress" title={t('Not done yet')} text={t('Its records and its progress show here once a session holds it.')} />
        ) : (
          <>
            {best.length > 0 ? (
              <View style={[styles.figures, styles.inset]} accessibilityLabel={t('Records')}>
                {best.map(record => (
                  <View key={record.kind} style={styles.figure}>
                    <AppText variant="meta">{t(RECORD_NAMES[record.kind])}</AppText>
                    <AppText variant="title" style={styles.tabular}>
                      {recordWords(record, settings.unit)}
                    </AppText>
                  </View>
                ))}
              </View>
            ) : null}
            <Organic outline="panel" style={styles.panel}>
              {kinds.length > 1 ? <Segmented<SeriesKind> label={t('What the chart shows')} value={kind} options={kinds.map(each => ({ value: each, label: t(SERIES_NAMES[each]) }))} onChange={setKind} /> : <AppText variant="bodyStrong">{t(SERIES_NAMES[kind])}</AppText>}
              {shown.length > 0 ? <LineChart points={shown} format={format} label={t(SERIES_NAMES[kind])} now={now} /> : <AppText variant="meta" style={styles.none}>{t('Nothing in this span.')}</AppText>}
              <Segmented<ChartSpan> label={t('Over')} value={span} options={CHART_SPANS.map(each => ({ value: each, label: t(CHART_SPAN_NAMES[each]) }))} onChange={setSpan} />
            </Organic>
            <View style={styles.group}>
              <AppText variant="section" style={styles.head}>
                {t('Sessions')}
              </AppText>
              {done.map(session => {
                const sets = session.exercises.filter(entry => entry.exercise === id).flatMap(entry => entry.sets.filter(set => set.done));
                return (
                  <ListRow
                    key={session.id}
                    title={`${formatDay(session.startedAt, now)} · ${sessionLook(session, byId).title}`}
                    supporting={sets.map(set => setWords(set, exercise.track, settings.unit)).join(', ')}
                    onPress={() => navigation.navigate('Session', { id: session.id })}
                  />
                );
              })}
            </View>
          </>
        )}
        <View style={styles.group}>
          <AppText variant="section" style={styles.head}>
            {t('Settings [exercise]')}
          </AppText>
          <View style={styles.inset}>
            <TextField label={t('Machine setting')} value={setting} onChangeText={setSetting} onBlur={() => setting !== exercise.setting && keepOnExercise(id, { setting: setting.trim() })} placeholder={t('Seat 4, back 2')} maxLength={120} />
          </View>
          <ListRow icon="timer" title={t('Rest between sets')} supporting={exercise.rest === null ? t(DEFAULT_REST) : formatClockTime(exercise.rest)} onPress={() => setRests(true)} />
          <ListRow icon="eyeOff" title={t('Hide from the list of exercises')} trailing={<Switch value={exercise.hidden} onValueChange={hidden => keepOnExercise(id, { hidden })} accessibilityLabel={t('Hide from the list of exercises')} />} onPress={() => keepOnExercise(id, { hidden: !exercise.hidden })} />
        </View>
      </EdgeScrollView>
      <Sheet visible={rests} onDismiss={() => setRests(false)} title={t('Rest between sets')}>
        <View style={styles.sheetRows}>
          {[null, ...REST_CHOICES].map(seconds => (
            <ListRow
              key={String(seconds)}
              title={seconds === null ? t(DEFAULT_REST) : formatClockTime(seconds)}
              accessibilityRole="radio"
              accessibilityState={{ checked: exercise.rest === seconds }}
              trailing={exercise.rest === seconds ? <Icon name="check" size={20} color={theme.color.ink} /> : undefined}
              onPress={() => {
                keepOnExercise(id, { rest: seconds });
                setRests(false);
              }}
            />
          ))}
        </View>
      </Sheet>
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    content: { paddingBottom: 48, gap: 16 },
    inset: { marginHorizontal: 24 },
    tabular: { fontVariant: ['tabular-nums'] },
    figures: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 28, rowGap: 12 },
    figure: { gap: 2 },
    panel: { marginHorizontal: 12, padding: 16, gap: 12, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.hairline },
    none: { textAlign: 'center', paddingVertical: 32 },
    group: { paddingHorizontal: 12, gap: 4 },
    head: { marginHorizontal: 12, marginTop: 8, marginBottom: 4 },
    sheetRows: { paddingHorizontal: 6, paddingBottom: 16 },
  });
}
