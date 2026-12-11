/**
 * A task's form, over the page it was opened from (a sheet on a phone-sized window), the same for a
 * new task (« Nouvelle tâche », filled in from a link: Carnet's « Ajouter à Tasks ») and one that
 * exists: its title and details; « Ma journée »; its day and time (the time rings on the phones); its
 * rhythm (none, every day, week, month or year, some time after it was last done, whenever it is
 * needed, or one of its own); its list; its star; its subtasks; the note it came from; for a task
 * that comes back, the days it was done. Nothing is saved before « Enregistrer »; leaving with
 * changes asks first.
 */
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react';

import { APPS } from '@unlease/core/apps';
import { t, tx } from '@unlease/core/i18n';
import { dateShown } from '@unlease/core/services/dates';
import { isBlank } from '@unlease/core/services/formChecks';
import { formatIsoDay } from '@unlease/core/services/format';
import { dateRun } from '@unlease/core/services/richText';
import { REPEAT_UNITS, TASK_LIMITS, DEFAULT_LIST_ID, type Repeat, type RepeatUnit, type Task } from '@unlease/tasks/models/task';
import { HALF_HOURS, todayOf, weekdayOf } from '@unlease/tasks/services/days';
import { readPrefill } from '@unlease/tasks/services/fromNote';
import { childrenByParent, listsInOrder, listTitle } from '@unlease/tasks/services/lists';
import { lastDoneWords, repeatWords } from '@unlease/tasks/services/repeat';

import { useMinute } from '@shared/app/hooks/useMinute';
import { suitePlace } from '@shared/app/suitePlaces';
import { showSnack, showUndo } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { Checkbox, SwitchMark } from '@shared/ui/components/Checkbox';
import { DialogFrame } from '@shared/ui/components/Dialog';
import { FormMessage } from '@shared/ui/components/FormMessage';
import { Icon } from '@shared/ui/components/Icon';
import { IconButton } from '@shared/ui/components/IconButton';
import { Layer } from '@shared/ui/components/Layer';
import { Segmented } from '@shared/ui/components/Segmented';
import { SelectField } from '@shared/ui/components/SelectField';
import { TextField } from '@shared/ui/components/TextField';
import { useForm } from '@shared/ui/components/useForm';
import { useUnsaved } from '@shared/ui/components/useUnsaved';
import { WeekdayToggles } from '@shared/ui/components/WeekdayToggles';
import { navigate, useLocation } from '@shared/ui/router';
import { addTask, moveTask, saveTask, saveTaskNotes, toggleDone, trash } from '../../app/store/actions';
import { useTasksStore } from '../../app/store/library';
import { DayPicker } from './DayPicker';
import { useNarrow } from './narrow';
import { openTask } from './open';
import styles from '../tasks.module.css';

type RepeatChoice = 'none' | 'day' | 'week' | 'month' | 'year' | 'after' | 'free' | 'custom';

const REPEAT_CHOICES: readonly { readonly value: RepeatChoice; readonly label: string }[] = [
  { value: 'none', label: tx('Does not repeat') },
  { value: 'day', label: tx('Every day') },
  { value: 'week', label: tx('Every week') },
  { value: 'month', label: tx('Every month') },
  { value: 'year', label: tx('Every year') },
  { value: 'after', label: tx('Some days after it was done') },
  { value: 'free', label: tx('Whenever needed') },
  { value: 'custom', label: tx('Custom…') },
];

const UNIT_NAMES: Readonly<Record<RepeatUnit, string>> = { day: tx('days'), week: tx('weeks'), month: tx('months'), year: tx('years') };

function choiceOf(repeat: Repeat | null): RepeatChoice {
  if (!repeat) return 'none';
  if (repeat.mode === 'free') return 'free';
  if (repeat.mode === 'after') return repeat.unit === 'day' ? 'after' : 'custom';
  if (repeat.every === 1 && (repeat.unit !== 'week' || repeat.days.length <= 1)) return repeat.unit;
  return 'custom';
}

function repeatFor(choice: RepeatChoice, current: Repeat | null, weekday: number): Repeat | null {
  switch (choice) {
    case 'none':
      return null;
    case 'day':
    case 'month':
    case 'year':
      return { mode: 'schedule', every: 1, unit: choice, days: [] };
    case 'week':
      return { mode: 'schedule', every: 1, unit: 'week', days: [weekday] };
    case 'after':
      return { mode: 'after', every: current?.mode === 'after' ? current.every : 7, unit: 'day', days: [] };
    case 'free':
      return { mode: 'free', every: 1, unit: 'day', days: [] };
    default:
      return current && current.mode !== 'free' ? current : { mode: 'schedule', every: 2, unit: 'week', days: [weekday] };
  }
}

interface Draft {
  readonly title: string;
  readonly notes: string;
  readonly listId: string;
  readonly due: string | null;
  readonly time: string | null;
  readonly repeat: Repeat | null;
  readonly starred: boolean;
  /** Planned for today (another day stays as it was). */
  readonly today: boolean;
}

function SwitchRow({ icon, title, meta, on, onChange }: { icon: 'sun' | 'star'; title: string; meta?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={styles.toggle} onClick={() => onChange(!on)}>
      <Icon name={icon} size={24} />
      <span className={styles.toggleText}>
        <span className="t-body">{title}</span>
        {meta ? <span className="t-meta">{meta}</span> : null}
      </span>
      <SwitchMark checked={on} />
    </button>
  );
}

/** A task's subtasks: tick, open, add. */
function Subtasks({ task }: { task: Task }) {
  const tasks = useTasksStore(state => state.tasks);
  const children = useMemo(() => childrenByParent(Object.values(tasks)).get(task.id) ?? [], [tasks, task.id]);
  const [typed, setTyped] = useState('');
  const add = (): void => {
    if (isBlank(typed)) return;
    addTask({ title: typed, listId: task.listId, parentId: task.id });
    setTyped('');
  };
  return (
    <section className={styles.subtasks} aria-label={t('Subtasks')}>
      <p className="t-meta-strong">{t('Subtasks')}</p>
      {children.length > 0 ? (
        <ul className={styles.subtaskList}>
          {children.map(child => (
            <li key={child.id} className={styles.subtask} data-done={child.done || undefined}>
              <Checkbox checked={child.done} recede onToggle={() => toggleDone(child.id)} label={child.title || t('Untitled task')} />
              <button type="button" className={`${styles.subtaskTitle} t-body`} onClick={() => openTask(child.id)}>
                {child.title || t('Untitled task')}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <label className={styles.subtaskAdd}>
        <Icon name="plus" size={20} />
        <input
          className="t-body"
          value={typed}
          placeholder={t('Add a subtask')}
          aria-label={t('Add a subtask')}
          maxLength={TASK_LIMITS.title}
          onChange={event => setTyped(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              add();
            }
          }}
        />
      </label>
    </section>
  );
}

export function TaskEditor({ id, closing, under, onClose }: { id: string | null; closing: boolean; under: string; onClose: () => void }) {
  const titleId = useId();
  // Under 720px, the phone's form: « Dans ma journée » first, the star after the list, « Mettre à la corbeille » at the form's end.
  const narrow = useNarrow();
  const now = useMinute();
  const today = todayOf(now);
  const { search } = useLocation();
  const task = useTasksStore(state => (id ? state.tasks[id] : undefined));
  const lists = useTasksStore(state => state.lists);
  const ordered = useMemo(() => listsInOrder(Object.values(lists)), [lists]);
  const [prefill] = useState(() => {
    const query = new URLSearchParams(search);
    return { ...readPrefill(search), listId: query.get('list'), today: query.get('today') === '1' };
  });
  const [initial] = useState<Draft>(() =>
    task
      ? { title: task.title, notes: task.notes, listId: task.listId, due: task.due, time: task.time, repeat: task.repeat, starred: task.starred, today: task.planned === today }
      : {
          title: prefill.title,
          notes: prefill.notes,
          listId: prefill.listId && ordered.some(list => list.id === prefill.listId) ? prefill.listId : DEFAULT_LIST_ID,
          due: null,
          time: null,
          repeat: null,
          starred: false,
          today: prefill.today,
        },
  );
  const [draft, setDraft] = useState(initial);
  const set = (patch: Partial<Draft>): void => setDraft(current => ({ ...current, ...patch }));
  const [picking, setPicking] = useState(false);
  const dayAnchor = useRef<HTMLButtonElement>(null);
  const [notesSince] = useState<string | null>(() => (task ? task.notes : null));
  const form = useForm({ title: isBlank(draft.title) ? t('Give the task a title.') : null });
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const unsaved = useUnsaved(dirty && !closing, { page: under });
  const cancel = unsaved.guard(onClose);
  const gone = id !== null && (!task || task.deletedAt !== null) && !closing;
  const weekday = weekdayOf(draft.due ?? today);
  const choice = choiceOf(draft.repeat);

  const save = (): void => {
    unsaved.saved();
    if (task) {
      saveTask(task.id, { title: draft.title, due: draft.due, time: draft.due ? draft.time : null, repeat: draft.repeat, starred: draft.starred, planned: draft.today ? today : task.planned === today ? null : task.planned });
      if (draft.notes !== initial.notes) saveTaskNotes(task.id, notesSince, draft.notes);
      if (draft.listId !== task.listId) moveTask(task.id, draft.listId);
      onClose();
      return;
    }
    const due = draft.repeat?.mode === 'schedule' && !draft.due ? today : draft.due;
    addTask({ title: draft.title, notes: draft.notes, listId: draft.listId, due, time: due ? draft.time : null, repeat: draft.repeat, starred: draft.starred, planned: draft.today ? today : null, refType: prefill.refType, refId: prefill.refId });
    onClose();
    showSnack(draft.today ? t('Task added to my day') : t('Task added'), undefined, { tone: 'success' });
  };

  const bin = (): void => {
    if (!task) return;
    const undo = trash(task.id);
    unsaved.saved();
    onClose();
    showUndo(t('Task moved to the bin'), undo);
  };

  // ⌘/Ctrl+Entrée and ⌘/Ctrl+S save from anywhere in the form.
  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (closing || !(event.metaKey || event.ctrlKey) || event.altKey || !(event.key === 'Enter' || event.key.toLowerCase() === 's')) return;
    event.preventDefault();
    void form.submit(save);
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent): void => onShortcut(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  if (gone) {
    return (
      <Layer open={!closing} onDismiss={onClose} label={t('Task not found')} routed>
        <DialogFrame title={t('Task not found')} onClose={onClose} foot={<Button onClick={onClose}>{t('Close')}</Button>}>
          <p className="t-body">{t('This task was deleted, or has not reached this device yet.')}</p>
        </DialogFrame>
      </Layer>
    );
  }

  const dayRun = draft.due ? dateRun(draft.due, draft.time) : null;
  const ref = task ? { type: task.refType, id: task.refId } : { type: prefill.refType, id: prefill.refId };
  const refPlace = ref.type && ref.id ? suitePlace(ref.type, ref.id) : null;
  const parent = useTasksStore.getState().tasks[task?.parentId ?? ''];
  const refRow =
    refPlace && ref.type === 'note' ? (
      <button type="button" className={`${styles.refRow} t-body`} onClick={() => navigate(refPlace)}>
        <Icon name="note" size={20} />
        <span className={styles.toggleText}>
          <span>{t('From a note in {app}', { app: APPS.notes.name })}</span>
          <span className="t-meta">{t('Open the note')}</span>
        </span>
        <Icon name="external" size={18} />
      </button>
    ) : null;
  return (
    <>
      <Layer open={!closing} onDismiss={cancel} routed labelledBy={titleId} kind="side">
        <DialogFrame
          title={task ? t('Task') : t('New task')}
          titleId={titleId}
          onClose={cancel}
          page
          className={styles.form}
          onSubmit={form.onSubmit(save)}
          foot={
            <>
              {task && !narrow ? (
                <Button kind="dangerText" icon="trash" className={styles.footStart} onClick={bin}>
                  {t('Move to bin')}
                </Button>
              ) : null}
              <FormMessage form={form} />
              <Button kind="text" onClick={cancel}>
                {t('Cancel')}
              </Button>
              <Button type="submit" icon={task ? 'check' : 'plus'} busy={form.busy}>
                {task ? t('Save') : t('Add')}
              </Button>
            </>
          }
        >
          {parent ? (
            <button type="button" className={`${styles.parentLink} t-meta`} onClick={() => openTask(parent.id)}>
              <Icon name="outdent" size={16} />
              {t('Subtask of “{task}”', { task: parent.title || t('Untitled task') })}
            </button>
          ) : null}
          <TextField label={t('Title')} kind="text" field={form.field('title')} value={draft.title} onChange={title => set({ title })} maxLength={TASK_LIMITS.title} autoFocus={!task} enterKeyHint="done" />
          <TextField label={t('Details')} optional multiline value={draft.notes} onChange={notes => set({ notes })} maxLength={TASK_LIMITS.notes} />
          <div className={styles.toggles}>
            {narrow ? (
              <SwitchRow icon="sun" title={t('In my day')} meta={t('Planned for today, beside what falls on it.')} on={draft.today} onChange={on => set({ today: on })} />
            ) : (
              <SwitchRow
                icon="sun"
                title={t('My day')}
                meta={draft.today ? t('Planned for today') : task?.planned && task.planned > today ? t('Planned for {day}', { day: dateShown(dateRun(task.planned)!, now).toLowerCase() }) : t('Not planned for today')}
                on={draft.today}
                onChange={on => set({ today: on })}
              />
            )}
            {narrow ? null : <SwitchRow icon="star" title={t('Starred')} meta={draft.starred ? t('In “Starred”, with the other starred tasks') : t('Not starred')} on={draft.starred} onChange={starred => set({ starred })} />}
          </div>
          <div className={styles.whenRow}>
            <div className={styles.whenField}>
              <span className="t-meta-strong" id={`${titleId}-date`}>
                {t('Date')}
              </span>
              <div className={styles.dayField}>
                <button ref={dayAnchor} type="button" className={`${styles.dayButton} t-body`} aria-haspopup="dialog" aria-expanded={picking} aria-labelledby={`${titleId}-date ${titleId}-day`} onClick={() => setPicking(true)}>
                  <Icon name="calendar" size={20} />
                  <span id={`${titleId}-day`}>{dayRun ? dateShown(dateRun(draft.due!)!, now) : t('No date')}</span>
                </button>
                {draft.due ? <IconButton icon="close" label={t('Remove the date')} compact className={styles.dayClear} onClick={() => set({ due: null, time: null })} /> : null}
              </div>
            </div>
            {draft.due ? (
              <SelectField<string>
                label={t('Time')}
                value={draft.time ?? ''}
                options={[{ value: '', label: t('All day') }, ...HALF_HOURS.map(hour => ({ value: hour, label: hour }))]}
                onChange={time => set({ time: time || null })}
                icon="clock"
                className={styles.timeField}
              />
            ) : null}
          </div>
          {draft.due && draft.time ? <p className={`${styles.fieldHelp} t-meta`}>{t('Rings on your phones at {time} that day.', { time: draft.time })}</p> : null}
          <DayPicker open={picking} anchor={dayAnchor} day={draft.due} today={today} now={now} none label={t('Date')} onDismiss={() => setPicking(false)} onPick={day => {
            setPicking(false);
            set(day ? { due: day } : { due: null, time: null });
          }} />
          <SelectField<RepeatChoice>
            label={t('Repeat')}
            value={choice}
            options={REPEAT_CHOICES.map(each => ({ value: each.value, label: t(each.label) }))}
            shown={draft.repeat ? repeatWords(draft.repeat) : t('Does not repeat')}
            icon="refresh"
            onChange={next => set({ repeat: repeatFor(next, draft.repeat, weekday) })}
            help={
              draft.repeat?.mode === 'after'
                ? t('Ticked, it stays: it comes back this long after the last time it was done, done early or late.')
                : draft.repeat?.mode === 'free'
                  ? t('Ticked, it stays in its list, saying when it was last done: pick it for a day whenever it is needed.')
                  : draft.repeat
                    ? t('Ticked, it moves to its next day.')
                    : undefined
            }
          />
          {draft.repeat && (choice === 'custom' || choice === 'after') ? <RepeatDetails repeat={draft.repeat} weekday={weekday} onChange={repeat => set({ repeat })} /> : null}
          <SelectField<string> label={t('List')} value={draft.listId} options={ordered.map(list => ({ value: list.id, label: listTitle(list) }))} onChange={listId => set({ listId })} icon="list" />
          {narrow ? (
            <div className={styles.toggles}>
              <SwitchRow icon="star" title={t('Starred')} on={draft.starred} onChange={starred => set({ starred })} />
            </div>
          ) : null}
          {task && task.parentId === null ? <Subtasks task={task} /> : null}
          {narrow ? refRow : null}
          {task?.repeat && task.doneDays.length > 0 ? (
            <section className={styles.doneLog} aria-label={t('Days done')}>
              <p className="t-meta-strong">{t('{done} · {count} times so far', { done: lastDoneWords(task, today), count: task.doneDays.length })}</p>
              <p className="t-meta">{[...task.doneDays].reverse().slice(0, 8).map(day => formatIsoDay(day)).join(' · ')}</p>
            </section>
          ) : null}
          {narrow ? null : refRow}
          {task && narrow ? (
            <div>
              <Button kind="dangerText" icon="trash" onClick={bin}>
                {t('Move to bin')}
              </Button>
            </div>
          ) : null}
        </DialogFrame>
      </Layer>
      {unsaved.dialog}
    </>
  );
}

/** A rhythm of its own: how (from its date, after the last time), every how many of which unit, which weekdays. */
function RepeatDetails({ repeat, weekday, onChange }: { repeat: Repeat; weekday: number; onChange: (repeat: Repeat) => void }) {
  const [every, setEvery] = useState(String(repeat.every));
  return (
    <div className={styles.repeatDetails}>
      <Segmented<'schedule' | 'after'>
        label={t('Counted from')}
        options={[
          { value: 'schedule', label: t('Its date') },
          { value: 'after', label: t('The last time done') },
        ]}
        value={repeat.mode === 'after' ? 'after' : 'schedule'}
        onChange={mode => onChange({ ...repeat, mode, days: mode === 'schedule' && repeat.unit === 'week' ? (repeat.days.length > 0 ? repeat.days : [weekday]) : [] })}
      />
      <div className={styles.everyRow}>
        <TextField
          label={t('Every')}
          kind="number"
          inputMode="numeric"
          value={every}
          onChange={text => {
            const digits = text.replace(/\D/g, '').slice(0, 3);
            setEvery(digits);
            const count = Number(digits);
            if (count >= 1) onChange({ ...repeat, every: count });
          }}
          className={styles.everyField}
        />
        <SelectField<RepeatUnit>
          label={t('Unit')}
          value={repeat.unit}
          options={REPEAT_UNITS.map(unit => ({ value: unit, label: t(UNIT_NAMES[unit]) }))}
          onChange={unit => onChange({ ...repeat, unit, days: unit === 'week' && repeat.mode === 'schedule' ? [weekday] : [] })}
        />
      </div>
      {repeat.mode === 'schedule' && repeat.unit === 'week' ? <WeekdayToggles label={t('On')} days={repeat.days} weekStart={1} onChange={days => onChange({ ...repeat, days: days.length > 0 ? [...days].sort((a, b) => a - b) : [weekday] })} /> : null}
    </div>
  );
}
