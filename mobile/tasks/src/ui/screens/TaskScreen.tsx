/**
 * A task's form on the phone, a full-screen dialog (× at the top bar's start, « Enregistrer » at its
 * foot), for a new task or one already there (Google Tasks' detail): its title and details, « Ma
 * journée », its day and time (which ring here), how it comes back (on a calendar's rhythm, some time
 * after the last time, or whenever needed), its list, its star; then, once it exists, its subtasks
 * (added and ticked at once), the note of Carnet it came from, the days it was done, and the bin.
 * A link can fill it in (Carnet's « Ajouter à Tasks »): nothing is saved before « Enregistrer ».
 * Leaving with changes asks first. A task of a list someone shares to view is read here: its fields
 * and its subtasks' boxes do nothing, and it has no « Enregistrer », no new subtask and no bin.
 */
import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, View } from 'react-native';

import { APPS } from '@unlease/core/apps';
import { t, tx } from '@unlease/core/i18n';
import { plural } from '@unlease/core/services/format';
import { DEFAULT_LIST_ID, REPEAT_UNITS, TASK_LIMITS, type Day, type Repeat, type RepeatUnit } from '@unlease/tasks/models/task';
import { HALF_HOURS, todayOf, weekdayOf } from '@unlease/tasks/services/days';
import { readPrefill } from '@unlease/tasks/services/fromNote';
import { childrenByParent, listsInOrder, listTitle } from '@unlease/tasks/services/lists';
import { repeatWords } from '@unlease/tasks/services/repeat';
import { addTask, moveTask, saveNotes, saveTask, toggleDone, trash } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { useViewedLists } from '@app/viewing';
import { notesPlace, openInApp } from '@shared/app/openApp';
import { useShareFor } from '@shared/app/sharing';
import { showSnack } from '@shared/app/store/uiStore';
import { AppText, Button, Checkbox, EdgeScrollView, FormFoot, Ground, Icon, ListRow, NewItemField, PickerField, Segmented, Sheet, SheetScroll, TextField, TopBar, useUnsaved, WeekdayToggles } from '@shared/ui/components';
import { SwitchRow } from '@shared/ui/features/appearance/SwitchRow';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import { DaySheet } from '../features/DaySheet';
import { showUndo } from '../features/TaskRow';
import { dayName } from '../features/words';
import type { ScreenProps } from '../navigation/types';

interface Draft {
  readonly title: string;
  readonly notes: string;
  readonly listId: string;
  readonly due: Day | null;
  readonly time: string | null;
  readonly repeat: Repeat | null;
  readonly starred: boolean;
  readonly today: boolean;
}

type Preset = 'none' | 'day' | 'week' | 'month' | 'year' | 'after' | 'free';

// Short: four segments share a phone's width (« semaines » would be cut).
const UNIT_NAMES: Readonly<Record<RepeatUnit, string>> = { day: tx('days'), week: tx('weeks [short]'), month: tx('months'), year: tx('years') };

/** The query a link handed (`title`, `notes`, `ref`), as the package reads one. */
const queryOf = (params: Record<string, string | undefined>): string =>
  ['title', 'notes', 'ref']
    .filter(key => params[key])
    .map(key => `${key}=${encodeURIComponent(params[key]!)}`)
    .join('&');

export function TaskScreen({ navigation, route }: ScreenProps<'Task'>) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const params = useMemo(() => route.params ?? {}, [route.params]);
  const id = params.id ?? null;
  const task = useLibraryStore(s => (id ? s.tasks[id] : undefined));
  const lists = useLibraryStore(s => s.lists);
  const tasks = useLibraryStore(s => s.tasks);
  const now = Date.now();
  const today = todayOf(now);
  const prefill = useMemo(() => readPrefill(queryOf(params as Record<string, string | undefined>)), [params]);
  // The lists someone shares to view take nothing from this person: no new task, none moved in.
  const viewedLists = useViewedLists();
  const [initial] = useState<Draft>(() => {
    if (task) return { title: task.title, notes: task.notes, listId: task.listId, due: task.due, time: task.time, repeat: task.repeat, starred: task.starred, today: task.planned === today };
    const asked = params.listId ?? (params.parentId ? (tasks[params.parentId]?.listId ?? DEFAULT_LIST_ID) : DEFAULT_LIST_ID);
    return { title: prefill.title, notes: prefill.notes, listId: viewedLists.has(asked) ? DEFAULT_LIST_ID : asked, due: null, time: null, repeat: null, starred: false, today: params.today === today };
  });
  // A task of such a list is read, never changed: who shares it is said once, over its fields.
  const viewing = task !== undefined && viewedLists.has(task.listId);
  const share = useShareFor(viewing && task ? { type: 'taskList', id: task.listId } : null);
  const [draft, setDraft] = useState(initial);
  const [sheet, setSheet] = useState<'day' | 'time' | 'repeat' | 'list' | null>(null);
  const [sent, setSent] = useState(false);
  const [newChild, setNewChild] = useState('');
  const set = (patch: Partial<Draft>): void => setDraft(current => ({ ...current, ...patch }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const unsaved = useUnsaved(dirty);
  const close = (): void => navigation.goBack();
  const titleProblem = draft.title.trim() ? null : t('Give the task a title.');
  const children = useMemo(() => (task ? (childrenByParent(Object.values(tasks)).get(task.id) ?? []) : []), [tasks, task]);
  const ordered = useMemo(() => listsInOrder(Object.values(lists)).filter(list => !viewedLists.has(list.id)), [lists, viewedLists]);
  const listName = (listId: string): string => listTitle(lists[listId] ?? { id: listId, title: '' });

  if (id && (!task || task.deletedAt !== null)) {
    return (
      <View style={styles.screen}>
        <Ground />
        <TopBar title={t('Task not found')} onBack={close} closes />
        <AppText variant="body" style={styles.gone}>
          {t('This task was deleted, or has not reached this device yet.')}
        </AppText>
      </View>
    );
  }

  const save = (): void => {
    setSent(true);
    if (titleProblem) return;
    unsaved.saved();
    const planned = draft.today ? today : task && task.planned !== today ? task.planned : null;
    if (task) {
      saveTask(task.id, { title: draft.title, due: draft.due, time: draft.time, repeat: draft.repeat, starred: draft.starred, planned });
      if (draft.notes !== task.notes) saveNotes(task.id, initial.notes, draft.notes);
      if (draft.listId !== task.listId) moveTask(task.id, draft.listId);
      navigation.goBack();
    } else {
      addTask({ title: draft.title, notes: draft.notes, listId: draft.listId, parentId: params.parentId ?? null, due: draft.due, time: draft.time, repeat: draft.repeat, starred: draft.starred, planned: draft.today ? today : null, refType: prefill.refType, refId: prefill.refId });
      navigation.goBack();
      showSnack(draft.today ? t('Task added to your day') : t('Task added to {list}', { list: listName(draft.listId) }), undefined, { tone: 'success' });
    }
  };

  const preset = (choice: Preset): void => {
    const weekday = weekdayOf(draft.due ?? today);
    const rhythm: Readonly<Record<Preset, Repeat | null>> = {
      none: null,
      day: { mode: 'schedule', every: 1, unit: 'day', days: [] },
      week: { mode: 'schedule', every: 1, unit: 'week', days: [weekday] },
      month: { mode: 'schedule', every: 1, unit: 'month', days: [] },
      year: { mode: 'schedule', every: 1, unit: 'year', days: [] },
      after: { mode: 'after', every: 7, unit: 'day', days: [] },
      free: { mode: 'free', every: 1, unit: 'day', days: [] },
    };
    const repeat = rhythm[choice];
    // A calendar's rhythm counts from a day: today's, unless it has one.
    set({ repeat, ...(repeat?.mode === 'schedule' && !draft.due ? { due: today } : {}) });
    setSheet(null);
  };
  const setRhythm = (patch: Partial<Repeat>): void => {
    if (!draft.repeat) return;
    const next = { ...draft.repeat, ...patch };
    set({ repeat: { ...next, days: next.mode === 'schedule' && next.unit === 'week' ? (next.days.length > 0 ? next.days : [weekdayOf(draft.due ?? today)]) : [] } });
  };

  const repeatShown = draft.repeat ? repeatWords(draft.repeat) : t('Does not repeat');
  const presets: { value: Preset; label: string }[] = [
    { value: 'none', label: t('Does not repeat') },
    { value: 'day', label: t('Every day') },
    { value: 'week', label: t('Every week') },
    { value: 'month', label: t('Every month') },
    { value: 'year', label: t('Every year') },
    { value: 'after', label: t('Some days after the last time') },
    { value: 'free', label: t('Whenever needed') },
  ];
  const doneDays = task?.repeat ? [...task.doneDays].reverse() : [];
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={task ? t('Task') : t('New task')} onBack={unsaved.guard(close)} closes />
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <EdgeScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {viewing && share ? (
            <AppText variant="meta" color={theme.color.inkMuted}>
              {t('{owner} shares this list with you: you can view it.', { owner: share.owner.name })}
            </AppText>
          ) : null}
          <TextField label={t('Title')} value={draft.title} onChangeText={title => set({ title })} maxLength={TASK_LIMITS.title} autoFocus={!task && !prefill.title} error={sent ? titleProblem : null} editable={!viewing} />
          {/* Nothing to read in details left empty by its owner. */}
          {viewing && !draft.notes ? null : <TextField label={t('Details')} optional={!viewing} multiline value={draft.notes} onChangeText={notes => set({ notes })} maxLength={TASK_LIMITS.notes} editable={!viewing} />}
          <SwitchRow icon="sun" title={t('In my day')} supporting={t('Planned for today, beside what falls on it.')} value={draft.today} onChange={on => set({ today: on })} disabled={viewing} />
          <PickerField label={t('Date')} icon="calendar" value={draft.due ? dayName(draft.due, now) : null} placeholder={t('No date')} onPress={() => setSheet('day')} optional={!viewing} disabled={viewing} />
          {draft.due ? <PickerField label={t('Time')} icon="bell" value={draft.time} placeholder={t('All day: nothing rings')} onPress={() => setSheet('time')} optional={!viewing} disabled={viewing} help={draft.time ? t('It rings on your phones at this time.') : undefined} /> : null}
          <PickerField label={t('Repeat')} icon="refresh" value={repeatShown} onPress={() => setSheet('repeat')} disabled={viewing} />
          {/* Its rhythm's controls are its owner's: « Répéter » says it in words. */}
          {draft.repeat && draft.repeat.mode !== 'free' && !viewing ? (
            <View style={styles.rhythm}>
              <Segmented
                label={t('Counted')}
                options={[
                  { value: 'schedule', label: t('From its date') },
                  { value: 'after', label: t('After the last time') },
                ]}
                value={draft.repeat.mode}
                onChange={mode => setRhythm({ mode })}
              />
              <View style={styles.every}>
                <TextField
                  label={t('Every')}
                  value={String(draft.repeat.every)}
                  onChangeText={text => {
                    const every = Number(text.replace(/\D/g, ''));
                    if (every >= 1 && every <= 999) setRhythm({ every });
                  }}
                  keyboardType="number-pad"
                  style={styles.everyField}
                />
                <View style={styles.grow}>
                  <Segmented label={t('Unit')} options={REPEAT_UNITS.map(unit => ({ value: unit, label: t(UNIT_NAMES[unit]) }))} value={draft.repeat.unit} onChange={unit => setRhythm({ unit })} />
                </View>
              </View>
              {draft.repeat.mode === 'schedule' && draft.repeat.unit === 'week' ? <WeekdayToggles label={t('On')} days={draft.repeat.days} weekStart={1} onChange={days => setRhythm({ days })} /> : null}
              <AppText variant="meta" color={theme.color.inkMuted}>
                {draft.repeat.mode === 'after' ? t('Done early or late, the next time counts from the day it was done: right for chores.') : t('Done, it moves to its next day; missed days are skipped.')}
              </AppText>
            </View>
          ) : null}
          <PickerField label={t('List')} icon="list" value={listName(draft.listId)} onPress={() => setSheet('list')} disabled={viewing} />
          <SwitchRow icon="star" title={t('Starred')} value={draft.starred} onChange={starred => set({ starred })} disabled={viewing} />

          {task && task.parentId === null && !(viewing && children.length === 0) ? (
            <View style={styles.section}>
              <AppText variant="section">{t('Subtasks')}</AppText>
              {children.map(child => (
                <View key={child.id} style={styles.child}>
                  <Checkbox checked={child.done} disabled={viewing} onToggle={() => toggleDone(child.id)} label={child.title || t('Untitled task')} recede />
                  <AppText variant="body" color={child.done ? theme.color.inkMuted : theme.color.ink} style={styles.grow} onPress={() => navigation.push('Task', { id: child.id })}>
                    {child.title || t('Untitled task')}
                  </AppText>
                </View>
              ))}
              {viewing ? null : (
              <NewItemField
                value={newChild}
                onChangeText={setNewChild}
                onSubmit={() => {
                  if (!newChild.trim()) return;
                  addTask({ title: newChild, listId: task.listId, parentId: task.id });
                  setNewChild('');
                }}
                placeholder={t('Add a subtask')}
                accessibilityLabel={t('Add a subtask')}
                submitLabel={t('Add')}
                maxLength={TASK_LIMITS.title}
                keepKeyboard
              />
              )}
            </View>
          ) : null}
          {(task?.refType ?? prefill.refType) === 'note' && (task?.refId ?? prefill.refId) ? (
            <ListRow icon="note" title={t('From a note of {app}', { app: APPS.notes.name })} supporting={t('Open it in {app}', { app: APPS.notes.name })} onPress={() => void openInApp('notes', notesPlace('note', (task?.refId ?? prefill.refId)!))} />
          ) : null}
          {doneDays.length > 0 ? (
            <View style={styles.section}>
              <AppText variant="section">{t('Done {times}', { times: plural(doneDays.length, 'time') })}</AppText>
              <AppText variant="meta" color={theme.color.inkMuted}>
                {doneDays
                  .slice(0, 12)
                  .map(day => dayName(day, now))
                  .join(' · ')}
              </AppText>
            </View>
          ) : null}
          {task && !viewing ? (
            <Button
              kind="dangerText"
              icon="trash"
              label={t('Move to bin')}
              onPress={() => {
                unsaved.saved();
                const undo = trash(task.id);
                navigation.goBack();
                showUndo(t('Task moved to the bin'), undo);
              }}
            />
          ) : null}
        </EdgeScrollView>
        <FormFoot screen>
          {viewing ? (
            // Nothing to save: the one way on is out.
            <Button label={t('Close')} onPress={close} />
          ) : (
            <>
              <Button kind="text" label={t('Cancel')} onPress={unsaved.guard(close)} />
              <Button icon="check" label={t('Save')} onPress={save} />
            </>
          )}
        </FormFoot>
      </KeyboardAvoidingView>
      <DaySheet
        visible={sheet === 'day'}
        title={t('Date')}
        value={draft.due}
        onDismiss={() => setSheet(null)}
        onPick={due => {
          set({ due });
          setSheet(null);
        }}
        onClear={
          draft.due
            ? () => {
                set({ due: null, time: null });
                setSheet(null);
              }
            : undefined
        }
      />
      <Sheet visible={sheet === 'time'} onDismiss={() => setSheet(null)} title={t('Time')} tall>
        <SheetScroll contentContainerStyle={styles.sheet}>
          {[null, ...HALF_HOURS].map(hour => {
            const on = draft.time === hour;
            return (
              <ListRow
                key={hour ?? 'none'}
                title={hour ?? t('All day')}
                leading={<Icon name={on ? 'check' : 'clock'} size={24} color={on ? theme.color.focus : theme.color.inkMuted} />}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  set({ time: hour });
                  setSheet(null);
                }}
              />
            );
          })}
        </SheetScroll>
      </Sheet>
      <Sheet visible={sheet === 'repeat'} onDismiss={() => setSheet(null)} title={t('Repeat')}>
        <SheetScroll contentContainerStyle={styles.sheet}>
          {presets.map(choice => (
            <ListRow key={choice.value} title={choice.label} icon={choice.value === 'none' ? 'close' : 'refresh'} onPress={() => preset(choice.value)} />
          ))}
        </SheetScroll>
      </Sheet>
      <Sheet visible={sheet === 'list'} onDismiss={() => setSheet(null)} title={t('List')}>
        <SheetScroll contentContainerStyle={styles.sheet}>
          {ordered.map(list => {
            const on = list.id === draft.listId;
            return (
              <ListRow
                key={list.id}
                title={listTitle(list)}
                leading={<Icon name={on ? 'check' : 'list'} size={24} color={on ? theme.color.focus : theme.color.inkMuted} />}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  set({ listId: list.id });
                  setSheet(null);
                }}
              />
            );
          })}
        </SheetScroll>
      </Sheet>
      {unsaved.dialog}
    </View>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    fill: { flex: 1 },
    grow: { flex: 1, minWidth: 0 },
    content: { padding: 16, paddingBottom: 32, gap: 16 },
    gone: { margin: 24 },
    rhythm: { gap: 12, paddingHorizontal: 4 },
    every: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
    everyField: { width: 72 },
    section: { gap: 8, marginTop: 8 },
    child: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
    sheet: { paddingHorizontal: 8, paddingBottom: 24, gap: 4 },
  });
