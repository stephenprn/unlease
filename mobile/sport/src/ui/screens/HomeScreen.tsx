/**
 * Sport's home on the phone (the web's twin), made to be used with one thumb at the gym: one large
 * « Commencer une séance », then « Autre activité »; a session running takes their place with its
 * chronometer and « Reprendre ». Under it the routines, each a card with its cut-out on its stone, its
 * exercises and sets counted, a large start pebble at its end; then the latest sessions with the
 * week's count. The search strip finds sessions; the drawer leads to the history and the exercises.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import { APP_WORDS } from '@unlease/core/appWords';
import { t } from '@unlease/core/i18n';
import { formatRelative, plural } from '@unlease/core/services/format';
import { searchSummary } from '@unlease/core/services/searchWords';
import { SHAPES } from '@unlease/design/shapes';
import { isLiveRoutine, type Routine } from '@unlease/sport/models/routine';
import { pastSessions, routinesById, runningSession, sessionFacts, sessionLook } from '@unlease/sport/services/history';
import { weeklyTotals } from '@unlease/sport/services/progress';
import { routineFacts, routineTitle } from '@unlease/sport/services/routines';
import { searchSessions } from '@unlease/sport/services/search';
import { elapsedSeconds } from '@unlease/sport/services/session';
import { formatClockTime, formatLength } from '@unlease/sport/services/units';
import { createRoutine, startSession } from '@app/store/actions';
import { useBook, useLibraryStore } from '@app/store/libraryStore';
import { useMinute } from '@shared/app/hooks/useMinute';
import { selectDrawerOpen, setDrawerOpen, useUiStore } from '@shared/app/store/uiStore';
import { AppText, Button, EdgeScrollView, EmblemStone, EmptyState, Ground, IconButton, ListRow, Organic, SearchHeader, SyncLine, Tappable, usePullToSync } from '@shared/ui/components';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import { useTick } from '../features/useTick';
import { Drawer, type DrawerPlace } from '../navigation/Drawer';
import type { RootStackParamList, ScreenProps } from '../navigation/types';
import { ActivitySheet } from '../features/ActivitySheet';

type Navigation = ScreenProps<'Home'>['navigation'] | ScreenProps<'Start'>['navigation'];

/** The drawer's places, from any of Sport's own. */
export function goPlace(navigation: { navigate: (screen: keyof RootStackParamList) => void }, place: DrawerPlace): void {
  const screens: Readonly<Record<DrawerPlace, keyof RootStackParamList>> = { home: 'Home', history: 'History', exercises: 'Exercises', bin: 'Bin', settings: 'Settings', admin: 'Admin' };
  navigation.navigate(screens[place]);
}

/** A session started now, opened. */
export function begin(navigation: Navigation, options: { readonly routineId?: string | null; readonly activity?: string } = {}, replace = false): void {
  const id = startSession(options);
  if (replace) navigation.replace('Session', { id });
  else navigation.navigate('Session', { id });
}

/** `unlease-sport://start` (the launcher's shortcut): the session running opened, or a new one started. */
export function StartScreen({ navigation }: ScreenProps<'Start'>) {
  useEffect(() => {
    const running = runningSession(Object.values(useLibraryStore.getState().sessions));
    if (running) navigation.replace('Session', { id: running.id });
    else begin(navigation, {}, true);
  }, [navigation]);
  return null;
}

function Running({ id, onOpen }: { id: string; onOpen: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const session = useLibraryStore(s => s.sessions[id]);
  const routines = useLibraryStore(s => s.routines);
  const now = useTick(1000, true);
  if (!session) return null;
  const look = sessionLook(session, routinesById(Object.values(routines)));
  return (
    <Organic outline="panel" style={styles.running}>
      <View style={styles.runningHead}>
        <EmblemStone id={session.routineId ?? session.activity} emblem={look.art} color={look.color} size={34} width={64} height={64} />
        <View style={styles.grow}>
          <AppText variant="metaStrong">{t('Session under way')}</AppText>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {look.title}
          </AppText>
        </View>
        <AppText variant="display" color={theme.color.ink} style={styles.runningClock}>
          {formatClockTime(elapsedSeconds(session, now))}
        </AppText>
      </View>
      <Button icon="go" large label={t('Resume')} onPress={onOpen} style={styles.big} />
    </Organic>
  );
}

function RoutineCard({ routine, onOpen, onStart }: { routine: Routine; onOpen: () => void; onStart: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const facts = routineFacts(routine);
  const title = routineTitle(routine);
  return (
    <Organic outline="card" style={styles.routine}>
      <Tappable onPress={onOpen} style={styles.routineMain} accessibilityRole="button" accessibilityLabel={title}>
        <EmblemStone id={routine.id} emblem={routine.art} color={routine.color} size={30} width={56} height={56} />
        <View style={styles.grow}>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {title}
          </AppText>
          <AppText variant="meta">{facts.exercises === 0 ? t('No exercise yet') : `${plural(facts.exercises, 'exercise')} · ${plural(facts.sets, 'set')}`}</AppText>
        </View>
      </Tappable>
      <IconButton icon="go" solid label={t('Start “{routine}”', { routine: title })} onPress={onStart} disabled={facts.exercises === 0} size={30} color={theme.color.onActionContainer} style={styles.routineStart} />
    </Organic>
  );
}

export function HomeScreen({ navigation }: ScreenProps<'Home'>) {
  const styles = useThemedStyles(makeStyles);
  const now = useMinute();
  const drawerOpen = useUiStore(selectDrawerOpen);
  const sessions = useLibraryStore(s => s.sessions);
  const routinesMap = useLibraryStore(s => s.routines);
  const book = useBook();
  const [query, setQuery] = useState('');
  const [activities, setActivities] = useState(false);
  const searching = query.trim().length > 0;
  const pullToSync = usePullToSync();
  const all = useMemo(() => Object.values(sessions), [sessions]);
  const running = useMemo(() => runningSession(all), [all]);
  const routines = useMemo(() => Object.values(routinesMap).filter(isLiveRoutine).sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0)), [routinesMap]);
  const byId = useMemo(() => routinesById(Object.values(routinesMap)), [routinesMap]);
  const week = useMemo(() => weeklyTotals(all, now, 1)[0]!, [all, now]);
  const recent = useMemo(() => pastSessions(all).slice(0, 3), [all]);
  const found = useMemo(() => (searching ? searchSessions(all, byId, book, query) : []), [searching, all, byId, book, query]);

  useFocusEffect(
    useCallback(() => {
      if (!searching) return undefined;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        setQuery('');
        return true;
      });
      return () => subscription.remove();
    }, [searching]),
  );

  const newRoutine = (): void => navigation.navigate('Routine', { id: createRoutine('') });

  let body: React.ReactNode;
  if (searching)
    body =
      found.length > 0 ? (
        <>
          <AppText variant="meta" style={styles.summary} accessibilityLiveRegion="polite">
            {searchSummary(query, found.length)}
          </AppText>
          <View style={styles.list}>
            {found.map(hit => {
              const look = sessionLook(hit.session, byId);
              return (
                <ListRow
                  key={hit.session.id}
                  leading={<EmblemStone id={hit.session.routineId ?? hit.session.activity} emblem={look.art} color={look.color} size={22} width={40} height={40} />}
                  title={look.title}
                  supporting={formatRelative(hit.session.startedAt, now)}
                  onPress={() => {
                    setQuery('');
                    navigation.navigate('Session', { id: hit.session.id });
                  }}
                />
              );
            })}
          </View>
        </>
      ) : (
        <EmptyState scene="search" title={searchSummary(query, 0)} text={APP_WORDS.sport.searchHint} style={styles.empty} />
      );
  else
    body = (
      <>
        {running ? (
          <Running id={running.id} onOpen={() => navigation.navigate('Session', { id: running.id })} />
        ) : (
          <View style={styles.start}>
            <Button icon="go" large label={t('Start a session')} onPress={() => begin(navigation)} style={styles.startButton} />
            <Button kind="text" label={t('Another activity')} onPress={() => setActivities(true)} style={styles.centred} />
          </View>
        )}
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <AppText variant="section">{t('Routines')}</AppText>
            {routines.length > 0 ? <Button kind="text" small icon="plus" label={t('New routine')} onPress={newRoutine} /> : null}
          </View>
          {routines.length === 0 ? (
            <EmptyState scene="sport" title={t('Your routines')} text={t('The exercises you do together, their sets and weights, started in one press.')}>
              <Button kind="tonal" icon="plus" label={t('Create a routine')} onPress={newRoutine} />
            </EmptyState>
          ) : (
            routines.map(routine => <RoutineCard key={routine.id} routine={routine} onOpen={() => navigation.navigate('Routine', { id: routine.id })} onStart={() => begin(navigation, { routineId: routine.id })} />)
          )}
        </View>
        {recent.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <AppText variant="section">{t('Latest sessions')}</AppText>
              <AppText variant="meta">{week.sessions > 0 ? t('This week: {facts}', { facts: `${plural(week.sessions, 'session')} · ${formatLength(week.seconds)}` }) : t('None this week')}</AppText>
            </View>
            <View style={styles.list}>
              {recent.map(session => {
                const look = sessionLook(session, byId);
                return (
                  <ListRow
                    key={session.id}
                    leading={<EmblemStone id={session.routineId ?? session.activity} emblem={look.art} color={look.color} size={22} width={40} height={40} />}
                    title={look.title}
                    supporting={[formatRelative(session.startedAt, now), ...sessionFacts(session, book, now)].slice(0, 2).join(' · ')}
                    onPress={() => navigation.navigate('Session', { id: session.id })}
                  />
                );
              })}
              <ListRow icon="calendar" title={t('All your sessions')} onPress={() => navigation.navigate('History')} />
            </View>
          </View>
        ) : null}
      </>
    );

  return (
    <View style={styles.screen}>
      <Ground />
      <SearchHeader query={query} onQuery={setQuery} onMenu={() => setDrawerOpen(true)} placeholder={APP_WORDS.sport.search} onServer={() => navigation.navigate('Admin', { section: 'server' })} localText={t('Your sessions stay on this phone until a server is connected.')} />
      <EdgeScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={pullToSync}>
        <SyncLine />
        {body}
      </EdgeScrollView>
      <ActivitySheet
        visible={activities}
        onDismiss={() => setActivities(false)}
        onPick={activity => {
          setActivities(false);
          begin(navigation, { activity });
        }}
      />
      <Drawer
        open={drawerOpen}
        current="home"
        onClose={() => setDrawerOpen(false)}
        onPlace={place => {
          setDrawerOpen(false);
          if (place !== 'home') goPlace(navigation, place);
        }}
      />
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    content: { paddingTop: 4, paddingBottom: 48, gap: 16 },
    grow: { flex: 1, minWidth: 0 },
    summary: { marginHorizontal: 28 },
    empty: { marginTop: 8 },
    list: { paddingHorizontal: 12, gap: 4 },
    start: { alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 12 },
    startButton: { alignSelf: 'stretch', minHeight: 72 },
    centred: { alignSelf: 'center' },
    big: { minHeight: 56, alignSelf: 'stretch' },
    running: { marginHorizontal: 12, padding: 16, gap: 14, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.hairline, boxShadow: theme.lift.card },
    runningHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    runningClock: { fontSize: 32, lineHeight: 38, fontVariant: ['tabular-nums'] },
    section: { gap: 8 },
    // The week's count goes under the head when the two no longer fit on a line (large text).
    sectionHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, minHeight: 40, marginHorizontal: 24 },
    routine: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 12, paddingRight: 10, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.hairline, boxShadow: theme.lift.card },
    routineMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 80, paddingHorizontal: 12, paddingVertical: 10, ...corners(SHAPES.card) },
    routineStart: { width: 56, height: 56, backgroundColor: theme.color.actionContainer, ...corners(SHAPES.button) },
  });
}
