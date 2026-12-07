/**
 * « Récurrentes »: the tasks that come back, every list's, the most due first. Each says its rhythm
 * and when it was last done; one that comes back some time after it was done carries a calm gauge
 * that fills toward its rhythm (in the second ink, the primary once due, Safran once late; never an
 * alarm's red: Tody's red bar made people stop). Its box keeps today in its days without closing
 * it; the sun puts it in « Ma journée » or takes it out.
 */
import { useMemo } from 'react';

import { t } from '@unlease/core/i18n';
import { todayOf } from '@unlease/tasks/services/days';
import { listsInOrder, listTitle, routines } from '@unlease/tasks/services/lists';
import { dueness, duenessStep, lastDoneWords, nextAfter, repeatWords } from '@unlease/tasks/services/repeat';
import { dueChip } from '@unlease/tasks/services/words';
import { dateShown } from '@unlease/core/services/dates';
import { dateRun } from '@unlease/core/services/richText';

import { useMinute } from '@shared/app/hooks/useMinute';
import { showUndo } from '@shared/app/store/ui';
import { Checkbox } from '@shared/ui/components/Checkbox';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { Icon } from '@shared/ui/components/Icon';
import { IconButton } from '@shared/ui/components/IconButton';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { Link } from '@shared/ui/router';
import { planTask, toggleDone, unplanTask } from '../../app/store/actions';
import { useTasksStore } from '../../app/store/library';
import { pageHere } from '../features/open';
import { paths } from '../routes';
import styles from '../tasks.module.css';

/** The gauge's fill: the time since it was done over its rhythm, full at one and a half. */
export function Gauge({ ratio }: { ratio: number }) {
  const step = duenessStep(ratio);
  return (
    <span className={styles.gauge} data-step={step} role="img" aria-label={step === 'calm' ? t('Not due yet') : step === 'due' ? t('Due again') : t('Overdue')}>
      <span className={styles.gaugeFill} style={{ inlineSize: `${Math.min(100, (ratio / 1.5) * 100)}%` }} />
    </span>
  );
}

export function RoutinesScreen() {
  const now = useMinute();
  const today = todayOf(now);
  const tasksById = useTasksStore(state => state.tasks);
  const lists = useTasksStore(state => state.lists);
  const names = useMemo(() => new Map(listsInOrder(Object.values(lists)).map(list => [list.id, listTitle(list)])), [lists]);
  const all = useMemo(() => routines(Object.values(tasksById)), [tasksById]);
  const sorted = useMemo(() => [...all].sort((a, b) => (dueness(b, today) ?? -1) - (dueness(a, today) ?? -1)), [all, today]);
  return (
    <div className={styles.screen}>
      <header className={styles.listHead}>
        <h1 className={`${styles.listTitle} t-display`}>{t('Recurring')}</h1>
      </header>
      <p className={`${styles.lead} t-meta`}>{t('Ticked, they stay and keep the day. Give a task a rhythm in its form, or type “every 7 days after” at the end of a new one.')}</p>
      {sorted.length === 0 ? (
        <EmptyState scene="tasks" title={t('Nothing comes back yet')} text={t('A task with a rhythm stays once ticked: it keeps the days it was done and waits for the next time.')} />
      ) : (
        <OutlinedBox kind="panel" className={`${styles.sheet} paper`}>
          <ul className={styles.rows}>
            {sorted.map(task => {
              const ratio = dueness(task, today);
              const doneToday = task.doneDays.includes(today);
              const next = task.repeat?.mode === 'after' ? nextAfter(task, today) : null;
              const chip = dueChip(task, today, now);
              const when = next && next > today ? t('next {day}', { day: dateShown(dateRun(next)!, now).toLowerCase() }) : chip ? chip.text : null;
              const planned = task.planned === today;
              const title = task.title || t('Untitled task');
              return (
                <li key={task.id} className={styles.rowItem} data-done={doneToday || undefined}>
                  <div className={styles.row}>
                    <Checkbox
                      checked={doneToday}
                      recede
                      label={doneToday ? t('Mark “{task}” as not done', { task: title }) : t('Mark “{task}” as done', { task: title })}
                      onToggle={() => {
                        const undo = toggleDone(task.id);
                        if (!doneToday) showUndo(t('Done for today: it comes back'), undo);
                      }}
                    />
                    <Link to={paths.task(task.id)} background={pageHere()} className={styles.rowMain}>
                      <span className={`${styles.rowTitle} t-body`}>{title}</span>
                      <span className={`${styles.rowMeta} t-meta`}>
                        {[repeatWords(task.repeat!), lastDoneWords(task, today), when, names.get(task.listId)].filter(Boolean).map((part, index) => (
                          <span key={index} className={styles.metaSlot}>
                            {index > 0 ? <span className={styles.metaDot} aria-hidden="true" /> : <Icon name="refresh" size={14} className={styles.metaGlyph} />}
                            {part}
                          </span>
                        ))}
                      </span>
                      {ratio !== null && !doneToday ? <Gauge ratio={ratio} /> : null}
                    </Link>
                    <IconButton
                      icon="sun"
                      label={planned ? t('Take it out of my day') : t('Add to my day')}
                      pressed={planned}
                      className={styles.rowToggle}
                      onClick={() => {
                        if (planned) unplanTask(task.id);
                        else showUndo(t('Added to my day'), planTask(task.id));
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </OutlinedBox>
      )}
    </div>
  );
}
