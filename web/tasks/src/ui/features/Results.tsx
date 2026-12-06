/**
 * What the header's search found, on the home: every list's tasks whose title or details hold the
 * words (accents or not), open ones first, each row as its list shows it, naming its list.
 */
import { useMemo } from 'react';

import { t } from '@unlease/core/i18n';
import { noResults, searchSummary } from '@unlease/core/services/searchWords';
import { todayOf } from '@unlease/tasks/services/days';
import { listsInOrder, listTitle } from '@unlease/tasks/services/lists';
import { doneOn } from '@unlease/tasks/services/repeat';
import { searchTasks } from '@unlease/tasks/services/search';

import { useMinute } from '@shared/app/hooks/useMinute';
import { EmptyLine } from '@shared/ui/components/EmptyLine';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { dayOf } from '../../app/store/actions';
import { useTasksStore } from '../../app/store/library';
import { TaskRow } from './TaskRow';
import styles from '../tasks.module.css';

export function Results({ query }: { query: string }) {
  const now = useMinute();
  const today = todayOf(now);
  const tasks = useTasksStore(state => state.tasks);
  const lists = useTasksStore(state => state.lists);
  const names = useMemo(() => new Map(listsInOrder(Object.values(lists)).map(list => [list.id, listTitle(list)])), [lists]);
  const found = useMemo(() => searchTasks(Object.values(tasks), query), [tasks, query]);
  return (
    <section aria-label={t('Search results')} className={styles.week}>
      <p className={`${styles.weekHead} t-meta`} role="status">
        {searchSummary(query, found.length)}
      </p>
      {found.length > 0 ? (
        <OutlinedBox kind="panel" className={`${styles.sheet} paper`}>
          <ul className={styles.rows}>
            {found.map(({ task }) => (
              <TaskRow key={task.id} task={task} today={today} now={now} done={doneOn(task, today, dayOf) || task.done} listName={names.get(task.listId) ?? null} sub={false} />
            ))}
          </ul>
        </OutlinedBox>
      ) : (
        <EmptyLine glyph="search" text={noResults(query)} />
      )}
    </section>
  );
}
