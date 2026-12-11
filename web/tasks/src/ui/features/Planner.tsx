/**
 * « Planifier ma journée », over the page it was opened from (from the day's panel, the morning's
 * notification on a phone, the installed app's shortcut): a line to add a task just for today, how
 * many the day holds (and, past a full day, a calm word), then what the planner offers, each task
 * once: what was left over from before, what comes back due, the starred ones, those with a day
 * soon, then every list's (Microsoft To Do's suggestions, Sunsama's yesterday first). Each row puts
 * its task in or out of today at once; « C’est parti » closes.
 */
import { useMemo, useState } from 'react';

import { t, tx } from '@unlease/core/i18n';
import { dateShown } from '@unlease/core/services/dates';
import { plural } from '@unlease/core/services/format';
import { dateRun } from '@unlease/core/services/richText';
import { DEFAULT_LIST_ID } from '@unlease/tasks/models/task';
import { todayOf } from '@unlease/tasks/services/days';
import { listsInOrder, listTitle } from '@unlease/tasks/services/lists';
import { suggestions, type Suggestion, type SuggestionGroup } from '@unlease/tasks/services/plan';
import { readQuickTask } from '@unlease/tasks/services/quickAdd';
import { lastDoneWords } from '@unlease/tasks/services/repeat';
import { foldText } from '@unlease/core/services/search';
import { todayView } from '@unlease/tasks/services/today';

import { useMinute } from '@shared/app/hooks/useMinute';
import { Button } from '@shared/ui/components/Button';
import { CheckMark } from '@shared/ui/components/Checkbox';
import { DialogFrame } from '@shared/ui/components/Dialog';
import { EmptyLine } from '@shared/ui/components/EmptyLine';
import { Icon } from '@shared/ui/components/Icon';
import { Layer } from '@shared/ui/components/Layer';
import { dayOf, planTask, unplanTask } from '../../app/store/actions';
import { useTasksStore } from '../../app/store/library';
import { Gauge } from '../screens/RoutinesScreen';
import { useNarrow } from './narrow';
import { QuickAdd } from './QuickAdd';
import styles from '../tasks.module.css';

const GROUP_TITLES: Readonly<Record<Exclude<SuggestionGroup, 'list'>, string>> = {
  leftover: tx('Left from before'),
  routine: tx('Due again'),
  starred: tx('Starred'),
  soon: tx('Coming up [tasks]'),
};

function groupTitle(group: SuggestionGroup, listName: string): string {
  return group === 'list' ? listName : t(GROUP_TITLES[group]);
}

export function Planner({ closing, onClose }: { closing: boolean; onClose: () => void }) {
  const now = useMinute();
  const today = todayOf(now);
  const tasksById = useTasksStore(state => state.tasks);
  const days = useTasksStore(state => state.days);
  const settings = useTasksStore(state => state.settings);
  const lists = useTasksStore(state => state.lists);
  const all = useMemo(() => Object.values(tasksById), [tasksById]);
  const names = useMemo(() => new Map(listsInOrder(Object.values(lists)).map(list => [list.id, listTitle(list)])), [lists]);
  const order = useMemo(() => listsInOrder(Object.values(lists)).map(list => list.id), [lists]);
  const view = useMemo(() => todayView(all, Object.values(days), settings, today, dayOf), [all, days, settings, today]);
  const inToday = useMemo(() => new Set([...view.open, ...view.done].map(row => row.task.id)), [view]);
  // What was offered stays offered while the planner is open, ticked or not, so the list does not jump;
  // what is done today, or falls on today by its own date, is not offered: it is in the day already.
  const offered = useMemo(() => suggestions(all, today, new Set([...view.done, ...view.open.filter(row => row.falling)].map(row => row.task.id))), [all, today, view]);
  // What is typed finds a task among the offers; Enter adds it as a new task for today.
  const [typed, setTyped] = useState('');
  const terms = useMemo(() => foldText(readQuickTask(typed, now).title).split(/\s+/).filter(Boolean), [typed, now]);
  const groups = useMemo(() => {
    const out: { key: string; title: string; items: Suggestion[] }[] = [];
    const matches = (item: Suggestion): boolean => terms.every(term => foldText(item.task.title).includes(term));
    const byList = new Map<string, Suggestion[]>();
    for (const item of offered) {
      if (!matches(item)) continue;
      if (item.group === 'list') {
        const list = byList.get(item.task.listId) ?? [];
        list.push(item);
        byList.set(item.task.listId, list);
        continue;
      }
      const last = out[out.length - 1];
      if (last?.key === item.group) last.items.push(item);
      else out.push({ key: item.group, title: groupTitle(item.group, ''), items: [item] });
    }
    for (const listId of order) {
      const items = byList.get(listId);
      if (items?.length) out.push({ key: `list-${listId}`, title: names.get(listId) ?? '', items });
    }
    return out;
  }, [offered, order, names, terms]);

  const count = view.total;
  // Under 720px, the phone's planner: the day's count over the line, each row ticked on the primary's wash, its gauge at its end.
  const narrow = useNarrow();
  const countLine = (
    <p className={`${styles.plannerCount} t-meta`} role="status">
      <span className="tabular">{count === 0 ? t('Nothing planned yet') : t('{tasks} today', { tasks: plural(count, 'task') })}</span>
      {view.full ? <span className={styles.full}>{t('A full day')}</span> : null}
    </p>
  );
  return (
    <Layer open={!closing} onDismiss={onClose} routed label={t('Plan my day')} kind="side">
      <DialogFrame
        title={t('Plan my day')}
        onClose={onClose}
        kind="list"
        page
        className={styles.form}
        foot={
          <Button icon={narrow ? 'go' : 'sun'} onClick={onClose}>
            {t('Let’s go')}
          </Button>
        }
      >
        <div className={styles.plannerTop}>
          {narrow ? countLine : null}
          <QuickAdd listId={DEFAULT_LIST_ID} today placeholder={t('Find a task, or add one for today')} onTyped={setTyped} />
          {narrow ? null : countLine}
        </div>
        {groups.length === 0 ? (
          <EmptyLine glyph={terms.length > 0 ? 'search' : 'checklist'} text={terms.length > 0 ? t('Nothing in your lists matches: Enter adds it for today.') : t('Your lists are empty: add what today is for above.')} />
        ) : (
          groups.map(group => (
            <section key={group.key} className={styles.planGroup} aria-label={group.title}>
              <h3 className={`${styles.planGroupHead} ${narrow ? 't-section' : 't-meta-strong'}`}>{group.title}</h3>
              <ul className={styles.planRows}>
                {group.items.map(({ task, group: kind, dueness }) => {
                  const chosen = inToday.has(task.id);
                  const facts: string[] = [];
                  if (kind === 'leftover' && task.planned) facts.push(t('Planned {day}', { day: dateShown(dateRun(task.planned)!, now).toLowerCase() }));
                  if (task.repeat) facts.push(lastDoneWords(task, today));
                  if (task.due && kind !== 'leftover') facts.push(dateShown(dateRun(task.due, task.time)!, now));
                  if (kind !== 'list' && task.listId !== DEFAULT_LIST_ID) facts.push(names.get(task.listId) ?? '');
                  const line = facts.filter(Boolean).slice(0, 2).join(' · ');
                  if (narrow) {
                    return (
                      <li key={task.id}>
                        <button type="button" className={styles.pickRow} aria-pressed={chosen} onClick={() => (chosen ? unplanTask(task.id) : planTask(task.id))}>
                          <CheckMark checked={chosen} />
                          <span className={styles.planText}>
                            <span className={`${styles.pickTitle} t-body`}>{task.title || t('Untitled task')}</span>
                            {line ? <span className={`${styles.pickLine} t-meta`}>{line}</span> : null}
                          </span>
                          {dueness !== null ? <Gauge ratio={dueness} compact /> : null}
                        </button>
                      </li>
                    );
                  }
                  return (
                    <li key={task.id}>
                      <button
                        type="button"
                        className={styles.planRow}
                        aria-pressed={chosen}
                        onClick={() => (chosen ? unplanTask(task.id) : planTask(task.id))}
                      >
                        <span className={styles.planText}>
                          <span className="t-body">{task.title || t('Untitled task')}</span>
                          {facts.length > 0 ? <span className="t-meta">{facts.filter(Boolean).slice(0, 2).join(' · ')}</span> : null}
                          {dueness !== null ? <Gauge ratio={dueness} /> : null}
                        </span>
                        <span className={styles.planMark} data-pebble={chosen ? 2 : undefined} aria-hidden="true">
                          <Icon name={chosen ? 'check' : 'plus'} size={20} />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </DialogFrame>
    </Layer>
  );
}
