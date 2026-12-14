/**
 * « Planifier ma journée », full screen (the home's invitation, the morning's notification, the
 * launcher's shortcut): a field adding a task just for today, how many the day holds and whether that
 * is a full day (never a limit), then what the package offers (`suggestions`): what was left over
 * from before, the tasks that come back and are due again (with their gauge), the starred ones, those
 * whose day is near, then every list's. Each row goes in and out of today at a tap; what is in wears
 * the leaf's tick. « C’est parti » closes. The tasks of a list someone shares to view are not offered:
 * what their day holds is their owner's to plan.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t, tx } from '@unlease/core/i18n';
import { plural } from '@unlease/core/services/format';
import { foldText } from '@unlease/core/services/search';
import { readQuickTask } from '@unlease/tasks/services/quickAdd';
import { DEFAULT_LIST_ID, TASK_LIMITS, type Task } from '@unlease/tasks/models/task';
import { todayOf } from '@unlease/tasks/services/days';
import { listTitle } from '@unlease/tasks/services/lists';
import { suggestions, type SuggestionGroup } from '@unlease/tasks/services/plan';
import { doneOn, lastDoneWords, repeatWords } from '@unlease/tasks/services/repeat';
import { todayView } from '@unlease/tasks/services/today';
import { dueChip } from '@unlease/tasks/services/words';
import { dayOf, planTask, quickAdd, unplanTask } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { useViewedLists } from '@app/viewing';
import { AppText, Button, CheckMark, EdgeScrollView, FormFoot, Ground, NewItemField, Tappable, TopBar } from '@shared/ui/components';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import { SHAPES } from '@unlease/design/shapes';

import { Gauge } from '../features/Gauge';
import { ReadLine } from '../features/ReadLine';
import type { ScreenProps } from '../navigation/types';

const GROUP_NAMES: Readonly<Record<SuggestionGroup, string>> = {
  leftover: tx('Left from before'),
  routine: tx('Due again'),
  starred: tx('Starred'),
  soon: tx('Coming up [tasks]'),
  list: tx('In your lists'),
};
const GROUPS: readonly SuggestionGroup[] = ['leftover', 'routine', 'starred', 'soon', 'list'];

function PickRow({ task, chosen, line, dueness, onToggle }: { task: Task; chosen: boolean; line: string; dueness: number | null; onToggle: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const title = task.title || t('Untitled task');
  return (
    <Tappable style={[styles.pick, chosen ? styles.pickOn : null]} onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked: chosen }} accessibilityLabel={[title, line].filter(Boolean).join(', ')}>
      <CheckMark checked={chosen} />
      <View style={styles.grow}>
        <AppText variant="body" numberOfLines={2}>
          {title}
        </AppText>
        {line ? (
          <AppText variant="meta" color={theme.color.inkMuted} numberOfLines={1}>
            {line}
          </AppText>
        ) : null}
      </View>
      {dueness !== null ? <Gauge value={dueness} width={40} /> : null}
    </Tappable>
  );
}

export function PlanScreen({ navigation }: ScreenProps<'Plan'>) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tasks = useLibraryStore(s => s.tasks);
  const lists = useLibraryStore(s => s.lists);
  const days = useLibraryStore(s => s.days);
  const settings = useLibraryStore(s => s.settings);
  const now = Date.now();
  const today = todayOf(now);
  const all = useMemo(() => Object.values(tasks), [tasks]);
  const view = useMemo(() => todayView(all, Object.values(days), settings, today, dayOf), [all, days, settings, today]);
  // What was offered when the screen opened stays offered: a row picked does not jump away.
  const viewed = useViewedLists();
  const [offered] = useState(() => suggestions(all, today, new Set([...view.open, ...view.done].map(row => row.task.id))).filter(entry => !viewed.has(entry.task.listId)));
  const [typed, setTyped] = useState('');
  const listName = (task: Task): string => listTitle(lists[task.listId] ?? { id: task.listId, title: '' });
  const lineOf = (task: Task, group: SuggestionGroup): string => {
    const parts: string[] = [];
    const chip = dueChip(task, today, now);
    if (group === 'leftover' && task.planned) parts.push(t('Planned {day}', { day: dueChip({ due: task.planned, time: null }, today, now)?.text ?? task.planned }));
    else if (chip) parts.push(chip.text);
    if (task.repeat) parts.push(group === 'routine' ? lastDoneWords(task, today) : repeatWords(task.repeat));
    if (group !== 'leftover' && task.listId !== DEFAULT_LIST_ID) parts.push(listName(task));
    return parts.slice(0, 2).join(' · ');
  };
  // What is typed finds a task among the offers; « Ajouter » makes it a new task for today.
  const terms = foldText(readQuickTask(typed, now).title).split(/\s+/).filter(Boolean);
  const matches = (task: Task): boolean => terms.every(term => foldText(task.title).includes(term));
  const chosen = (task: Task): boolean => tasks[task.id]?.planned === today;
  const toggle = (task: Task): void => {
    if (chosen(task)) unplanTask(task.id);
    else planTask(task.id, today);
  };
  const add = (): void => {
    if (quickAdd(typed, DEFAULT_LIST_ID, true)) setTyped('');
  };
  const added = all.filter(task => task.planned === today && task.parentId === null && task.deletedAt === null && task.trashedAt === null && !task.done && !viewed.has(task.listId) && !offered.some(entry => entry.task.id === task.id));
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('Plan my day')} onBack={() => navigation.goBack()} closes />
      <EdgeScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AppText variant="meta" color={theme.color.inkMuted} style={styles.count} accessibilityLiveRegion="polite">
          {view.total === 0 ? t('Nothing planned yet') : view.full ? `${t('{tasks} today', { tasks: plural(view.total, 'task') })} · ${t('A full day')}` : t('{tasks} today', { tasks: plural(view.total, 'task') })}
        </AppText>
        <NewItemField value={typed} onChangeText={setTyped} onSubmit={add} placeholder={t('Find a task, or add one for today')} accessibilityLabel={t('Find a task, or add one for today')} submitLabel={t('Add')} maxLength={TASK_LIMITS.title} keepKeyboard />
        <ReadLine typed={typed} />
        {added.map(task => (
          <PickRow key={task.id} task={task} chosen line={t('Added for today')} dueness={null} onToggle={() => toggle(task)} />
        ))}
        {GROUPS.map(group => {
          const rows = offered.filter(entry => entry.group === group && matches(entry.task));
          if (rows.length === 0) return null;
          return (
            <View key={group} style={styles.group}>
              <AppText variant="section" style={styles.groupTitle} accessibilityRole="header">
                {t(GROUP_NAMES[group])}
              </AppText>
              {rows.map(entry => (
                <PickRow key={entry.task.id} task={entry.task} chosen={chosen(entry.task) || doneOn(entry.task, today, dayOf)} line={lineOf(entry.task, group)} dueness={entry.dueness} onToggle={() => toggle(entry.task)} />
              ))}
            </View>
          );
        })}
        {offered.length === 0 ? (
          <AppText variant="body" color={theme.color.inkMuted} style={styles.count}>
            {t('Your lists are empty: write today’s tasks above.')}
          </AppText>
        ) : null}
      </EdgeScrollView>
      <FormFoot screen>
        <Button icon="go" label={t('Let’s go')} onPress={() => navigation.goBack()} />
      </FormFoot>
    </View>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    content: { paddingHorizontal: 6, paddingTop: 4, paddingBottom: 32, gap: 4 },
    grow: { flex: 1, minWidth: 0 },
    count: { marginHorizontal: 22, marginBottom: 8 },
    group: { marginTop: 12, gap: 2 },
    groupTitle: { marginHorizontal: 22, marginBottom: 4 },
    pick: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8, ...corners(SHAPES.tab) },
    pickOn: { backgroundColor: theme.color.actionContainer },
  });
