/**
 * « Récurrentes »: every task that comes back, whatever its list (the laundry, the groceries, the
 * bins), each with its rhythm, when it was last done, and for those counted after the last time a
 * calm gauge of how due it is; its box ticked for today, its sun putting it in today's plan or out. Ticked, it stays
 * here and waits for the next time. One of a list someone shares to view is read: neither ticked nor planned.
 */
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { todayOf } from '@unlease/tasks/services/days';
import { routines } from '@unlease/tasks/services/lists';
import { doneOn, dueness } from '@unlease/tasks/services/repeat';
import { routineFacts } from '@unlease/tasks/services/words';
import { dayOf, planTask, toggleDone, unplanTask } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { useViewedLists } from '@app/viewing';
import { useMinute } from '@shared/app/hooks/useMinute';
import { AppText, Checkbox, Icon, IconButton, EdgeScrollView, EmptyState, FAB_CLEARANCE, FabMenu, Ground, Tappable, TopBar } from '@shared/ui/components';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import { SHAPES } from '@unlease/design/shapes';

import { Gauge } from '../features/Gauge';
import { showUndo } from '../features/TaskRow';
import type { ScreenProps } from '../navigation/types';

export function RoutinesScreen({ navigation }: ScreenProps<'Routines'>) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const now = useMinute();
  const today = todayOf(now);
  const tasks = useLibraryStore(s => s.tasks);
  const viewed = useViewedLists();
  const all = useMemo(() => routines(Object.values(tasks)).sort((a, b) => (dueness(b, today) ?? -1) - (dueness(a, today) ?? -1)), [tasks, today]);
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('Recurring')} onBack={() => navigation.goBack()} />
      <EdgeScrollView contentContainerStyle={[styles.content, { paddingBottom: FAB_CLEARANCE + 24 }]}>
        {all.length === 0 ? (
          <EmptyState scene="tasks" title={t('Nothing comes back yet')} text={t('Give a task a rhythm in its form: ticked, it stays.')} />
        ) : (
          all.map(task => {
            const done = doneOn(task, today, dayOf);
            const due = dueness(task, today);
            const inDay = task.planned === today;
            const viewing = viewed.has(task.listId);
            return (
              <Tappable key={task.id} style={styles.row} onPress={() => navigation.navigate('Task', { id: task.id })} accessibilityRole="button">
                <Checkbox
                  checked={done}
                  disabled={viewing}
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
                  <View style={styles.meta}>
                    <Icon name="refresh" size={14} color={theme.color.inkMuted} />
                    <AppText variant="meta" color={theme.color.inkMuted} numberOfLines={1} style={styles.shrink}>
                      {routineFacts(task, today, now).join(' · ')}
                    </AppText>
                  </View>
                  {due !== null ? <Gauge value={due} width={96} /> : null}
                </View>
                {viewing ? null : (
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
                )}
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
    meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    shrink: { flexShrink: 1 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 64, paddingHorizontal: 4, paddingVertical: 8, ...corners(SHAPES.tab) },
  });
