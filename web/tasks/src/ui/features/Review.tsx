/**
 * « Faire le point », over the page it was opened from (the evening's notification on a phone, the
 * day's « Faire le point », « Décider » for what was left over): how the day went (« 4 sur 6
 * faites »), then each task still open with where it goes: done after all, tomorrow (today, for a day
 * gone by), another day (a calendar, then the day picked), back to its list, or let go: one line of
 * choices. Making a plan for what is unfinished is what lets it go out of mind, so every choice names
 * a place; a task left without one stays where it was. A word on the day may be left. « Clore la
 * journée » writes the choices and keeps the day in the history; a task left without a choice stays
 * where it was.
 */
import { useMemo, useRef, useState, type Ref } from 'react';

import { t, tx } from '@unlease/core/i18n';
import { dateShown } from '@unlease/core/services/dates';
import { plural } from '@unlease/core/services/format';
import { dateRun } from '@unlease/core/services/richText';
import { DAY_LIMITS, taskDayId } from '@unlease/tasks/models/day';
import type { Task } from '@unlease/tasks/models/task';
import { addDays, todayOf } from '@unlease/tasks/services/days';
import { inDay, isLeftover } from '@unlease/tasks/services/plan';
import { doneOn } from '@unlease/tasks/services/repeat';
import type { ReviewChoice } from '@unlease/tasks/services/review';

import { useMinute } from '@shared/app/hooks/useMinute';
import { showUndo } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { Checkbox } from '@shared/ui/components/Checkbox';
import { DialogFrame } from '@shared/ui/components/Dialog';
import { EmptyLine } from '@shared/ui/components/EmptyLine';
import { Icon } from '@shared/ui/components/Icon';
import { Layer } from '@shared/ui/components/Layer';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { TextField } from '@shared/ui/components/TextField';
import { dayProgress } from '@unlease/tasks/services/words';
import { dayOf, decideDay } from '../../app/store/actions';
import { useTasksStore } from '../../app/store/library';
import { DayPicker } from './DayPicker';
import { useNarrow } from './narrow';
import styles from '../tasks.module.css';

type Kind = 'next' | 'later' | 'list' | 'dropped' | 'done';

const KIND_NAMES: Readonly<Record<Exclude<Kind, 'next' | 'later'>, string>> = { list: tx('To its list'), dropped: tx('Let go'), done: tx('Done [task]') };

function ChoiceRow({ task, choice, past, today, now, onChoose }: { task: Task; choice: ReviewChoice | null; past: boolean; today: string; now: number; onChoose: (choice: ReviewChoice | null) => void }) {
  const narrow = useNarrow();
  const [picking, setPicking] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const kind: Kind | null = !choice ? null : choice.kind === 'moved' ? (choice.to === addDays(today, 1) || choice.to === today ? 'next' : 'later') : choice.kind;
  const laterDay = kind === 'later' && choice?.kind === 'moved' ? choice.to : null;
  const pick = (next: Kind, to?: string): void => {
    if (kind === next && next !== 'later') return onChoose(null);
    if (next === 'next') onChoose({ task: task.id, kind: 'moved', to: to! });
    else if (next === 'later') setPicking(true);
    else onChoose({ task: task.id, kind: next });
  };
  const option = (value: Kind, label: string, to?: string, ref?: Ref<HTMLButtonElement>, glyph?: boolean) => (
    <button ref={ref} type="button" className={`${styles.choice} t-label`} data-glyph={glyph || undefined} aria-pressed={kind === value} aria-label={glyph ? label : undefined} title={glyph ? label : undefined} onClick={() => pick(value, to)}>
      {glyph ? <Icon name="calendar" size={18} /> : label}
    </button>
  );
  const picker = (
    <DayPicker
      open={picking}
      anchor={anchor}
      day={choice?.kind === 'moved' ? choice.to : null}
      today={today}
      now={now}
      label={t('Another day')}
      onDismiss={() => setPicking(false)}
      onPick={day => {
        setPicking(false);
        if (day) onChoose({ task: task.id, kind: 'moved', to: day });
      }}
    />
  );
  if (narrow) {
    // The phone's card: done after all is its box; the chips say where else it goes, « Un autre jour » in words.
    const title = task.title || t('Untitled task');
    return (
      <li>
        <OutlinedBox kind="card" className={`${styles.reviewCard} paper`}>
          <div className={styles.reviewCardHead}>
            <Checkbox checked={kind === 'done'} recede onToggle={() => pick('done')} label={t('Done after all: {task}', { task: title })} />
            <span className={`${styles.reviewCardTitle} t-body-strong`}>{title}</span>
          </div>
          <div className={styles.choices} role="group" aria-label={t('Where “{task}” goes', { task: title })}>
            {option('next', past ? t('Today') : t('Tomorrow'), past ? today : addDays(today, 1))}
            {option('later', laterDay ? dateShown(dateRun(laterDay)!, now) : t('Another day'), undefined, anchor)}
            {option('list', t('Back to its list'))}
            {option('dropped', t(KIND_NAMES.dropped))}
          </div>
          {picker}
        </OutlinedBox>
      </li>
    );
  }
  return (
    <li className={styles.reviewRow}>
      <div className={styles.reviewTask}>
        <span className="t-body">{task.title || t('Untitled task')}</span>
        {task.deferrals > 0 ? <span className="t-meta">{t('Put off {times}', { times: plural(task.deferrals, 'time') })}</span> : null}
      </div>
      <div className={styles.choices} role="group" aria-label={t('Where “{task}” goes', { task: task.title || t('Untitled task') })}>
        {option('done', t(KIND_NAMES.done))}
        {option('next', past ? t('Today') : t('Tomorrow'), past ? today : addDays(today, 1))}
        {/* Another day: a calendar until one is picked, then that day. */}
        {option('later', laterDay ? dateShown(dateRun(laterDay)!, now) : t('Another day'), undefined, anchor, !laterDay)}
        {option('list', t(KIND_NAMES.list))}
        {option('dropped', t(KIND_NAMES.dropped))}
      </div>
      {picker}
    </li>
  );
}

export function Review({ day: asked, closing, onClose }: { day: string | null; closing: boolean; onClose: () => void }) {
  const now = useMinute();
  const today = todayOf(now);
  const day = asked && asked < today ? asked : today;
  const past = day < today;
  const tasksById = useTasksStore(state => state.tasks);
  const kept = useTasksStore(state => state.days[taskDayId(day)]);
  const all = useMemo(() => Object.values(tasksById), [tasksById]);
  // What the day held when the review opened: rows do not vanish as they are decided.
  const [rows] = useState(() => {
    const ofDay = past ? all.filter(task => isLeftover(task, today) && task.planned === day) : all.filter(task => inDay(task, day, doneOn(task, day, dayOf)));
    return ofDay;
  });
  const open = rows.filter(task => !doneOn(task, day, dayOf) && !task.done);
  const done = rows.length - open.length;
  const [choices, setChoices] = useState<ReadonlyMap<string, ReviewChoice>>(new Map());
  const [note, setNote] = useState(() => kept?.note ?? '');
  const narrow = useNarrow();

  const choose = (task: string, choice: ReviewChoice | null): void =>
    setChoices(current => {
      const next = new Map(current);
      if (choice) next.set(task, choice);
      else next.delete(task);
      return next;
    });
  const allNext = (): void => setChoices(new Map(open.map(task => [task.id, { task: task.id, kind: 'moved', to: past ? today : addDays(today, 1) } as ReviewChoice])));
  const close = (): void => {
    const undo = decideDay(day, [...choices.values()], { close: true, note: note.trim() === (kept?.note ?? '') ? undefined : note.trim() });
    onClose();
    showUndo(past ? t('Day decided') : t('Day closed: see you tomorrow'), undo);
  };

  return (
    <Layer open={!closing} onDismiss={onClose} routed label={t('Look back on the day')} kind="side">
      <DialogFrame
        title={past ? t('Decide what was left') : t('Look back on the day')}
        onClose={onClose}
        kind="list"
        page
        className={styles.form}
        foot={
          <>
            {open.length > 1 && !narrow ? (
              <Button kind="text" icon="arrowRight" className={styles.footStart} onClick={allNext}>
                {past ? t('All to today') : t('All to tomorrow')}
              </Button>
            ) : null}
            <Button kind="text" onClick={onClose}>
              {narrow ? t('Later') : t('Cancel')}
            </Button>
            <Button icon="moon" onClick={close}>
              {past ? t('Done deciding') : t('Close the day')}
            </Button>
          </>
        }
      >
        {narrow ? (
          // The phone's head: how the day went in display, then « Tout à demain » under it.
          <div className={styles.reviewHead}>
            <p className={`${styles.reviewSummary} t-display`}>{rows.length > 0 ? dayProgress(done, rows.length) : t('Nothing was planned')}</p>
            {open.length === 0 ? <p className={`${styles.reviewSummary} ${styles.lead} t-body`}>{t('Nothing left to decide. Well done.')}</p> : null}
          </div>
        ) : null}
        {narrow && open.length > 1 ? (
          <div className={styles.reviewAll}>
            <Button kind="tonal" icon="arrowRight" onClick={allNext}>
              {past ? t('All to today') : t('All to tomorrow')}
            </Button>
          </div>
        ) : null}
        {narrow && open.length > 0 ? (
          <ul className={styles.reviewCards}>
            {open.map(task => (
              <ChoiceRow key={task.id} task={task} choice={choices.get(task.id) ?? null} past={past} today={today} now={now} onChoose={choice => choose(task.id, choice)} />
            ))}
          </ul>
        ) : null}
        {narrow ? null : <p className={`${styles.reviewSummary} t-title`}>{rows.length === 0 ? t('Nothing was planned.') : open.length === 0 ? t('All {count} done. Well done.', { count: done }) : t('{done} of {total} done', { done, total: rows.length })}</p>}
        {narrow ? null : open.length > 0 ? (
          <>
            <ul className={styles.reviewRows}>
              {open.map(task => (
                <ChoiceRow key={task.id} task={task} choice={choices.get(task.id) ?? null} past={past} today={today} now={now} onChoose={choice => choose(task.id, choice)} />
              ))}
            </ul>
          </>
        ) : rows.length > 0 ? (
          <EmptyLine glyph="check" text={t('Nothing left to decide.')} />
        ) : null}
        {!past ? <TextField label={t('A word on the day')} multiline value={note} onChange={setNote} maxLength={DAY_LIMITS.note} /> : null}
      </DialogFrame>
    </Layer>
  );
}
