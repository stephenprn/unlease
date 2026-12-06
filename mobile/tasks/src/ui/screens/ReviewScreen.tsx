/**
 * « Faire le point », full screen (the evening's notification, the home, « Décider » on what was left
 * over): how the day went (« 4 faites sur 6 »), then each task still open with one choice of where it
 * goes: the next day (« Demain », or « Aujourd’hui » for a day gone by), another day, back to its
 * list, or let go; ticked if it was done after all. Making a specific plan for what is unfinished is
 * what lets it go out of mind, so every choice names a place. A word on the day, if one comes.
 * « Clore la journée » writes it all down at once; a task left without a choice stays left over.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { DAY_LIMITS, taskDayId } from '@unlease/tasks/models/day';
import type { Day, Task } from '@unlease/tasks/models/task';
import { addDays, todayOf } from '@unlease/tasks/services/days';
import { listTitle } from '@unlease/tasks/services/lists';
import { inDay } from '@unlease/tasks/services/plan';
import { doneOn } from '@unlease/tasks/services/repeat';
import type { ReviewChoice } from '@unlease/tasks/services/review';
import { dayProgress } from '@unlease/tasks/services/words';
import { dayOf, reviewDay } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { showSnack } from '@shared/app/store/uiStore';
import { AppText, Button, Checkbox, EdgeScrollView, FormFoot, Ground, Organic, Tappable, TextField, TopBar } from '@shared/ui/components';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import { SHAPES } from '@unlease/design/shapes';

import { DaySheet } from '../features/DaySheet';
import { dayName } from '../features/words';
import type { ScreenProps } from '../navigation/types';

type Choice = 'next' | 'day' | 'list' | 'dropped' | 'done';

function ChoiceChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Tappable style={[styles.choice, on ? styles.choiceOn : null]} onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }}>
      <AppText variant={on ? 'labelStrong' : 'label'} color={on ? theme.color.onActionContainer : theme.color.ink}>
        {label}
      </AppText>
    </Tappable>
  );
}

export function ReviewScreen({ navigation, route }: ScreenProps<'Review'>) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tasks = useLibraryStore(s => s.tasks);
  const lists = useLibraryStore(s => s.lists);
  const kept = useLibraryStore(s => s.days);
  const now = Date.now();
  const today = todayOf(now);
  const day: Day = route.params?.day && route.params.day <= today ? route.params.day : today;
  const past = day < today;
  const next = past ? today : addDays(today, 1);
  const all = useMemo(() => Object.values(tasks), [tasks]);
  // The day's tasks: those in it (today), or those still planned for it (a day gone by).
  const [shown] = useState<Task[]>(() => all.filter(task => (past ? task.planned === day && task.parentId === null && task.deletedAt === null && task.trashedAt === null && !task.done : inDay(task, day, doneOn(task, day, dayOf)))));
  const open = shown.filter(task => !doneOn(task, day, dayOf) && !(task.done && !task.repeat));
  const doneCount = shown.length - open.length;
  const [choices, setChoices] = useState<Record<string, { kind: Choice; to?: Day }>>({});
  const [note, setNote] = useState(() => kept[taskDayId(day)]?.note ?? '');
  const [picking, setPicking] = useState<string | null>(null);
  /** A choice pressed again is taken back: the task stays left over. */
  const choose = (id: string, kind: Choice, to?: Day): void =>
    setChoices(current => {
      const updated = { ...current };
      if (current[id]?.kind === kind && kind !== 'day') delete updated[id];
      else updated[id] = { kind, to };
      return updated;
    });
  const everyNext = (): void => setChoices(Object.fromEntries(open.map(task => [task.id, { kind: 'next' as Choice }])));

  const close = (): void => {
    const decided: ReviewChoice[] = [];
    for (const task of open) {
      const choice = choices[task.id];
      if (!choice) continue;
      if (choice.kind === 'next') decided.push({ task: task.id, kind: 'moved', to: next });
      else if (choice.kind === 'day' && choice.to) decided.push({ task: task.id, kind: 'moved', to: choice.to });
      else if (choice.kind === 'list') decided.push({ task: task.id, kind: 'list' });
      else if (choice.kind === 'dropped') decided.push({ task: task.id, kind: 'dropped' });
      else if (choice.kind === 'done') decided.push({ task: task.id, kind: 'done' });
    }
    reviewDay(day, decided, { close: true, note: note.trim() ? note : undefined });
    navigation.goBack();
    showSnack(past ? t('Decided') : t('Day closed. See you tomorrow.'), undefined, { tone: 'success' });
  };

  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={past ? t('Left from {day}', { day: dayName(day, now) }) : t('Look back on the day')} onBack={() => navigation.goBack()} closes />
      <EdgeScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.head}>
          <AppText variant="display" accessibilityRole="header">
            {shown.length > 0 ? dayProgress(doneCount, shown.length) : t('Nothing was planned')}
          </AppText>
          <AppText variant="body" color={theme.color.inkMuted}>
            {open.length === 0 ? t('Nothing left to decide. Well done.') : t('Where does each of the others go? Unchosen, they wait for tomorrow’s plan.')}
          </AppText>
        </View>
        {open.length > 1 ? <Button kind="tonal" icon="arrowRight" label={past ? t('All to today') : t('All to tomorrow')} onPress={everyNext} style={styles.all} /> : null}
        {open.map(task => {
          const choice = choices[task.id]?.kind;
          const list = lists[task.listId];
          return (
            <Organic key={task.id} outline="card" style={styles.card}>
              <View style={styles.cardHead}>
                <Checkbox checked={choice === 'done'} onToggle={() => choose(task.id, 'done')} label={t('Done after all: {task}', { task: task.title })} recede />
                <View style={styles.grow}>
                  <AppText variant="bodyStrong" numberOfLines={3}>
                    {task.title || t('Untitled task')}
                  </AppText>
                  {list ? (
                    <AppText variant="meta" color={theme.color.inkMuted}>
                      {listTitle(list)}
                    </AppText>
                  ) : null}
                </View>
              </View>
              <View style={styles.choices} accessibilityRole="radiogroup">
                <ChoiceChip label={past ? t('Today') : t('Tomorrow')} on={choice === 'next'} onPress={() => choose(task.id, 'next')} />
                <ChoiceChip label={choice === 'day' && choices[task.id]?.to ? dayName(choices[task.id]!.to!, now) : t('Another day')} on={choice === 'day'} onPress={() => setPicking(task.id)} />
                <ChoiceChip label={t('Back to its list')} on={choice === 'list'} onPress={() => choose(task.id, 'list')} />
                <ChoiceChip label={t('Let go')} on={choice === 'dropped'} onPress={() => choose(task.id, 'dropped')} />
              </View>
            </Organic>
          );
        })}
        <TextField label={t('A word on the day')} optional multiline value={note} onChangeText={setNote} maxLength={DAY_LIMITS.note} help={t('Kept in the history with the day.')} />
      </EdgeScrollView>
      <FormFoot screen>
        <Button kind="text" label={t('Later')} onPress={() => navigation.goBack()} />
        <Button icon="moon" label={past ? t('Decide') : t('Close the day')} onPress={close} />
      </FormFoot>
      <DaySheet
        visible={picking !== null}
        title={t('Another day')}
        from={addDays(next, 1)}
        onDismiss={() => setPicking(null)}
        onPick={to => {
          if (picking) choose(picking, 'day', to);
          setPicking(null);
        }}
      />
    </View>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    content: { padding: 12, paddingBottom: 32, gap: 12 },
    grow: { flex: 1, minWidth: 0 },
    head: { paddingHorizontal: 12, paddingTop: 8, gap: 6 },
    all: { marginLeft: 8 },
    card: { padding: 12, gap: 10, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.hairline, boxShadow: theme.lift.card },
    cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
    choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginLeft: 4 },
    choice: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderWidth: 1, borderColor: theme.color.hairline, backgroundColor: theme.color.paper, ...corners(SHAPES.chip) },
    choiceOn: { backgroundColor: theme.color.actionContainer, borderColor: 'transparent' },
  });
