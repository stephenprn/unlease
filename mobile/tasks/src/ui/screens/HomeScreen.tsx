/**
 * Tasks' home on the phone (the web's twin): the search strip, the places as tabs across the top as
 * Google Tasks has them (« Ma journée », « Suivies », each list, « + Nouvelle liste »), then the place
 * shown.
 * - « Ma journée »: the date, how much of it is done, the morning's invitation to plan it while nothing
 *   is, what was left over from before and waits for a decision, a field adding a task to today (a day
 *   and a time read at its end), its tasks, those done today folded, and « Faire le point ».
 * - « Suivies »: every list's starred tasks.
 * - A list: its menu (rename, sort, delete what is done, delete the list), a field adding on top, its
 *   tasks with their subtasks, those done folded.
 * The capture pebble makes a task where the person is; the drawer lists every place.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import { APP_WORDS } from '@unlease/core/appWords';
import { t, tx } from '@unlease/core/i18n';
import { monthNames, plural, weekdayNames } from '@unlease/core/services/format';
import { searchSummary } from '@unlease/core/services/searchWords';
import { DEFAULT_LIST_ID, TASK_LIMITS, TASK_SORTS, type TaskSort } from '@unlease/tasks/models/task';
import { APP_NAME } from '@unlease/tasks/brand';
import { todayOf, weekdayOf } from '@unlease/tasks/services/days';
import { listsInOrder, listTitle, listView, openCount, starredTasks } from '@unlease/tasks/services/lists';
import { doneOn } from '@unlease/tasks/services/repeat';
import { searchTasks } from '@unlease/tasks/services/search';
import { TASKS_SETTINGS_PLACES } from '@unlease/tasks/services/settingsPlaces';
import { todayView } from '@unlease/tasks/services/today';
import { dayProgress } from '@unlease/tasks/services/words';
import { addList, clearDone, dayOf, giveTaskDay, quickAdd, removeList, renameTaskList, sortTaskList } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { useViewedLists } from '@app/viewing';
import { useMinute } from '@shared/app/hooks/useMinute';
import { selectDrawerOpen, setDrawerOpen, useUiStore } from '@shared/app/store/uiStore';
import { AppText, Button, Dialog, EdgeScrollView, EmptyLine, EmptyState, FAB_CLEARANCE, FabMenu, Ground, Icon, IconButton, ListRow, Menu, NewItemField, Organic, SearchHeader, Sheet, SheetScroll, SyncLine, Tappable, usePullToSync } from '@shared/ui/components';
import { SettingsMatches, settingsScreenOf, type PhoneSettingsPlace } from '@shared/ui/features/settings/SettingsMatches';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import { SHAPES } from '@unlease/design/shapes';
import { useShareFor } from '@shared/app/sharing';
import { SharedFacesButton, useShareAction } from '@shared/ui/features/sharing/ShareSheet';

import { DaySheet } from '../features/DaySheet';
import { ListNameDialog } from '../features/ListDialogs';
import { ReadLine } from '../features/ReadLine';
import { showUndo, TaskRow } from '../features/TaskRow';
import { Drawer, type DrawerPlace } from '../navigation/Drawer';
import type { HomePlace, ScreenProps } from '../navigation/types';

/** Google's « Trier par », named. */
export const SORT_NAMES: Readonly<Record<TaskSort, string>> = { mine: tx('My order'), date: tx('Date'), starred: tx('Starred recently'), title: tx('Title') };

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** « Lundi 7 décembre » (English « Monday 7 December »). */
function longDay(day: string): string {
  const [, month, date] = day.split('-').map(Number);
  return capitalize(`${weekdayNames()[weekdayOf(day)]} ${date} ${monthNames()[month! - 1] ?? ''}`);
}

function Tabs({ shown, onShow, onNewList }: { shown: HomePlace; onShow: (place: HomePlace) => void; onNewList: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const lists = useLibraryStore(s => s.lists);
  const ordered = useMemo(() => listsInOrder(Object.values(lists)), [lists]);
  const places: { place: HomePlace; label: string; icon?: 'sun' | 'star' }[] = [
    { place: 'today', label: t('My day'), icon: 'sun' },
    { place: 'starred', label: t('Starred'), icon: 'star' },
    ...ordered.map(list => ({ place: `list:${list.id}` as HomePlace, label: listTitle(list) })),
  ];
  return (
    <EdgeScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityRole="tablist">
      {places.map(({ place, label, icon }) => {
        const on = place === shown;
        const ink = on ? theme.color.onActionContainer : theme.color.ink;
        return (
          <Tappable key={place} style={[styles.chip, on ? styles.chipOn : null]} onPress={() => onShow(place)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label}>
            {icon ? <Icon name={icon} size={18} color={ink} /> : null}
            <AppText variant={on ? 'labelStrong' : 'label'} color={ink} numberOfLines={1} style={styles.chipName}>
              {label}
            </AppText>
          </Tappable>
        );
      })}
      <Tappable style={styles.chipNew} onPress={onNewList} accessibilityRole="button" accessibilityLabel={t('New list')}>
        <Icon name="plus" size={18} color={theme.color.link} />
        <AppText variant="label" color={theme.color.link}>
          {t('New list')}
        </AppText>
      </Tappable>
    </EdgeScrollView>
  );
}

/** « Terminées (3) », folded until opened. */
function DoneFold({ label, children }: { label: string; children: React.ReactNode }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Tappable style={styles.fold} onPress={() => setOpen(value => !value)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <AppText variant="section" style={styles.grow}>
          {label}
        </AppText>
        <View style={open ? styles.turned : undefined}>
          <Icon name="chevronDown" size={20} color={theme.color.inkMuted} />
        </View>
      </Tappable>
      {open ? children : null}
    </View>
  );
}

function TodayView({ now, onOpen, onPlan, onReview, onGiveDay }: { now: number; onOpen: (id: string) => void; onPlan: () => void; onReview: (day?: string) => void; onGiveDay: (id: string) => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tasks = useLibraryStore(s => s.tasks);
  const days = useLibraryStore(s => s.days);
  const lists = useLibraryStore(s => s.lists);
  const settings = useLibraryStore(s => s.settings);
  const today = todayOf(now);
  const view = useMemo(() => todayView(Object.values(tasks), Object.values(days), settings, today, dayOf), [tasks, days, settings, today]);
  const [typed, setTyped] = useState('');
  const listName = (listId: string): string | null => (listId === DEFAULT_LIST_ID ? null : lists[listId] ? listTitle(lists[listId]!) : null);
  const add = (): void => {
    if (quickAdd(typed, DEFAULT_LIST_ID, true)) setTyped('');
  };
  // What is left over in a list someone shares to view is its owner's to decide: not counted here.
  const viewed = useViewedLists();
  const leftovers = view.leftovers.filter(task => !viewed.has(task.listId));
  const leftoverDays = [...new Set(leftovers.map(task => task.planned!))].sort();
  const evening = new Date(now).getHours() >= 16;
  return (
    <View style={styles.place}>
      <View style={styles.head}>
        <AppText variant="display" accessibilityRole="header">
          {longDay(today)}
        </AppText>
        {view.total > 0 ? (
          <AppText variant="meta" color={theme.color.inkMuted}>
            {dayProgress(view.done.length, view.total)}
            {view.full ? ` · ${t('A full day')}` : ''}
          </AppText>
        ) : null}
        {/* Planned already: the planner stays a tap away, to add more to the day. */}
        {view.planned || view.closed ? (
          <View style={styles.headActions}>
            <Button kind="tonal" small icon="sun" label={t('Plan')} onPress={onPlan} />
          </View>
        ) : null}
      </View>
      {!view.planned && !view.closed ? (
        <Organic outline="panel" style={styles.panel}>
          <View style={styles.panelHead}>
            <Icon name="sun" size={24} color={theme.color.ink} />
            <AppText variant="title" style={styles.grow}>
              {t('Plan your day')}
            </AppText>
          </View>
          <AppText variant="body" color={theme.color.inkMuted}>
            {t('Pick a few tasks, or add what today is for.')}
          </AppText>
          <Button icon="sun" label={t('Plan')} onPress={onPlan} />
        </Organic>
      ) : null}
      {leftovers.length > 0 ? (
        <View style={styles.leftover}>
          <Icon name="refresh" size={18} color={theme.color.inkMuted} />
          <AppText variant="meta" color={theme.color.inkMuted} style={styles.grow}>
            {plural(leftovers.length, 'task left from before', 'tasks left from before')}
          </AppText>
          <Button kind="text" small label={t('Decide')} onPress={() => onReview(leftoverDays[leftoverDays.length - 1])} />
        </View>
      ) : null}
      <NewItemField
        value={typed}
        onChangeText={setTyped}
        onSubmit={add}
        placeholder={t('Add a task for today')}
        accessibilityLabel={t('Add a task for today')}
        submitLabel={t('Add')}
        maxLength={TASK_LIMITS.title}
        keepKeyboard
        style={styles.field}
      />
      <ReadLine typed={typed} style={styles.read} />
      {view.open.map(row => (
        <TaskRow key={row.task.id} task={row.task} done={false} today={today} now={now} listName={listName(row.task.listId)} stale={row.stale} inDay onOpen={onOpen} onGiveDay={onGiveDay} />
      ))}
      {view.open.length === 0 && view.total > 0 ? <EmptyLine glyph="check" text={t('Everything planned for today is done.')} align="center" /> : null}
      {view.done.length > 0 ? (
        <DoneFold label={t('Done today ({count})', { count: view.done.length })}>
          {view.done.map(row => (
            <TaskRow key={row.task.id} task={row.task} done today={today} now={now} listName={listName(row.task.listId)} inDay onOpen={onOpen} />
          ))}
        </DoneFold>
      ) : null}
      {view.total > 0 && !view.closed ? (
        <View style={styles.review}>
          <Button kind={evening ? 'tonal' : 'text'} icon="moon" label={t('Look back on the day')} onPress={() => onReview()} />
        </View>
      ) : null}
      {view.closed ? <EmptyLine glyph="moon" text={t('Day looked back on')} align="center" /> : null}
    </View>
  );
}

function ListView({ listId, now, onOpen, onRename, onDelete, onLeft }: { listId: string; now: number; onOpen: (id: string) => void; onRename: () => void; onDelete: () => void; onLeft: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tasks = useLibraryStore(s => s.tasks);
  const list = useLibraryStore(s => s.lists[listId]);
  const sort = list?.sort ?? 'mine';
  const view = useMemo(() => listView(listId, Object.values(tasks), sort), [tasks, listId, sort]);
  const [typed, setTyped] = useState('');
  const [menu, setMenu] = useState(false);
  const [sorting, setSorting] = useState(false);
  const today = todayOf(now);
  const name = listTitle(list ?? { id: listId, title: '' });
  // A list shared (the groceries, the house): « Partager avec… » in its menu, the others' faces by its title. The default list stays one's own.
  const sharing = useShareAction(listId !== DEFAULT_LIST_ID ? { type: 'taskList', id: listId } : null, name, t('Each person keeps the list where they like among theirs.'), { onLeft, leaveLabel: t('Leave the list') });
  // Shared with this person to view: its tasks are read, never added to or changed from its menu (its order is still theirs).
  const viewing = sharing.share?.role === 'viewer';
  const add = (): void => {
    if (quickAdd(typed, listId, false)) setTyped('');
  };
  return (
    <View style={styles.place}>
      <View style={styles.listHead}>
        <View style={styles.grow}>
          <AppText variant="display" accessibilityRole="header">
            {name}
          </AppText>
          {/* « Mon ordre » goes without saying: only another order is named. */}
          {sort !== 'mine' ? (
            <AppText variant="meta" color={theme.color.inkMuted}>
              {t(SORT_NAMES[sort])}
            </AppText>
          ) : null}
        </View>
        <SharedFacesButton share={sharing.share} onPress={sharing.open} ring={theme.color.wall} />
        <IconButton icon="more" label={t('List actions')} onPress={() => setMenu(true)} />
      </View>
      {viewing && sharing.share ? (
        <AppText variant="meta" color={theme.color.inkMuted} style={styles.viewing}>
          {t('{owner} shares this list with you: you can view it.', { owner: sharing.share.owner.name })}
        </AppText>
      ) : (
        <>
          <NewItemField value={typed} onChangeText={setTyped} onSubmit={add} placeholder={t('Add a task')} accessibilityLabel={t('Add a task')} submitLabel={t('Add')} maxLength={TASK_LIMITS.title} keepKeyboard style={styles.field} />
          <ReadLine typed={typed} style={styles.read} />
        </>
      )}
      {view.open.map(row => (
        <TaskRow key={row.task.id} task={row.task} done={doneOn(row.task, today, dayOf)} today={today} now={now} subtasks={row.children} onOpen={onOpen} />
      ))}
      {view.open.length === 0 ? <EmptyLine glyph="check" text={view.done.length > 0 ? t('All done here.') : t('No tasks yet: add one above.')} align="center" /> : null}
      {view.done.length > 0 ? (
        <DoneFold label={t('Done ({count})', { count: view.done.length })}>
          {view.done.map(task => (
            <TaskRow key={task.id} task={task} done today={today} now={now} onOpen={onOpen} />
          ))}
        </DoneFold>
      ) : null}
      <Menu
        visible={menu}
        onDismiss={() => setMenu(false)}
        items={[
          ...(viewing ? [] : [{ label: t('Rename'), icon: 'edit' as const, onPress: onRename }]),
          ...(sharing.item ? [sharing.item] : []),
          { label: t('Sort by'), icon: 'sort', onPress: () => setSorting(true) },
          ...(viewing ? [] : [{ label: t('Delete done tasks'), icon: 'broom' as const, disabled: view.done.length === 0, onPress: () => showUndo(t('Done tasks moved to the bin'), clearDone(listId)) }]),
          // A member leaves the list (its tasks stay its owner's, never to the bin); its owner deletes it.
          ...(listId === DEFAULT_LIST_ID ? [] : [sharing.leave ?? { label: t('Delete the list'), icon: 'trash' as const, danger: true, separatorBefore: true, onPress: onDelete }]),
        ]}
      />
      {sharing.sheet}
      <Sheet visible={sorting} onDismiss={() => setSorting(false)} title={t('Sort by')}>
        <SheetScroll contentContainerStyle={styles.sheet}>
          {TASK_SORTS.map(each => (
            <ListRow
              key={each}
              title={t(SORT_NAMES[each])}
              leading={<Icon name={each === sort ? 'check' : 'sort'} size={24} color={each === sort ? theme.color.focus : theme.color.inkMuted} />}
              accessibilityState={{ selected: each === sort }}
              onPress={() => {
                sortTaskList(listId, each);
                setSorting(false);
              }}
            />
          ))}
        </SheetScroll>
      </Sheet>
    </View>
  );
}

function StarredView({ now, onOpen }: { now: number; onOpen: (id: string) => void }) {
  const styles = useThemedStyles(makeStyles);
  const tasks = useLibraryStore(s => s.tasks);
  const lists = useLibraryStore(s => s.lists);
  const starred = useMemo(() => starredTasks(Object.values(tasks)), [tasks]);
  const today = todayOf(now);
  return (
    <View style={styles.place}>
      <View style={styles.head}>
        <AppText variant="display" accessibilityRole="header">
          {t('Starred')}
        </AppText>
      </View>
      {starred.length === 0 ? (
        <EmptyState scene="tasks" title={t('No starred tasks')} text={t('Star what matters most, from any list: it gathers here.')} />
      ) : (
        starred.map(task => <TaskRow key={task.id} task={task} done={false} today={today} now={now} listName={lists[task.listId] ? listTitle(lists[task.listId]!) : null} onOpen={onOpen} />)
      )}
    </View>
  );
}

export function HomeScreen({ navigation, route }: ScreenProps<'Home'>) {
  const styles = useThemedStyles(makeStyles);
  const now = useMinute();
  const drawerOpen = useUiStore(selectDrawerOpen);
  const tasks = useLibraryStore(s => s.tasks);
  const lists = useLibraryStore(s => s.lists);
  const [query, setQuery] = useState('');
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [dating, setDating] = useState<string | null>(null);
  const searching = query.trim().length > 0;
  const pullToSync = usePullToSync();
  const asked: HomePlace = route.params?.list ? `list:${route.params.list}` : (route.params?.place ?? 'today');
  const listId = asked.startsWith('list:') ? asked.slice(5) : null;
  // A list gone (deleted elsewhere) falls back to the day.
  const shown: HomePlace = listId && listId !== DEFAULT_LIST_ID && !lists[listId] ? 'today' : listId && lists[listId]?.deletedAt != null ? 'today' : asked;
  const shownList = shown.startsWith('list:') ? shown.slice(5) : null;
  const found = useMemo(() => (searching ? searchTasks(Object.values(tasks), query) : []), [searching, tasks, query]);
  const today = todayOf(now);

  const show = useCallback((place: HomePlace) => navigation.setParams({ place, list: undefined }), [navigation]);
  const open = useCallback((id: string) => navigation.navigate('Task', { id }), [navigation]);
  // A list shared with this person to view takes no task: the new one goes to their own default list.
  const viewingList = useShareFor(shownList ? { type: 'taskList', id: shownList } : null)?.role === 'viewer';
  const add = (): void => navigation.navigate('Task', shown === 'today' ? { today: today } : shownList && !viewingList ? { listId: shownList } : undefined);

  useFocusEffect(
    useCallback(() => {
      if (!searching && shown === 'today') return undefined;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (searching) setQuery('');
        else show('today');
        return true;
      });
      return () => subscription.remove();
    }, [searching, shown, show]),
  );

  const goPlace = (place: DrawerPlace): void => {
    if (place === 'routines') navigation.navigate('Routines');
    else if (place === 'history') navigation.navigate('History');
    else if (place === 'bin') navigation.navigate('Bin');
    else if (place === 'settings') navigation.navigate('Settings');
    else navigation.navigate('Admin');
  };
  const openSettingsPlace = (place: PhoneSettingsPlace): void => {
    const screen = settingsScreenOf(place);
    if (screen === 'Erase') navigation.navigate('Erase');
    else if (screen !== 'Import') navigation.navigate(screen, place.section ? { section: place.section } : undefined);
  };

  let body: React.ReactNode;
  if (searching)
    body = (
      <>
        <SettingsMatches query={query} own={TASKS_SETTINGS_PLACES} style={styles.list} onOpen={openSettingsPlace} />
        {found.length > 0 ? (
          <>
            <AppText variant="meta" style={styles.summary} accessibilityLiveRegion="polite">
              {searchSummary(query, found.length)}
            </AppText>
            {found.map(hit => (
              <TaskRow
                key={hit.task.id}
                task={hit.task}
                done={doneOn(hit.task, today, dayOf)}
                today={today}
                now={now}
                listName={lists[hit.task.listId] ? listTitle(lists[hit.task.listId]!) : listTitle({ id: DEFAULT_LIST_ID, title: '' })}
                onOpen={id => {
                  setQuery('');
                  open(id);
                }}
              />
            ))}
          </>
        ) : (
          <EmptyState scene="search" title={searchSummary(query, 0)} text={APP_WORDS.tasks.searchHint} style={styles.empty} />
        )}
      </>
    );
  else
    body = (
      <>
        <Tabs shown={shown} onShow={show} onNewList={() => setNaming('new')} />
        {shown === 'today' ? <TodayView now={now} onOpen={open} onPlan={() => navigation.navigate('Plan')} onReview={day => navigation.navigate('Review', day ? { day } : undefined)} onGiveDay={setDating} /> : null}
        {shown === 'starred' ? <StarredView now={now} onOpen={open} /> : null}
        {shownList ? <ListView key={shownList} listId={shownList} now={now} onOpen={open} onRename={() => setNaming('rename')} onDelete={() => setDeleting(true)} onLeft={() => show('today')} /> : null}
      </>
    );

  const shownListRecord = shownList ? lists[shownList] : undefined;
  const deletingCount = shownList ? openCount(shownList, Object.values(tasks)) : 0;
  return (
    <View style={styles.screen}>
      <Ground />
      <SearchHeader query={query} onQuery={setQuery} onMenu={() => setDrawerOpen(true)} placeholder={APP_WORDS.tasks.search} onServer={() => navigation.navigate('Admin', { section: 'server' })} localText={t('Without a server, {app} keeps your tasks on this phone alone.', { app: APP_NAME })} />
      <EdgeScrollView contentContainerStyle={[styles.content, { paddingBottom: FAB_CLEARANCE + 24 }]} keyboardShouldPersistTaps="handled" refreshControl={pullToSync}>
        <SyncLine />
        {body}
      </EdgeScrollView>
      <FabMenu actions={[{ icon: 'plus', label: t('New task'), onPress: add }]} visible={!searching} />
      <Drawer
        open={drawerOpen}
        shown={shown}
        onClose={() => setDrawerOpen(false)}
        onHome={place => {
          setDrawerOpen(false);
          show(place);
        }}
        onNewList={() => {
          setDrawerOpen(false);
          setNaming('new');
        }}
        onPlace={place => {
          setDrawerOpen(false);
          goPlace(place);
        }}
      />
      <ListNameDialog
        visible={naming !== null}
        title={naming === 'rename' ? t('Rename the list') : t('New list')}
        initial={naming === 'rename' && shownListRecord ? shownListRecord.title || listTitle(shownListRecord) : ''}
        confirmLabel={naming === 'rename' ? t('Rename') : t('Create')}
        onCancel={() => setNaming(null)}
        onConfirm={name => {
          if (naming === 'rename' && shownList) renameTaskList(shownList, name);
          else show(`list:${addList(name)}`);
          setNaming(null);
        }}
      />
      <Dialog
        visible={deleting}
        title={t('Delete the list?')}
        message={deletingCount > 0 ? t('Its {count} open tasks go to the bin, where they can be restored for a week.', { count: deletingCount }) : t('The list goes; its done tasks go to the bin.')}
        confirmLabel={t('Delete')}
        danger
        onCancel={() => setDeleting(false)}
        onConfirm={() => {
          setDeleting(false);
          if (!shownList) return;
          const undo = removeList(shownList);
          show('today');
          showUndo(t('List deleted'), undo);
        }}
      />
      <DaySheet
        visible={dating !== null}
        title={t('Give it a day')}
        onDismiss={() => setDating(null)}
        onPick={day => {
          if (dating) showUndo(t('Out of today, until its day'), giveTaskDay(dating, day));
          setDating(null);
        }}
      />
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    content: { paddingTop: 4, gap: 12 },
    list: { paddingHorizontal: 12, gap: 4 },
    summary: { marginHorizontal: 28 },
    empty: { marginTop: 8 },
    grow: { flex: 1, minWidth: 0 },
    chips: { paddingHorizontal: 12, gap: 8 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, maxWidth: 230, paddingHorizontal: 16, borderWidth: 1, borderColor: theme.color.hairline, backgroundColor: theme.color.paper, boxShadow: theme.lift.card, ...corners(SHAPES.chip) },
    chipOn: { backgroundColor: theme.color.actionContainer, borderColor: 'transparent' },
    chipName: { flexShrink: 1 },
    chipNew: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.color.dashed, ...corners(SHAPES.chip) },
    place: { gap: 2 },
    head: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 8, gap: 2 },
    headActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
    viewing: { marginHorizontal: 24, marginBottom: 8 },
    listHead: { flexDirection: 'row', alignItems: 'center', paddingLeft: 24, paddingRight: 8, paddingTop: 8, paddingBottom: 8 },
    panel: { marginHorizontal: 12, marginBottom: 8, paddingHorizontal: 16, paddingVertical: 16, gap: 10, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.hairline, boxShadow: theme.lift.card },
    panelHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    leftover: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 12, marginBottom: 4, paddingLeft: 14, paddingRight: 4, paddingVertical: 4, backgroundColor: theme.color.paperHigh, ...corners(SHAPES.tab) },
    field: { marginHorizontal: 12, marginBottom: 4 },
    read: { marginHorizontal: 12, marginTop: -2, marginBottom: 6 },
    fold: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, marginHorizontal: 6, marginTop: 8, paddingHorizontal: 22, ...corners(SHAPES.tab) },
    turned: { transform: [{ rotate: '180deg' }] },
    review: { alignItems: 'center', marginTop: 12 },
    sheet: { paddingHorizontal: 8, paddingBottom: 24, gap: 4 },
  });
}

