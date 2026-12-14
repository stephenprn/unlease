/**
 * Tasks' bin on the phone: the tasks binned (their subtasks with them), each a week; restored with « Annuler », deleted for good after asking.
 * Those of a list someone shares to view are not listed: restoring or deleting them is not this person's.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t, tc } from '@unlease/core/i18n';
import { formatRelative, plural } from '@unlease/core/services/format';
import { binnedTasks, listTitle } from '@unlease/tasks/services/lists';
import { deleteTaskForGood, emptyBin, restore } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { useViewedLists } from '@app/viewing';
import { useMinute } from '@shared/app/hooks/useMinute';
import { showSnack } from '@shared/app/store/uiStore';
import { BinList, BinRow, Dialog, Ground, Icon, IconButton, TopBar } from '@shared/ui/components';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import { showUndo } from '../features/TaskRow';
import type { ScreenProps } from '../navigation/types';

/** As every app's bin, and the server's (`server/src/apps/tasks/bin.ts`). */
const TRASH_RETENTION_DAYS = 7;

export function BinScreen({ navigation }: ScreenProps<'Bin'>) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const now = useMinute();
  const tasks = useLibraryStore(s => s.tasks);
  const lists = useLibraryStore(s => s.lists);
  const viewed = useViewedLists();
  const binned = useMemo(() => binnedTasks(Object.values(tasks)).filter(task => !viewed.has(task.listId)), [tasks, viewed]);
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('Bin')} onBack={() => navigation.goBack()} actions={binned.length > 0 ? <IconButton icon="broom" label={t('Empty the bin')} onPress={() => setAsking('all')} /> : undefined} />
      <BinList
        ids={binned.map(task => task.id)}
        retention={t('Tasks in the bin are deleted after {days} days.', { days: TRASH_RETENTION_DAYS })}
        emptyText={t('Tasks you bin stay here {days} days, time to change your mind.', { days: TRASH_RETENTION_DAYS })}
        renderRow={id => {
          const task = tasks[id];
          if (!task) return null;
          const list = lists[task.listId];
          return (
            <BinRow
              title={task.title || t('Untitled task')}
              meta={[list ? listTitle(list) : null, tc('task', 'Binned {when}', { when: formatRelative(task.trashedAt ?? now, now) })].filter(Boolean).join(' · ')}
              leading={<Icon name="checklist" size={24} color={theme.color.inkMuted} />}
              onRestore={() => showUndo(t('Task restored'), restore(id))}
              onDelete={() => setAsking(id)}
            />
          );
        }}
      />
      <Dialog
        visible={asking !== null}
        title={asking === 'all' ? t('Empty the bin?') : t('Delete for good?')}
        message={asking === 'all' ? t('The tasks in the bin go for good, on every device.') : t('The task and its subtasks go for good, on every device.')}
        confirmLabel={asking === 'all' ? t('Empty') : t('Delete')}
        danger
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          if (asking === 'all') showSnack(t('Bin emptied: {count}', { count: plural(emptyBin(), 'task') }), undefined, { tone: 'success' });
          else if (asking) {
            deleteTaskForGood(asking);
            showSnack(t('Task deleted for good'), undefined, { tone: 'success' });
          }
          setAsking(null);
        }}
      />
    </View>
  );
}

const makeStyles = (theme: Theme) => StyleSheet.create({ screen: { flex: 1, backgroundColor: theme.color.wall } });
