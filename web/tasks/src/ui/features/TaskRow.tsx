/**
 * A task as every list shows it (Google Tasks' row, on the suite's paper): its checkbox, its title,
 * under it at most two facts (`rowFacts`: its day, late in the accent's ink; how often it was put off;
 * when a routine was last done; its subtasks; its list; its details' first line), and its star. The
 * row opens the task over the page. A task put off often enough offers the three ways out under it:
 * split it, give it a day, or let it go.
 */
import { memo, useRef, useState, type ReactNode } from 'react';

import { t } from '@unlease/core/i18n';
import { formatIsoDay } from '@unlease/core/services/format';
import type { Task } from '@unlease/tasks/models/task';
import { dueChip, rowFacts, type RowFact } from '@unlease/tasks/services/words';
import { dueness, duenessStep } from '@unlease/tasks/services/repeat';

import { showUndo } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { useViewedRoots } from '@shared/app/store/shares';
import { Checkbox } from '@shared/ui/components/Checkbox';
import { Icon } from '@shared/ui/components/Icon';
import { IconButton } from '@shared/ui/components/IconButton';
import { Link } from '@shared/ui/router';
import { giveTaskDay, setStarred, toggleDone, trash } from '../../app/store/actions';
import { paths } from '../routes';
import { DayPicker } from './DayPicker';
import { useNarrow } from './narrow';
import { openTask, pageHere } from './open';
import styles from '../tasks.module.css';

export interface TaskRowProps {
  readonly task: Task;
  readonly today: string;
  readonly now: number;
  /** Ticked as it shows today (a task that comes back, done today). */
  readonly done: boolean;
  /** Its list's name, when shown out of its list (« Ma journée », « Suivies »). */
  readonly listName?: string | null;
  /** Its subtasks, open and done, counted under it. */
  readonly subtasks?: { readonly done: number; readonly total: number } | null;
  /** Put off often enough to ask what to do with it. */
  readonly stale?: boolean;
  /** A subtask, drawn in under its parent. */
  readonly sub?: boolean;
  /** Shown in « Ma journée », where today goes without saying. */
  readonly inDay?: boolean;
}

/**
 * Under 720px, the phone's line under the title: `refresh` for a task that comes back, its day in meta
 * strong (late in the action's ink), then the rest joined by dots, on one line.
 */
function PhoneMeta({ task, facts, done }: { task: Task; facts: readonly RowFact[]; done: boolean }) {
  const due = facts.find(fact => fact.kind === 'due');
  const rest = facts
    .filter(fact => fact.kind !== 'due')
    .map(fact => (fact.kind === 'notes' && fact.text.length > 40 ? `${fact.text.slice(0, 39)}…` : fact.text))
    .join(' · ');
  if (!due && !rest) return null;
  return (
    <span className={styles.phoneMeta}>
      {task.repeat ? <Icon name="refresh" size={14} /> : null}
      {due ? (
        <span className={`${styles.phoneDue} t-meta-strong`} data-late={(due.late && !done) || undefined}>
          {due.late ? <span className="sr-only">{t('Late')} </span> : null}
          {due.text}
        </span>
      ) : null}
      {rest ? <span className={`${styles.phoneRest} t-meta`}>{due ? `· ${rest}` : rest}</span> : null}
    </span>
  );
}

function TaskRowComponent({ task, today, now, done, listName, subtasks, stale = false, sub = false, inDay = false }: TaskRowProps) {
  const narrow = useNarrow();
  const chip = dueChip(task, today, now);
  const ratio = dueness(task, today);
  const [dating, setDating] = useState(false);
  const dateAnchor = useRef<HTMLSpanElement>(null);
  const title = task.title || t('Untitled task');
  // A task of a list someone shares to view: read, never ticked, starred or put off from here.
  const viewing = useViewedRoots('taskList').has(task.listId);

  const tick = (): void => {
    const wasDone = done;
    const undo = toggleDone(task.id);
    if (!wasDone) showUndo(task.repeat ? t('Done for today: it comes back') : t('Task done'), undo);
  };
  const letGo = (): void => showUndo(t('Task moved to the bin'), trash(task.id));

  const facts = rowFacts(task, today, now, { listName, inDay, subtasks, done });
  const meta: { key: string; node: ReactNode }[] = facts.map(fact => {
    switch (fact.kind) {
      case 'due':
        return {
          key: 'due',
          node: (
            <span className={styles.due} data-late={fact.late || undefined} data-today={chip?.today || undefined}>
              <Icon name={task.time ? 'clock' : 'calendar'} size={14} />
              {fact.late ? <span className="sr-only">{t('Late')} </span> : null}
              {fact.text}
            </span>
          ),
        };
      case 'repeat':
        return {
          key: 'repeat',
          node: (
            <span className={styles.metaPart} data-gauge={ratio === null ? undefined : duenessStep(ratio)}>
              <Icon name="refresh" size={14} />
              {fact.text}
            </span>
          ),
        };
      case 'subtasks':
        return {
          key: 'subtasks',
          node: (
            <span className={`${styles.metaPart} tabular`}>
              <Icon name="checklist" size={14} />
              {fact.text}
            </span>
          ),
        };
      case 'notes':
        return { key: 'notes', node: <span className={`${styles.metaPart} ${styles.notesHint}`}>{fact.text}</span> };
      default:
        return { key: fact.kind, node: <span className={styles.metaPart}>{fact.text}</span> };
    }
  });

  return (
    <li className={styles.rowItem} data-sub={sub || undefined} data-done={done || undefined}>
      <div className={styles.row}>
        <Checkbox checked={done} recede disabled={viewing} onToggle={tick} label={done ? t('Mark “{task}” as not done', { task: title }) : t('Mark “{task}” as done', { task: title })} />
        <Link to={paths.task(task.id)} background={pageHere()} className={styles.rowMain}>
          <span className={`${styles.rowTitle} t-body`}>{title}</span>
          {narrow ? (
            <PhoneMeta task={task} facts={facts} done={done} />
          ) : meta.length > 0 ? (
            <span className={`${styles.rowMeta} t-meta`}>
              {meta.map((part, index) => (
                <span key={part.key} className={styles.metaSlot}>
                  {index > 0 ? <span className={styles.metaDot} aria-hidden="true" /> : null}
                  {part.node}
                </span>
              ))}
            </span>
          ) : null}
        </Link>
        {!sub && !viewing ? (
          <IconButton
            icon="star"
            label={task.starred ? t('Remove the star') : t('Star it')}
            pressed={task.starred}
            className={styles.star}
            onClick={() => setStarred(task.id, !task.starred)}
          />
        ) : null}
      </div>
      {stale && !viewing ? (
        <div className={styles.stale} role="group" aria-label={t('Put off {times}', { times: task.deferrals })}>
          <div className={styles.staleActions}>
            <Button kind="text" small icon="indent" onClick={() => openTask(task.id)}>
              {t('Split it')}
            </Button>
            <Button kind="text" small icon="calendar" onClick={() => setDating(true)}>
              {t('Give it a day')}
            </Button>
            <Button kind="text" small icon="trash" onClick={letGo}>
              {t('Let it go')}
            </Button>
            <span ref={dateAnchor} className={styles.anchor} />
          </div>
          <DayPicker
            open={dating}
            anchor={dateAnchor}
            day={task.due}
            today={today}
            now={now}
            onDismiss={() => setDating(false)}
            onPick={day => {
              setDating(false);
              if (!day) return;
              const undo = giveTaskDay(task.id, day, task.time);
              showUndo(t('Planned for {day}', { day: formatIsoDay(day) }), undo);
            }}
          />
        </div>
      ) : null}
    </li>
  );
}

export const TaskRow = memo(TaskRowComponent);

