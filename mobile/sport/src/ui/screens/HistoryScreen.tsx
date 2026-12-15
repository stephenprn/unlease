/**
 * The history on the phone (the web's twin): the last twelve weeks' time as bars, this week in the
 * primary; then every session by week, newest first, the week's count in its head, each session a
 * row (its cut-out on its stone, its name, its day and time) that opens it.
 */
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { formatDay } from '@unlease/core/services/format';
import { routinesById, sessionFacts, sessionLook, sessionsByWeek, weekFacts } from '@unlease/sport/services/history';
import { weeklyTotals } from '@unlease/sport/services/progress';
import { useBook, useLibraryStore } from '@app/store/libraryStore';
import { useMinute } from '@shared/app/hooks/useMinute';
import { AppText, EdgeScrollView, EmblemStone, EmptyState, Ground, ListRow, TopBar } from '@shared/ui/components';
import { useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import { WeekBars } from '../features/Chart';
import type { ScreenProps } from '../navigation/types';

export function HistoryScreen({ navigation }: ScreenProps<'History'>) {
  const styles = useThemedStyles(makeStyles);
  const now = useMinute();
  const sessions = useLibraryStore(s => s.sessions);
  const routines = useLibraryStore(s => s.routines);
  const book = useBook();
  const all = useMemo(() => Object.values(sessions), [sessions]);
  const groups = useMemo(() => sessionsByWeek(all, now), [all, now]);
  const weeks = useMemo(() => weeklyTotals(all, now, 12), [all, now]);
  const byId = useMemo(() => routinesById(Object.values(routines)), [routines]);
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('History')} onBack={() => navigation.goBack()} />
      <EdgeScrollView contentContainerStyle={styles.content}>
        {groups.length === 0 ? (
          <EmptyState scene="sessions" title={t('No session yet')} text={t('Each session you finish is kept here, week by week.')} />
        ) : (
          <>
            <WeekBars weeks={weeks} />
            {groups.map(group => (
              <View key={group.week} style={styles.group}>
                <View style={styles.groupHead}>
                  <AppText variant="section">{group.title}</AppText>
                  <AppText variant="meta">{weekFacts(group)}</AppText>
                </View>
                {group.sessions.map(session => {
                  const look = sessionLook(session, byId);
                  return (
                    <ListRow
                      key={session.id}
                      leading={<EmblemStone id={session.routineId ?? session.activity} emblem={look.art} color={look.color} size={22} width={40} height={40} />}
                      title={look.title}
                      supporting={[formatDay(session.startedAt, now), ...sessionFacts(session, book, now)].slice(0, 2).join(' · ')}
                      onPress={() => navigation.navigate('Session', { id: session.id })}
                    />
                  );
                })}
              </View>
            ))}
          </>
        )}
      </EdgeScrollView>
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    content: { paddingTop: 8, paddingBottom: 48, gap: 16 },
    group: { paddingHorizontal: 12, gap: 4 },
    groupHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, minHeight: 36, marginHorizontal: 12 },
  });
}
