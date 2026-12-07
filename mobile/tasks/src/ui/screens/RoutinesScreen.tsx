/**
 * « Récurrentes »: every task that comes back, whatever its list (the laundry, the groceries, the
 * bins), each with its rhythm, when it was last done, and for those counted after the last time a
 * calm gauge of how due it is; its box ticked for today, its sun putting it in today's plan or out. Ticked, it stays
 * here and waits for the next time.
 */
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { todayOf } from '@unlease/tasks/services/days';
import { listTitle, routines } from '@unlease/tasks/services/lists';
import { doneOn, dueness, lastDoneWords, nextAfter, repeatWords } from '@unlease/tasks/services/repeat';
import { dayOf, planTask, toggleDone, unplanTask } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { useMinute } from '@shared/app/hooks/useMinute';
import { AppText, Checkbox, IconButton, EdgeScrollView, EmptyState, FAB_CLEARANCE, FabMenu, Ground, Tappable, TopBar } from '@shared/ui/components';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import { SHAPES } from '@unlease/design/shapes';

import { Gauge } from '../features/Gauge';
import { showUndo } from '../features/TaskRow';
import { dayName } from '../features/words';
import type { ScreenProps } from '../navigation/types';

export function RoutinesScreen({ navigation }: ScreenProps<'Routines'>) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const now = useMinute();
  const today = todayOf(now);
  const tasks = useLibraryStore(s => s.tasks);
  const lists = useLibraryStore(s => s.lists);
  const all = useMemo(() => routines(Object.values(tasks)).sort((a, b) => (dueness(b, today) ?? -1) - (dueness(a, today) ?? -1)), [tasks, today]);
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('Recurring')} onBack={() => navigation.goBack()} />
      <EdgeScrollView contentContainerStyle={[styles.content, { paddingBottom: FAB_CLEARANCE + 24 }]}>
        {all.length === 0 ? (
          <EmptyState scene="tasks" title={t('Nothing comes back yet')} text={t('A task that comes back, like the laundry or the groceries, stays when ticked and waits for the next time. Give a task a rhythm in its form.')} />
        ) : (
          all.map(task => {
            const done = doneOn(task, today, dayOf);
            const due = dueness(task, today);
            const nextDay = task.repeat?.mode === 'after' ? nextAfter(task, today) : task.due;
            const list = lists[task.listId];
            const inDay = task.planned === today;
            return (
              <Tappable key={task.id} style={styles.row} onPress={() => navigation.navigate('Task', { id: task.id })} accessibilityRole="button">
                <Checkbox
                  checked={done}
                  onToggle={() => {
                    const undo = toggleDone(task.id);
                    if (!done) showUndo(t('Done for today'), undo);
                  }}
                  label={done ? t('Mark as not done: {task}', { task: task.title }) : t('Mark as done: {task}', { task: task.title })}
                  recede
                />
                <View style={styles.grow}>
                  <AppText variant="body" color={done ? theme.color.inkMuted : theme.color.ink} numberOfLines={2}>
                    {task.title || t('Untitled task')}
                  </AppText>
                  <AppText variant="meta" color={theme.color.inkMuted} numberOfLines={2}>
                    {[repeatWords(task.repeat!), lastDoneWords(task, today), nextDay && !done && task.repeat?.mode !== 'free' ? t('next {day}', { day: dayName(nextDay, now).toLowerCase() }) : null, list ? listTitle(list) : null].filter(Boolean).join(' · ')}
                  </AppText>
                  {due !== null ? <Gauge value={due} width={96} /> : null}
                </View>
                <IconButton
                  icon="sun"
                  label={inDay ? t('Take it out of my day') : t('Add to my day')}
                  solid={inDay}
                  color={inDay ? theme.color.ink : theme.color.inkMuted}
                  onPress={() => {
                    if (inDay) unplanTask(task.id);
                    else showUndo(t('Added to your day'), planTask(task.id, today));
                  }}
                />
              </Tappable>
            );
          })
        )}
      </EdgeScrollView>
      <FabMenu actions={[{ icon: 'plus', label: t('New task'), onPress: () => navigation.navigate('Task') }]} />
    </View>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    content: { paddingHorizontal: 6, paddingTop: 4, gap: 2 },
    grow: { flex: 1, minWidth: 0, gap: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 64, paddingHorizontal: 4, paddingVertical: 8, ...corners(SHAPES.tab) },
  });
