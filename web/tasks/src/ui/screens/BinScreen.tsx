/**
 * Tasks' bin: the tasks binned (their subtasks with them), each kept a week, then the server deletes
 * them. « Restaurer » puts a task back in its list (the first one when its list is gone);
 * « Supprimer définitivement » and « Vider la corbeille » ask first.
 */
import { useMemo, useState } from 'react';

import { t, tc } from '@unlease/core/i18n';
import { formatRelative, plural } from '@unlease/core/services/format';
import { binnedTasks, listTitle } from '@unlease/tasks/services/lists';

import { useMinute } from '@shared/app/hooks/useMinute';
import { showSnack, showUndo } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { Confirm } from '@shared/ui/components/Dialog';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { Icon } from '@shared/ui/components/Icon';
import { IconButton } from '@shared/ui/components/IconButton';
import { PageHead } from '@shared/ui/navigation/PageHead';
import { deleteTaskForGood, emptyBin, restore } from '../../app/store/actions';
import { useTasksStore } from '../../app/store/library';
import { useNarrow } from '../features/narrow';
import styles from '../tasks.module.css';

const RETENTION_DAYS = 7;

export function BinScreen() {
  const now = useMinute();
  const tasks = useTasksStore(state => state.tasks);
  const lists = useTasksStore(state => state.lists);
  const binned = useMemo(() => binnedTasks(Object.values(tasks)), [tasks]);
  // Under 720px, the phone's line: its list, then when it went in.
  const narrow = useNarrow();
  const listOf = (listId: string): string | null => (narrow && lists[listId] ? listTitle(lists[listId]) : null);
  const [asking, setAsking] = useState<'all' | string | null>(null);
  const confirm = (): void => {
    if (asking === 'all') {
      const count = emptyBin();
      showSnack(t('Bin emptied: {count}', { count: plural(count, 'task') }), undefined, { tone: 'success' });
    } else if (asking) {
      deleteTaskForGood(asking);
      showSnack(t('Task deleted for good'), undefined, { tone: 'success' });
    }
    setAsking(null);
  };
  return (
    <div className={styles.screen}>
      <PageHead title={t('Bin')} action={binned.length > 0 ? { icon: 'broom', label: t('Empty the bin'), onClick: () => setAsking('all') } : undefined} />
      {binned.length > 0 ? (
        <>
          <p className="t-meta">{t('Tasks in the bin are deleted after {days} days, with their subtasks.', { days: RETENTION_DAYS })}</p>
          <ul className={styles.binList}>
            {binned.map(task => (
              <li key={task.id} className={`${styles.binRow} paper`}>
                <Icon name={task.repeat ? 'refresh' : 'checklist'} size={24} />
                <span className={styles.binText}>
                  <span className="t-body-strong">{task.title || t('Untitled task')}</span>
                  <span className="t-meta">{[listOf(task.listId), tc('task', 'Binned {when}', { when: formatRelative(task.trashedAt ?? now, now) })].filter(Boolean).join(' · ')}</span>
                </span>
                <Button kind="tonal" small icon="restore" onClick={() => showUndo(t('Task restored'), restore(task.id))}>
                  {t('Restore')}
                </Button>
                <IconButton icon="trash" label={t('Delete for good')} onClick={() => setAsking(task.id)} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyState scene="trash" title={t('The bin is empty')} text={t('Tasks you bin stay here {days} days, time to change your mind.', { days: RETENTION_DAYS })} />
      )}
      <Confirm
        open={asking !== null}
        title={asking === 'all' ? t('Empty the bin?') : t('Delete for good?')}
        message={asking === 'all' ? t('The tasks go for good, on every device.') : t('The task and its subtasks go for good, on every device.')}
        confirmLabel={asking === 'all' ? t('Empty') : t('Delete')}
        danger
        onConfirm={confirm}
        onCancel={() => setAsking(null)}
      />
    </div>
  );
}
