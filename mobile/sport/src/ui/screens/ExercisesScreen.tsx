/**
 * The exercises on the phone (the web's twin): a search over names, machines and muscles in both
 * languages; those done lately first, with when and what last time; then the whole catalogue by
 * muscle, one's own beside it. A row opens the exercise's progress.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { formatRelative } from '@unlease/core/services/format';
import type { Exercise } from '@unlease/sport/models/exercise';
import { byMuscle, equipmentName, recentExercises, searchExercises } from '@unlease/sport/services/exercises';
import { lastPerformance } from '@unlease/sport/services/previous';
import { setWords } from '@unlease/sport/services/words';
import { useBook, useLibraryStore } from '@app/store/libraryStore';
import { useMinute } from '@shared/app/hooks/useMinute';
import { AppText, EdgeScrollView, EmptyLine, Ground, ListRow, TextField, TopBar } from '@shared/ui/components';
import { useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import type { ScreenProps } from '../navigation/types';

export function ExercisesScreen({ navigation }: ScreenProps<'Exercises'>) {
  const styles = useThemedStyles(makeStyles);
  const now = useMinute();
  const [query, setQuery] = useState('');
  const sessions = useLibraryStore(s => s.sessions);
  const unit = useLibraryStore(s => s.settings.unit);
  const book = useBook();
  const all = useMemo(() => Object.values(sessions), [sessions]);
  const found = useMemo(() => searchExercises(book, query), [book, query]);
  const recent = useMemo(() => (query.trim() ? [] : recentExercises(book, all, 12)), [book, all, query]);
  const groups = useMemo(() => byMuscle(found), [found]);
  const lastOf = (exercise: Exercise): string | undefined => {
    const last = lastPerformance(all, exercise.id);
    const set = last?.sets.find(each => each.kind !== 'warmup') ?? last?.sets[0];
    return last && set ? `${formatRelative(last.at, now)} · ${setWords(set, exercise.track, unit)}` : undefined;
  };
  const open = (id: string): void => navigation.navigate('Exercise', { id });
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('Exercises')} onBack={() => navigation.goBack()} />
      <View style={styles.search}>
        <TextField value={query} onChangeText={setQuery} placeholder={t('Search an exercise or a machine')} accessibilityLabel={t('Search an exercise or a machine')} returnKeyType="search" />
      </View>
      <EdgeScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {recent.length > 0 ? (
          <View style={styles.group}>
            <AppText variant="section" style={styles.head}>
              {t('Done lately')}
            </AppText>
            {recent.map(exercise => (
              <ListRow key={`r${exercise.id}`} title={exercise.name} supporting={lastOf(exercise)} onPress={() => open(exercise.id)} />
            ))}
          </View>
        ) : null}
        {groups.map(group => (
          <View key={group.muscle} style={styles.group}>
            <AppText variant="section" style={styles.head}>
              {group.name}
            </AppText>
            {group.exercises.map(exercise => (
              <ListRow key={exercise.id} title={exercise.name} supporting={equipmentName(exercise) ?? undefined} onPress={() => open(exercise.id)} />
            ))}
          </View>
        ))}
        {groups.length === 0 ? <EmptyLine text={t('No exercise by that name.')} glyph="search" replayKey={query} /> : null}
      </EdgeScrollView>
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    search: { paddingHorizontal: 16, paddingBottom: 8 },
    content: { paddingBottom: 48, gap: 12 },
    group: { paddingHorizontal: 12, gap: 2 },
    head: { marginHorizontal: 12, marginTop: 8, marginBottom: 4 },
  });
}
