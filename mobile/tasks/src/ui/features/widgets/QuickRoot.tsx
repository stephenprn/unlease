/**
 * The quick window over the home screen (android/.../widget/QuickActivity): one sheet, then the home
 * screen again. A widget's « + » adds tasks one after another (to the day, a list, or « Suivies »:
 * starred), a day and a time read at the end of what is typed; a list widget's head (or its placing)
 * picks the list it shows. The window is its own scrim.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { DEFAULT_LIST_ID, TASK_LIMITS } from '@unlease/tasks/models/task';
import { listsInOrder, listTitle, openCount } from '@unlease/tasks/services/lists';
import { readQuickTask } from '@unlease/tasks/services/quickAdd';
import { addTask, dayOf } from '@app/store/actions';
import { useViewedLists } from '@app/viewing';
import { useLibraryStore } from '@app/store/libraryStore';
import { leaveQuick, pointWidget } from '@app/widgets';
import { STARRED_TARGET } from '@app/widgetPayloads';
import { useAppLifecycle } from '@shared/app/hooks/useAppLifecycle';
import { showSnack } from '@shared/app/store/uiStore';
import { duration } from '@shared/ui/theme/motion';
import { useTheme } from '@shared/ui/theme/ThemeProvider';
import { ReadLine } from '../ReadLine';
import { AppText, Icon, ListRow, NewItemField, Sheet, SheetScrim, SheetScroll, Snackbar } from '@shared/ui/components';

export interface QuickLaunch {
  readonly mode: 'add' | 'list';
  readonly widgetId: number;
  /** Where « + » adds (`today`, a list's id, `starred`), or the list a list widget shows now. */
  readonly target: string;
  /** The widget is being placed: leaving without a choice cancels it. */
  readonly configuring: boolean;
}

/** A sheet's own exit, then the window. */
const EXIT_MS = duration.exit + 40;

export function QuickRoot({ launch }: { launch: QuickLaunch }) {
  return (
    <SheetScrim.Provider value={false}>
      <View style={styles.root}>
        {launch.mode === 'add' ? <QuickAdd target={launch.target} /> : <QuickPicker launch={launch} />}
        <Snackbar />
      </View>
    </SheetScrim.Provider>
  );
}

function QuickAdd({ target }: { target: string }) {
  // The window syncs while it is up, and what was added goes out as it closes.
  useAppLifecycle();
  const theme = useTheme();
  const lists = useLibraryStore(s => s.lists);
  const [open, setOpen] = useState(true);
  const [typed, setTyped] = useState('');
  const [added, setAdded] = useState(0);
  // A widget showing a list someone shares to view adds nothing to it: the task goes to this person's own list, and the sheet says so.
  const viewed = useViewedLists();
  const listId = target && target !== 'today' && target !== STARRED_TARGET && lists[target] && !viewed.has(target) ? target : DEFAULT_LIST_ID;
  const where = target === 'today' ? t('My day') : target === STARRED_TARGET ? t('Starred') : listTitle(lists[listId] ?? { id: listId, title: '' });
  const dismiss = useCallback(() => {
    setOpen(false);
    setTimeout(() => leaveQuick(false), EXIT_MS);
  }, []);
  const add = (): void => {
    const now = Date.now();
    const read = readQuickTask(typed, now);
    if (!read.title) return;
    addTask({ title: read.title, listId, due: read.due, time: read.time, repeat: read.repeat, starred: read.starred || target === STARRED_TARGET, planned: target === 'today' ? dayOf(now) : null }, now);
    setTyped('');
    setAdded(count => count + 1);
    showSnack(t('Task added to {list}', { list: where }), undefined, { tone: 'success' });
  };
  return (
    <Sheet visible={open} onDismiss={dismiss} title={target === 'today' ? t('Add a task for today') : t('Add to {list}', { list: where })} keepsKeyboard>
      <View style={styles.body}>
        <NewItemField value={typed} onChangeText={setTyped} onSubmit={add} placeholder={t('New task')} accessibilityLabel={t('New task')} submitLabel={t('Add')} maxLength={TASK_LIMITS.title} keepKeyboard autoFocus />
        <ReadLine typed={typed} />
        <AppText variant="meta" color={theme.color.inkMuted} style={styles.hint}>
          {added > 0 ? t('{count} added. Another, or close.', { count: added }) : t('A day and a time at the end are read: “Call the garage tomorrow 9am”.')}
        </AppText>
      </View>
    </Sheet>
  );
}

function QuickPicker({ launch }: { launch: QuickLaunch }) {
  const theme = useTheme();
  const lists = useLibraryStore(s => s.lists);
  const tasks = useLibraryStore(s => s.tasks);
  const ordered = useMemo(() => listsInOrder(Object.values(lists)), [lists]);
  const all = useMemo(() => Object.values(tasks), [tasks]);
  const [open, setOpen] = useState(true);
  const leave = (done: boolean): void => {
    setOpen(false);
    setTimeout(() => leaveQuick(done), EXIT_MS);
  };
  const pick = (target: string): void => {
    pointWidget(launch.widgetId, 'list', target);
    leave(true);
  };
  const choices = [{ id: STARRED_TARGET, title: t('Starred'), icon: 'star' as const, count: all.filter(task => task.starred && !task.done && task.deletedAt === null && task.trashedAt === null).length }, ...ordered.map(list => ({ id: list.id, title: listTitle(list), icon: 'list' as const, count: openCount(list.id, all) }))];
  return (
    <Sheet visible={open} onDismiss={() => leave(false)} title={launch.configuring ? t('Which list to show?') : t('Show another list')} tall>
      <SheetScroll contentContainerStyle={styles.body}>
        {choices.map(choice => {
          const on = choice.id === launch.target;
          return (
            <ListRow
              key={choice.id}
              title={choice.title}
              supporting={t('{count} to do', { count: choice.count })}
              leading={<Icon name={on ? 'check' : choice.icon} size={24} color={on ? theme.color.focus : theme.color.inkMuted} />}
              accessibilityState={{ selected: on }}
              onPress={() => pick(choice.id)}
            />
          );
        })}
      </SheetScroll>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { paddingHorizontal: 8, paddingBottom: 24, gap: 4 },
  hint: { marginHorizontal: 16 },
});
