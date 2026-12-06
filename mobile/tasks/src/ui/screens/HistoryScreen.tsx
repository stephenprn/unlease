/**
 * « Historique »: the days as they went, the newest first (today as it stands), each with how many
 * of its tasks were done, how many put off, and the start of the word left on it; a day opens whole:
 * its plan with what became of each task (done, moved to which day, back to its list, let go, left
 * open), what was done besides, and its word. Kept as records, so it stays true whatever the tasks
 * become. No streaks: a day missed counts for nothing against the next.
 */
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { t, tc } from '@unlease/core/i18n';
import type { GlyphName } from '@unlease/design/glyphs';
import type { DayEntry } from '@unlease/tasks/models/day';
import { todayOf } from '@unlease/tasks/services/days';
import { historyDays, type HistoryDay } from '@unlease/tasks/services/history';
import { listTitle } from '@unlease/tasks/services/lists';
import { dayOf } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { useMinute } from '@shared/app/hooks/useMinute';
import { AppText, EdgeScrollView, EmptyState, Ground, Icon, ListRow, Organic, TopBar } from '@shared/ui/components';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import { dayName } from '../features/words';
import type { ScreenProps } from '../navigation/types';

function useHistory(now: number): HistoryDay[] {
  const tasks = useLibraryStore(s => s.tasks);
  const days = useLibraryStore(s => s.days);
  const today = todayOf(now);
  return useMemo(() => historyDays(Object.values(tasks), Object.values(days), today, dayOf), [tasks, days, today]);
}

/** « 6 faites · 2 reportées ». */
function daySummary(day: HistoryDay): string {
  const moved = day.entries.filter(entry => entry.outcome === 'tomorrow' || entry.outcome === 'moved').length;
  const parts = [t('{count} done', { count: day.done })];
  if (day.planned > 0) parts[0] = t('{done} of {planned} planned done', { done: day.entries.filter(entry => entry.planned && entry.outcome === 'done').length, planned: day.planned });
  if (moved > 0) parts.push(t('{count} put off', { count: moved }));
  return parts.join(' · ');
}

export function HistoryScreen({ navigation }: ScreenProps<'History'>) {
  const styles = useThemedStyles(makeStyles);
  const now = useMinute();
  const days = useHistory(now);
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('History')} onBack={() => navigation.goBack()} />
      <EdgeScrollView contentContainerStyle={styles.content}>
        {days.length === 0 ? (
          <EmptyState scene="history" title={t('No days kept yet')} text={t('Each day you plan, what became of its tasks is kept here, with a word if you leave one.')} />
        ) : (
          days.map(day => (
            <ListRow
              key={day.day}
              icon={day.closed ? 'moon' : 'today'}
              title={dayName(day.day, now)}
              supporting={[daySummary(day), day.note.trim().split('\n')[0]].filter(Boolean).join(' · ')}
              onPress={() => navigation.navigate('HistoryDay', { day: day.day })}
            />
          ))
        )}
      </EdgeScrollView>
    </View>
  );
}

const OUTCOME_GLYPHS: Readonly<Record<DayEntry['outcome'], GlyphName>> = { done: 'check', tomorrow: 'arrowRight', moved: 'arrowRight', list: 'undo', dropped: 'trash', open: 'minus' };

function outcomeWords(entry: DayEntry, now: number): string {
  switch (entry.outcome) {
    case 'done':
      return tc('task', 'Done');
    case 'tomorrow':
    case 'moved':
      return entry.to ? t('Put off to {day}', { day: dayName(entry.to, now).toLowerCase() }) : t('Put off');
    case 'list':
      return t('Back to its list');
    case 'dropped':
      return t('Let go');
    default:
      return t('Left open');
  }
}

function EntryRow({ entry, now }: { entry: DayEntry; now: number }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const list = useLibraryStore(s => s.lists[entry.list]);
  const done = entry.outcome === 'done';
  return (
    <View style={styles.entry}>
      <Icon name={OUTCOME_GLYPHS[entry.outcome]} size={20} color={done ? theme.color.focus : theme.color.inkMuted} />
      <View style={styles.grow}>
        <AppText variant="body" color={done ? theme.color.ink : theme.color.inkMuted}>
          {entry.title || t('Untitled task')}
        </AppText>
        <AppText variant="meta" color={theme.color.inkMuted}>
          {[outcomeWords(entry, now), entry.routine ? t('Recurring') : null, list ? listTitle(list) : null].filter(Boolean).join(' · ')}
        </AppText>
      </View>
    </View>
  );
}

export function HistoryDayScreen({ navigation, route }: ScreenProps<'HistoryDay'>) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const now = useMinute();
  const days = useHistory(now);
  const day = days.find(each => each.day === route.params.day);
  const planned = day?.entries.filter(entry => entry.planned) ?? [];
  const besides = day?.entries.filter(entry => !entry.planned) ?? [];
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={dayName(route.params.day, now)} onBack={() => navigation.goBack()} />
      <EdgeScrollView contentContainerStyle={styles.content}>
        {!day ? (
          <EmptyState scene="history" title={t('Nothing kept for this day')} />
        ) : (
          <>
            <AppText variant="meta" color={theme.color.inkMuted} style={styles.summary}>
              {daySummary(day)}
            </AppText>
            {planned.length > 0 ? (
              <Organic outline="panel" style={styles.panel}>
                <AppText variant="section">{t('The plan')}</AppText>
                {planned.map(entry => (
                  <EntryRow key={entry.task} entry={entry} now={now} />
                ))}
              </Organic>
            ) : null}
            {besides.length > 0 ? (
              <Organic outline="panel" style={styles.panel}>
                <AppText variant="section">{t('Done besides')}</AppText>
                {besides.map(entry => (
                  <EntryRow key={entry.task} entry={entry} now={now} />
                ))}
              </Organic>
            ) : null}
            {day.note.trim() ? (
              <Organic outline="panel" style={styles.panel}>
                <AppText variant="section">{t('A word on the day')}</AppText>
                <AppText variant="body">{day.note.trim()}</AppText>
              </Organic>
            ) : null}
          </>
        )}
      </EdgeScrollView>
    </View>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    content: { paddingHorizontal: 6, paddingTop: 4, paddingBottom: 32, gap: 10 },
    grow: { flex: 1, minWidth: 0 },
    summary: { marginHorizontal: 22 },
    panel: { marginHorizontal: 6, padding: 16, gap: 10, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.hairline, boxShadow: theme.lift.card },
    entry: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  });
