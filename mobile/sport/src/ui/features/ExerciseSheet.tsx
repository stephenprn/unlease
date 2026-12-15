/**
 * Picking an exercise on the phone (the web's `ExercisePicker`): a sheet with a search that reads
 * French and English names, machines and muscles; before anything is typed, the exercises done lately,
 * then every one by muscle, each row pressed whole. At its foot, « Créer un exercice »: a name, a
 * muscle, how it is counted.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t, tx } from '@unlease/core/i18n';
import { SHAPES } from '@unlease/design/shapes';
import { MUSCLE_NAMES, MUSCLES, TRACKS, type Muscle, type Track } from '@unlease/sport/data/catalogue';
import { byMuscle, equipmentName, recentExercises, searchExercises } from '@unlease/sport/services/exercises';
import { createExercise } from '@app/store/actions';
import { useBook, useLibraryStore } from '@app/store/libraryStore';
import { AppText, Button, EmptyLine, Icon, ListRow, Sheet, SheetScroll, Tappable, TextField } from '@shared/ui/components';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

export const TRACK_NAMES: Readonly<Record<Track, string>> = {
  weight: tx('Weight and reps'),
  reps: tx('Reps, bodyweight'),
  assisted: tx('Reps, assisted'),
  time: tx('Time held'),
  cardio: tx('Time and distance'),
};

function Choice<T extends string>({ values, value, names, onChange }: { values: readonly T[]; value: T; names: (value: T) => string; onChange: (value: T) => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.choices} accessibilityRole="radiogroup">
      {values.map(each => {
        const on = each === value;
        return (
          <Tappable key={each} onPress={() => onChange(each)} style={[styles.choice, on ? styles.choiceOn : null]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
            <AppText variant={on ? 'labelStrong' : 'label'} color={on ? theme.color.onActionContainer : theme.color.ink}>
              {names(each)}
            </AppText>
          </Tappable>
        );
      })}
    </View>
  );
}

function NewExercise({ initial, onMade, onCancel }: { initial: string; onMade: (id: string) => void; onCancel: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const [name, setName] = useState(initial);
  const [muscle, setMuscle] = useState<Muscle>('full');
  const [track, setTrack] = useState<Track>('weight');
  const [error, setError] = useState<string | null>(null);
  return (
    <View style={styles.form}>
      <TextField label={t('Name')} value={name} onChangeText={setName} error={error} autoFocus maxLength={80} />
      <AppText variant="metaStrong">{t('Muscle group')}</AppText>
      <Choice values={MUSCLES} value={muscle} names={each => t(MUSCLE_NAMES[each])} onChange={setMuscle} />
      <AppText variant="metaStrong">{t('Counted as')}</AppText>
      <Choice values={TRACKS} value={track} names={each => t(TRACK_NAMES[each])} onChange={setTrack} />
      <View style={styles.formActions}>
        <Button kind="text" label={t('Cancel')} onPress={onCancel} />
        <Button
          label={t('Create')}
          onPress={() => {
            if (!name.trim()) {
              setError(t('Give it a name.'));
              return;
            }
            onMade(createExercise({ name, muscle, equipment: null, track }));
          }}
        />
      </View>
    </View>
  );
}

export function ExerciseSheet({ visible, onDismiss, onPick, title }: { visible: boolean; onDismiss: () => void; onPick: (id: string) => void; title?: string }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [query, setQuery] = useState('');
  const [making, setMaking] = useState(false);
  const book = useBook();
  const sessions = useLibraryStore(s => s.sessions);
  const found = useMemo(() => searchExercises(book, query), [book, query]);
  const recent = useMemo(() => (query.trim() ? [] : recentExercises(book, Object.values(sessions))), [book, query, sessions]);
  const groups = useMemo(() => byMuscle(found), [found]);
  const pick = (id: string): void => {
    setQuery('');
    setMaking(false);
    onPick(id);
  };
  return (
    <Sheet visible={visible} onDismiss={onDismiss} title={title ?? t('Add an exercise')} tall keepsKeyboard>
      {() => (
        <View style={styles.sheet}>
          <View style={styles.search}>
            <TextField value={query} onChangeText={setQuery} placeholder={t('Search an exercise or a machine')} accessibilityLabel={t('Search an exercise or a machine')} returnKeyType="search" />
          </View>
          {making ? (
            <NewExercise initial={query} onMade={pick} onCancel={() => setMaking(false)} />
          ) : (
            <SheetScroll keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
              {recent.length > 0 ? (
                <>
                  <AppText variant="section" style={styles.head}>
                    {t('Lately')}
                  </AppText>
                  {recent.map(exercise => (
                    <ListRow key={`r${exercise.id}`} title={exercise.name} supporting={equipmentName(exercise) ?? undefined} onPress={() => pick(exercise.id)} />
                  ))}
                </>
              ) : null}
              {groups.map(group => (
                <View key={group.muscle}>
                  <AppText variant="section" style={styles.head}>
                    {group.name}
                  </AppText>
                  {group.exercises.map(exercise => (
                    <ListRow key={exercise.id} title={exercise.name} supporting={equipmentName(exercise) ?? undefined} onPress={() => pick(exercise.id)} />
                  ))}
                </View>
              ))}
              {groups.length === 0 ? <EmptyLine text={t('No exercise by that name.')} glyph="search" replayKey={query} /> : null}
              <Tappable onPress={() => setMaking(true)} style={styles.create} accessibilityRole="button">
                <Icon name="plus" size={22} color={theme.color.link} />
                <AppText variant="body" color={theme.color.link}>
                  {query.trim() ? t('Create “{name}”', { name: query.trim() }) : t('Create an exercise')}
                </AppText>
              </Tappable>
            </SheetScroll>
          )}
        </View>
      )}
    </Sheet>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    // As tall as what it holds, up to the sheet's own height: `flex: 1` in a panel with no height of its own folds to nothing.
    sheet: { flexShrink: 1 },
    search: { paddingHorizontal: 16, paddingBottom: 8 },
    list: { paddingHorizontal: 6, paddingBottom: 24 },
    // On the column of the rows' glyphs (the list's 6 and a row's 10).
    head: { marginHorizontal: 10, marginTop: 16, marginBottom: 4 },
    create: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 10, marginTop: 8, ...corners(SHAPES.tab) },
    form: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
    formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
    choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    choice: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1, borderColor: theme.color.hairline, backgroundColor: theme.color.paper, ...corners(SHAPES.chip) },
    choiceOn: { backgroundColor: theme.color.actionContainer, borderColor: 'transparent' },
  });
}
