/**
 * The places across the top, as Google Tasks' tabs on the suite's chips: « Ma journée », « Suivies »,
 * each list with what it holds open, then « + Liste ». The one shown lies on the primary's wash.
 * From 1100px the docked navigation lists them instead.
 */
import { useMemo, useState } from 'react';

import { t } from '@unlease/core/i18n';
import { listsInOrder, listTitle, openCount } from '@unlease/tasks/services/lists';

import { Icon } from '@shared/ui/components/Icon';
import { Link, type Route } from '@shared/ui/router';
import { useTasksStore } from '../../app/store/library';
import { paths } from '../routes';
import { NewListDialog } from './ListDialogs';
import { useNarrow } from './narrow';
import styles from '../tasks.module.css';

export function ListTabs({ route }: { route: Route }) {
  const lists = useTasksStore(state => state.lists);
  const tasks = useTasksStore(state => state.tasks);
  const ordered = useMemo(() => listsInOrder(Object.values(lists)), [lists]);
  const all = useMemo(() => Object.values(tasks), [tasks]);
  const [making, setMaking] = useState(false);
  // Under 720px, the phone's chips: « Suivies » named beside its star, the lists by name alone, « Nouvelle liste ».
  const narrow = useNarrow();
  const shown = route.name === 'tasksList' ? route.id : null;
  return (
    <nav className={styles.tabsRow} aria-label={t('Lists')}>
      <ul className={styles.tabs}>
        <li>
          <Link to={paths.home} replace className={`${styles.tab} t-label`} ariaCurrent={route.name === 'tasks' ? 'page' : undefined}>
            <Icon name="sun" size={18} />
            {t('My day')}
          </Link>
        </li>
        <li>
          <Link to={paths.starred} replace className={`${styles.tab} t-label`} ariaCurrent={route.name === 'tasksStarred' ? 'page' : undefined} ariaLabel={narrow ? undefined : t('Starred')}>
            <Icon name="star" size={18} />
            {narrow ? t('Starred') : null}
          </Link>
        </li>
        {ordered.map(list => (
          <li key={list.id}>
            <Link to={paths.list(list.id)} replace className={`${styles.tab} t-label`} ariaCurrent={shown === list.id ? 'page' : undefined}>
              <span className={styles.tabName}>{listTitle(list)}</span>
              {narrow ? null : <span className={`${styles.tabCount} t-label-small tabular`}>{openCount(list.id, all) || ''}</span>}
            </Link>
          </li>
        ))}
        <li>
          <button type="button" className={`${styles.tabNew} t-label`} onClick={() => setMaking(true)}>
            <Icon name="plus" size={18} />
            {narrow ? t('New list') : t('List')}
          </button>
        </li>
      </ul>
      <NewListDialog open={making} onClose={() => setMaking(false)} />
    </nav>
  );
}
