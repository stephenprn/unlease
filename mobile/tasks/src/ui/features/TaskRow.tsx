/**
 * A task as every list shows it (Google Tasks' row): its box (ticked in the second ink, as an item
 * done), its title, what it says of itself in meta (its day as a chip, late in the accent's ink; its
 * list; when it was last done; how often it was put off: two at most, `rowFacts`), its star at the
 * end, its open subtasks under it. Ticking says so on a slip with « Annuler ». Put off often enough, it
 * offers under itself to split it, give it a day or let it go (Amazing Marvin's count, never red).
 * A task of a list someone shares to view is read: its box and its subtasks' do nothing, and it has
 * no star nor way to put it off.
 */
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { t, tc } from '@unlease/core/i18n';
import type { Day, Task } from '@unlease/tasks/models/task';
import { setStarred, toggleDone, trash } from '@app/store/actions';
import { useViewedLists } from '@app/viewing';
import { showSnack } from '@shared/app/store/uiStore';
import { AppText, Button, Checkbox, Icon, IconButton, Tappable } from '@shared/ui/components';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import { SHAPES } from '@unlease/design/shapes';

import { rowMeta } from './words';

/** A slip with « Annuler ». */
export const showUndo = (message: string, undo: () => void): void => void showSnack(message, { label: t('Undo'), run: undo }, { tone: 'success' });

export interface TaskRowProps {
  readonly task: Task;
  /** Ticked today (a task that comes back), or done for good. */
  readonly done: boolean;
  readonly today: Day;
  readonly now: number;
  /** Its list's name, where tasks of several lists mix (the day, « Suivies »); null where it goes without saying. */
  readonly listName?: string | null;
  readonly subtasks?: readonly Task[];
  /** Offered a decision (put off `STALE_AFTER` times or more). */
  readonly stale?: boolean;
  readonly onOpen: (id: string) => void;
  /** « Une date », for a stale one. */
  readonly onGiveDay?: (id: string) => void;
  /** Shown in « Ma journée », where today goes without saying. */
  readonly inDay?: boolean;
  /** Something to the left of the star (« Pour aujourd’hui » on a routine, a review's choice). */
  readonly trailing?: React.ReactNode;
}

function TaskRowComponent({ task, done, today, now, listName = null, subtasks = [], stale = false, inDay = false, onOpen, onGiveDay, trailing }: TaskRowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const meta = rowMeta(task, today, now, { listName, inDay, done, subtasks: subtasks.length > 0 ? { done: subtasks.filter(child => child.done).length, total: subtasks.length } : null });
  const title = task.title || t('Untitled task');
  // A task of a list someone shares to view: read, never ticked, starred or put off from here.
  const viewing = useViewedLists().has(task.listId);
  const tick = (): void => {
    const undo = toggleDone(task.id);
    if (!done) showUndo(task.repeat ? t('Done for today') : tc('task', 'Done'), undo);
  };
  return (
    <View style={styles.wrap}>
      <Tappable style={styles.row} onPress={() => onOpen(task.id)} accessibilityRole="button" accessibilityLabel={[title, meta.due?.late ? t('Late') : null, meta.due?.text, meta.rest].filter(Boolean).join(', ')}>
        <Checkbox checked={done} disabled={viewing} onToggle={tick} label={done ? t('Mark as not done: {task}', { task: title }) : t('Mark as done: {task}', { task: title })} recede />
        <View style={styles.text}>
          <AppText variant="body" color={done ? theme.color.inkMuted : theme.color.ink} numberOfLines={3}>
            {title}
          </AppText>
          {meta.due || meta.rest ? (
            <View style={styles.meta}>
              {task.repeat ? <Icon name="refresh" size={14} color={theme.color.inkMuted} /> : null}
              {meta.due ? (
                <AppText variant="metaStrong" color={meta.due.late && !done ? theme.color.action : theme.color.inkMuted}>
                  {meta.due.text}
                </AppText>
              ) : null}
              {meta.rest ? (
                <AppText variant="meta" color={theme.color.inkMuted} numberOfLines={1} style={styles.shrink}>
                  {meta.due ? `· ${meta.rest}` : meta.rest}
                </AppText>
              ) : null}
            </View>
          ) : null}
        </View>
        {trailing}
        {/* Starred: the glyph's filled form in ink, no pebble behind it, so a list of starred tasks stays calm. */}
        {viewing ? null : <IconButton icon="star" label={task.starred ? t('Unstar') : tc('task', 'Star')} solid={task.starred} color={task.starred ? theme.color.ink : theme.color.inkMuted} onPress={() => setStarred(task.id, !task.starred)} />}
      </Tappable>
      {stale && !viewing ? (
        <View style={styles.stale}>
          <View style={styles.staleActions}>
            <Button kind="text" small icon="indent" label={t('Split it')} onPress={() => onOpen(task.id)} />
            {onGiveDay ? <Button kind="text" small icon="calendar" label={t('Give it a day')} onPress={() => onGiveDay(task.id)} /> : null}
            <Button kind="text" small icon="trash" label={t('Let it go')} onPress={() => showUndo(t('Task moved to the bin'), trash(task.id))} />
          </View>
        </View>
      ) : null}
      {subtasks.map(child => (
        <Tappable key={child.id} style={[styles.row, styles.child]} onPress={() => onOpen(child.id)} accessibilityRole="button" accessibilityLabel={child.title || t('Untitled task')}>
          <Checkbox checked={child.done} disabled={viewing} onToggle={() => toggleDone(child.id)} label={child.title || t('Untitled task')} compact recede />
          <AppText variant="body" color={child.done ? theme.color.inkMuted : theme.color.ink} numberOfLines={2} style={styles.text}>
            {child.title || t('Untitled task')}
          </AppText>
        </Tappable>
      ))}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    wrap: { marginHorizontal: 6 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 56, paddingLeft: 2, paddingRight: 2, paddingVertical: 4, ...corners(SHAPES.tab) },
    child: { minHeight: 48, paddingLeft: 36 },
    text: { flex: 1, minWidth: 0, gap: 2, paddingVertical: 4 },
    meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    shrink: { flexShrink: 1 },
    stale: { marginLeft: 48, marginRight: 12, marginTop: -6, marginBottom: 4 },
    staleActions: { flexDirection: 'row', flexWrap: 'wrap', marginLeft: -14 },
  });

export const TaskRow = memo(TaskRowComponent);
