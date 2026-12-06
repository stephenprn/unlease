/**
 * A task as every list shows it (Google Tasks' row, on the suite's paper): its checkbox, its title,
 * under it what it carries (its day as a chip, late in the accent's ink; its list when shown out of
 * it; a rhythm and when it was last done; how often it was put off; its subtasks done), and its star.
 * The row opens the task over the page. A task put off often enough says so under it, with the three
 * ways out: split it, give it a day, or let it go.
 */
import { memo, useRef, useState, type ReactNode } from 'react';

import { t } from '@unlease/core/i18n';
import { formatIsoDay } from '@unlease/core/services/format';
import type { Task } from '@unlease/tasks/models/task';
import { dueChip, deferralWords } from '@unlease/tasks/services/words';
import { dueness, duenessStep, lastDoneWords } from '@unlease/tasks/services/repeat';

import { showUndo } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { Checkbox } from '@shared/ui/components/Checkbox';
import { Icon } from '@shared/ui/components/Icon';
import { IconButton } from '@shared/ui/components/IconButton';
import { Link } from '@shared/ui/router';
import { giveTaskDay, setStarred, toggleDone, trash } from '../../app/store/actions';
import { paths } from '../routes';
import { DayPicker } from './DayPicker';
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
}

function TaskRowComponent({ task, today, now, done, listName, subtasks, stale = false, sub = false }: TaskRowProps) {
  const chip = dueChip(task, today, now);
  const ratio = dueness(task, today);
  const [dating, setDating] = useState(false);
  const dateAnchor = useRef<HTMLSpanElement>(null);
  const title = task.title || t('Untitled task');

  const tick = (): void => {
    const wasDone = done;
    const undo = toggleDone(task.id);
    if (!wasDone) showUndo(task.repeat ? t('Done for today: it comes back') : t('Task done'), undo);
  };
  const letGo = (): void => showUndo(t('Task moved to the bin'), trash(task.id));

  const meta: { key: string; node: ReactNode }[] = [];
  if (chip) {
    meta.push({
      key: 'due',
      node: (
        <span className={styles.due} data-late={chip.late || undefined} data-today={chip.today || undefined}>
          <Icon name={task.time ? 'clock' : 'calendar'} size={14} />
          {chip.late ? t('Late · {day}', { day: chip.text }) : chip.text}
        </span>
      ),
    });
  }
  if (task.repeat) {
    meta.push({
      key: 'repeat',
      node: (
        <span className={styles.metaPart} data-gauge={ratio === null ? undefined : duenessStep(ratio)}>
          <Icon name="refresh" size={14} />
          {lastDoneWords(task, today)}
        </span>
      ),
    });
  }
  if (listName) meta.push({ key: 'list', node: <span className={styles.metaPart}>{listName}</span> });
  if (subtasks && subtasks.total > 0) {
    meta.push({
      key: 'subtasks',
      node: (
        <span className={`${styles.metaPart} tabular`}>
          <Icon name="checklist" size={14} />
          {t('{done}/{total}', { done: subtasks.done, total: subtasks.total })}
        </span>
      ),
    });
  }
  if (task.deferrals > 0 && !done) meta.push({ key: 'deferrals', node: <span className={styles.metaPart}>{deferralWords(task.deferrals)}</span> });
  if (task.notes.trim() && !sub) meta.push({ key: 'notes', node: <span className={`${styles.metaPart} ${styles.notesHint}`}>{task.notes.trim().split('\n')[0]}</span> });

  return (
    <li className={styles.rowItem} data-sub={sub || undefined} data-done={done || undefined}>
      <div className={styles.row}>
        <Checkbox checked={done} recede onToggle={tick} label={done ? t('Mark “{task}” as not done', { task: title }) : t('Mark “{task}” as done', { task: title })} />
        <Link to={paths.task(task.id)} background={pageHere()} className={styles.rowMain}>
          <span className={`${styles.rowTitle} t-body`}>{title}</span>
          {meta.length > 0 ? (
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
        {!sub ? (
          <IconButton
            icon="star"
            label={task.starred ? t('Remove the star') : t('Star it')}
            pressed={task.starred}
            selected={task.starred}
            className={styles.star}
            onClick={() => setStarred(task.id, !task.starred)}
          />
        ) : null}
      </div>
      {stale ? (
        <div className={styles.stale} role="group" aria-label={t('Put off {times}', { times: task.deferrals })}>
          <p className="t-meta">{t('Put off {count} times: split it, give it a day, or let it go?', { count: task.deferrals })}</p>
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

