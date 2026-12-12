/**
 * A list as Google Tasks shows it: a line to add a task on top, its open tasks in the order it is
 * sorted by (its own, by day, recently starred, by title), each with its subtasks drawn in under it,
 * then « Terminées (n) » folded. Its menu renames it, sorts it, clears what is done and deletes it
 * (never the first list; its tasks go to the bin, with « Annuler »). « Suivies » gathers the starred
 * tasks of every list the same way, each naming its list.
 */
import { useMemo, useRef, useState, type ReactNode } from 'react';

import { t, tx } from '@unlease/core/i18n';
import { plural } from '@unlease/core/services/format';
import { DEFAULT_LIST_ID, TASK_SORTS, type Task, type TaskSort } from '@unlease/tasks/models/task';
import { todayOf } from '@unlease/tasks/services/days';
import { childrenByParent, listsInOrder, listTitle, listView, starredTasks } from '@unlease/tasks/services/lists';
import { dayOf } from '../../app/store/actions';

import { useMinute } from '@shared/app/hooks/useMinute';
import { showError, showSnack, showUndo } from '@shared/app/store/ui';
import { Confirm } from '@shared/ui/components/Dialog';
import { EmptyLine } from '@shared/ui/components/EmptyLine';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { Icon } from '@shared/ui/components/Icon';
import { IconButton } from '@shared/ui/components/IconButton';
import { Menu, type MenuItem } from '@shared/ui/components/Menu';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { useQuery } from '@shared/app/store/search';
import { navigate, type Route } from '@shared/ui/router';
import { clearDone, removeList, setListSort } from '../../app/store/actions';
import { useTasksStore } from '../../app/store/library';
import { ListTabs } from '../features/ListTabs';
import { RenameListDialog } from '../features/ListDialogs';
import { RowSheet, useNarrow } from '../features/narrow';
import { Results } from '../features/Results';
import { QuickAdd } from '../features/QuickAdd';
import { TaskRow } from '../features/TaskRow';
import { doneOn } from '@unlease/tasks/services/repeat';
import { HOME } from '../routes';
import styles from '../tasks.module.css';
import { SharedFaces, useShareAction } from '@shared/ui/features/sharing/ShareDialog';
import { leaveShare } from '@shared/app/sharing';

const SORT_NAMES: Readonly<Record<TaskSort, string>> = { mine: tx('My order'), date: tx('Date'), starred: tx('Starred recently'), title: tx('Title') };

/** « Terminées (n) », folded until opened; its rows on paper (under 720px the phone's: a whole row, its chevron at its end, the rows on the ground). */
export function DoneFold({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const narrow = useNarrow();
  if (narrow) {
    return (
      <section className={styles.fold}>
        <button type="button" className={`${styles.phoneFoldHead} t-section`} aria-expanded={open} onClick={onToggle}>
          <span className={styles.phoneFoldTitle}>{title}</span>
          <Icon name="chevronDown" size={20} className={styles.phoneFoldChevron} />
        </button>
        {open ? <RowSheet>{children}</RowSheet> : null}
      </section>
    );
  }
  return (
    <section className={styles.fold}>
      <button type="button" className={`${styles.foldHead} t-meta-strong`} aria-expanded={open} onClick={onToggle}>
        <Icon name="chevronDown" size={20} className={styles.foldChevron} />
        {title}
      </button>
      {open ? (
        <OutlinedBox kind="panel" className={`${styles.sheet} paper`}>
          <ul className={styles.rows}>{children}</ul>
        </OutlinedBox>
      ) : null}
    </section>
  );
}

function rowsOf(rows: readonly { task: Task; children: readonly Task[] }[], today: string, now: number, names: Map<string, string> | null, children: Map<string, Task[]>) {
  return rows.flatMap(({ task, children: open }) => {
    const all = children.get(task.id) ?? [];
    const out = [
      <TaskRow
        key={task.id}
        task={task}
        today={today}
        now={now}
        done={doneOn(task, today, dayOf)}
        listName={names ? (names.get(task.listId) ?? null) : null}
        subtasks={all.length > 0 ? { done: all.filter(each => each.done).length, total: all.length } : null}
      />,
    ];
    for (const child of open) out.push(<TaskRow key={child.id} task={child} today={today} now={now} done={false} sub />);
    return out;
  });
}

export function ListScreen({ route, listId }: { route: Route; listId: string | null }) {
  const now = useMinute();
  const today = todayOf(now);
  const lists = useTasksStore(state => state.lists);
  const tasksById = useTasksStore(state => state.tasks);
  const all = useMemo(() => Object.values(tasksById), [tasksById]);
  const ordered = useMemo(() => listsInOrder(Object.values(lists)), [lists]);
  const names = useMemo(() => new Map(ordered.map(list => [list.id, listTitle(list)])), [ordered]);
  const children = useMemo(() => childrenByParent(all), [all]);
  const list = listId ? ordered.find(each => each.id === listId) : undefined;
  // A list shared (the groceries, the house): « Partager avec… » in its menu, the others' faces by its title. The default list stays one's own.
  const sharing = useShareAction(list && list.id !== DEFAULT_LIST_ID ? { type: 'taskList', id: list.id } : null, list ? listTitle(list) : '', t('Each person keeps the list where they like among theirs.'));
  const [showDone, setShowDone] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const narrow = useNarrow();
  const query = useQuery().trim();

  // Under 720px a list is one of the home's places, as on the phone: the header's search shows its results here.
  if (narrow && query) {
    return (
      <div className={styles.screen}>
        <Results query={query} />
      </div>
    );
  }

  if (listId !== null && !list) {
    return (
      <div className={styles.screen}>
        <ListTabs route={route} />
        <EmptyState scene="tasks" title={t('List not found')} text={t('This list was deleted, or has not reached this device yet.')} />
      </div>
    );
  }

  const starred = listId === null;
  const view = list ? listView(list.id, all, list.sort) : { open: starredTasks(all).map(task => ({ task, children: [] as Task[] })), done: [] as Task[] };
  const title = list ? listTitle(list) : t('Starred');
  const items: MenuItem[] = list
    ? [
        { label: t('Rename the list'), icon: 'edit', onSelect: () => setRenaming(true) },
        ...(sharing.item ? [sharing.item] : []),
        ...TASK_SORTS.map((sort, index) => ({
          label: t('Sort by: {sort}', { sort: t(SORT_NAMES[sort]) }),
          icon: 'sort' as const,
          mark: list.sort === sort ? <Icon name="check" size={20} /> : undefined,
          separatorBefore: index === 0,
          onSelect: () => setListSort(list.id, sort),
        })),
        {
          label: t('Delete the done tasks'),
          icon: 'broom',
          separatorBefore: true,
          disabled: view.done.length === 0,
          onSelect: () => {
            const { count, undo } = clearDone(list.id);
            showUndo(t('{tasks} moved to the bin', { tasks: plural(count, 'task') }), undo);
          },
        },
        ...(list.id !== DEFAULT_LIST_ID
          ? [
              sharing.share && sharing.share.role !== 'owner'
                ? {
                    // A member leaves the list: it goes from their lists, its owner keeps it whole.
                    label: t('Leave the list'),
                    icon: 'trash' as const,
                    danger: true,
                    onSelect: () =>
                      void leaveShare(sharing.share!.id).then(
                        () => showSnack(t('You left “{title}”', { title }), undefined, { tone: 'success' }),
                        (failure: unknown) => showError(failure instanceof Error ? failure.message : t('Server unreachable')),
                      ),
                  }
                : { label: t('Delete the list'), icon: 'trash' as const, danger: true, onSelect: () => setDeleting(true) },
            ]
          : []),
      ]
    : [];

  return (
    <div className={styles.screen}>
      <ListTabs route={route} />
      <header className={styles.listHead}>
        {narrow && list ? (
          <div className={styles.listTitles}>
            <h1 className={`${styles.listTitle} t-display`}>{title}</h1>
            {/* « Mon ordre » goes without saying: only another order is named, as the phone does. */}
            {list.sort !== 'mine' ? <p className={`${styles.dayMeta} t-meta`}>{t(SORT_NAMES[list.sort])}</p> : null}
          </div>
        ) : (
          <h1 className={`${styles.listTitle} t-display`}>{title}</h1>
        )}
        {list ? (
          <>
            <SharedFaces share={sharing.share} />
            <IconButton ref={anchor} icon="more" label={t('List options')} hasPopup="menu" expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)} />
            <Menu open={menuOpen} anchor={anchor} items={items} onDismiss={() => setMenuOpen(false)} label={t('List options')} />
            {sharing.dialog}
          </>
        ) : null}
      </header>
      {list && sharing.share?.role !== 'viewer' ? <QuickAdd listId={list.id} today={false} placeholder={t('Add a task')} /> : null}
      {sharing.share?.role === 'viewer' ? <p className={`${styles.dayMeta} t-meta`}>{t('{owner} shares this list with you: you can view it.', { owner: sharing.share.owner.name })}</p> : null}
      {view.open.length > 0 ? (
        <RowSheet label={title}>{rowsOf(view.open, today, now, starred ? names : null, children)}</RowSheet>
      ) : narrow && starred ? (
        <EmptyState scene="tasks" title={t('No starred tasks')} text={t('Star what matters most, from any list: it gathers here.')} />
      ) : narrow ? (
        <EmptyLine glyph="check" text={view.done.length > 0 ? t('All done here.') : t('No tasks yet: add one above.')} align="center" />
      ) : view.done.length > 0 ? (
        <EmptyLine glyph="check" text={t('Everything here is done.')} />
      ) : starred ? (
        <EmptyState scene="tasks" title={t('No starred tasks')} text={t('Star the tasks that matter most: they gather here, from every list.')} />
      ) : (
        <EmptyState scene="tasks" title={t('No tasks yet')} text={t('Type a task above. “Call the garage tomorrow 9am” sets its day and time as you type.')} />
      )}
      {view.done.length > 0 ? (
        <DoneFold title={t('Done ({count})', { count: view.done.length })} open={showDone} onToggle={() => setShowDone(!showDone)}>
          {view.done.map(task => (
            <TaskRow key={task.id} task={task} today={today} now={now} done />
          ))}
        </DoneFold>
      ) : null}
      {list ? (
        <>
          <RenameListDialog open={renaming} id={list.id} title={list.title || listTitle(list)} onClose={() => setRenaming(false)} />
          <Confirm
            open={deleting}
            title={t('Delete “{list}”?', { list: title })}
            message={view.open.length + view.done.length > 0 ? t('Its {tasks} go to the bin, where you can restore them for a week.', { tasks: plural(view.open.length + view.done.length, 'task') }) : t('The list is empty.')}
            confirmLabel={t('Delete')}
            danger
            onConfirm={() => {
              setDeleting(false);
              const undo = removeList(list.id);
              navigate(HOME, { replace: true });
              showUndo(t('List deleted'), undo);
            }}
            onCancel={() => setDeleting(false)}
          />
        </>
      ) : null}
    </div>
  );
}
