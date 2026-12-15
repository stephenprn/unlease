/**
 * Radar's home on the phone, a subject at a time (the web's twin): the search strip, the subjects as
 * chips (those holding something unread dotted, the one shown on the primary's wash, « + Sujet »
 * last), then the subject shown: its name, how it is followed, « Actualiser » and its menu, what the
 * last search came to, its latest briefing on a panel, the earlier ones under « Plus tôt », each
 * opening in place. Shown, its news counts as read on every device. The capture pebble follows a new
 * subject; the drawer lists them too. The search strip finds subjects by their words and those of
 * their briefings; with none, the empty place says what goes here.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, BackHandler, StyleSheet, View } from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';

import { APP_WORDS } from '@unlease/core/appWords';
import { t, tc } from '@unlease/core/i18n';
import { formatRelative, formatReminder } from '@unlease/core/services/format';
import { searchSummary } from '@unlease/core/services/searchWords';
import type { Briefing } from '@unlease/radar/models/briefing';
import type { Subject } from '@unlease/radar/models/subject';
import { briefingWhen } from '@unlease/radar/services/days';
import { isOver, nextSearchAt, refreshPending, ringHour } from '@unlease/radar/services/schedule';
import { searchRadar } from '@unlease/radar/services/search';
import { subjectStates, type SubjectState } from '@unlease/radar/services/subjects';
import { followWords, searchError } from '@unlease/radar/services/words';
import { markRead, refreshSubject, setNotify, setPaused, setSubjectEmoji, trashSubject } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { useMinute } from '@shared/app/hooks/useMinute';
import { CLAUDE_NO_KEY } from '@unlease/core/sync/settings';
import { useServerFeature } from '@shared/app/hooks/useServerFeature';
import { selectDrawerOpen, setDrawerOpen, showSnack, useUiStore } from '@shared/app/store/uiStore';
import { AppText, Button, EdgeScrollView, EmptyLine, EmptyState, FAB_CLEARANCE, FabMenu, Ground, Icon, IconButton, ListRow, Menu, Organic, ReadingTrack, SearchHeader, SyncLine, Tappable, usePullToSync } from '@shared/ui/components';
import { EmojiSheet } from '@shared/ui/components/EmojiSheet';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import { SHAPES } from '@unlease/design/shapes';

import { BriefingView } from '../features/BriefingView';
import { SubjectMark } from '../features/SubjectMark';
import { Drawer, type DrawerPlace } from '../navigation/Drawer';
import type { ScreenProps } from '../navigation/types';

/** How long a subject is on screen before its news counts as read. */
const READ_AFTER_MS = 1500;

/** A slip with « Annuler ». */
const showUndo = (message: string, undo: () => void): void => void showSnack(message, { label: t('Undo'), run: undo }, { tone: 'success' });

function Chips({ states, shown, onShow, onNew }: { states: readonly SubjectState[]; shown: string | null; onShow: (id: string) => void; onNew: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <EdgeScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityRole="tablist">
      {states.map(({ subject, unread }) => {
        const on = subject.id === shown;
        return (
          <Tappable key={subject.id} style={[styles.chip, subject.emoji ? styles.chipMarked : null, on ? styles.chipOn : null]} onPress={() => onShow(subject.id)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={unread ? `${subject.title}, ${t('New')}` : subject.title}>
            {subject.emoji ? <SubjectMark subject={subject} size={20} /> : null}
            <AppText variant={on ? 'labelStrong' : 'label'} color={on ? theme.color.onActionContainer : theme.color.ink} numberOfLines={1} style={styles.chipName}>
              {subject.title}
            </AppText>
            {unread ? <View style={[styles.dot, { backgroundColor: on ? theme.color.onActionContainer : theme.color.link }]} /> : null}
          </Tappable>
        );
      })}
      <Tappable style={styles.chipNew} onPress={onNew} accessibilityRole="button" accessibilityLabel={t('Follow a subject')}>
        <Icon name="plus" size={18} color={theme.color.link} />
        <AppText variant="label" color={theme.color.link}>
          {t('Subject')}
        </AppText>
      </Tappable>
    </EdgeScrollView>
  );
}

function Status({ subject, briefings, now, onRetry }: { subject: Subject; briefings: readonly Briefing[]; now: number; onRetry: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const settings = useLibraryStore(s => s.settings);
  const claude = useServerFeature('claude');
  if (claude && refreshPending(subject))
    return (
      <AppText variant="meta" color={theme.color.inkMuted} style={styles.status} accessibilityLiveRegion="polite">
        {t('Claude is reading the news on this subject, in every language…')}
      </AppText>
    );
  // No key: the notice above the subjects says it once, not each subject again.
  if (subject.status === 'failed' && subject.error && !(subject.error === CLAUDE_NO_KEY && !claude))
    return (
      <View style={styles.failed}>
        <Icon name="error" size={16} color={theme.color.danger} />
        <AppText variant="meta" color={theme.color.danger} style={styles.grow}>
          {t('The last search failed: {reason}', { reason: searchError(subject.error) })}
        </AppText>
        <Button kind="text" small label={t('Try again')} onPress={onRetry} />
      </View>
    );
  const parts: string[] = [];
  const latest = briefings[0];
  if (subject.checkedAt !== null) parts.push(latest && subject.checkedAt > latest.at + 60_000 ? t('Checked {when}: nothing new since the last summary', { when: formatRelative(subject.checkedAt, now) }) : t('Checked {when}', { when: formatRelative(subject.checkedAt, now) }));
  const next = nextSearchAt(subject, settings, now);
  if (next !== null && next > now) parts.push(t('next search {when}', { when: formatReminder(next, now).toLowerCase() }));
  return parts.length > 0 ? (
    <AppText variant="meta" color={theme.color.inkMuted} style={styles.status}>
      {parts.join(' · ')}
    </AppText>
  ) : null;
}

function Earlier({ briefing, subject, now, timeZone }: { briefing: Briefing; subject: Subject; now: number; timeZone: string }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.earlier, open ? styles.earlierOpen : null]}>
      <Tappable style={styles.earlierRow} onPress={() => setOpen(value => !value)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View style={styles.grow}>
          <AppText variant="meta" color={theme.color.inkMuted}>
            {briefingWhen(briefing.at, now)}
          </AppText>
          {open ? null : (
            <AppText variant="body" numberOfLines={2}>
              {briefing.headline}
            </AppText>
          )}
        </View>
        <View style={open ? styles.turned : undefined}>
          <Icon name="chevronDown" size={20} color={theme.color.inkMuted} />
        </View>
      </Tappable>
      {open ? (
        <View style={styles.earlierBody}>
          <BriefingView briefing={briefing} subjectTitle={subject.title} timeZone={timeZone} now={now} fresh={false} latest={false} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * The subject's emoji before its title: a press opens the picker. One the person picked can be
 * handed back to Claude, who picks again on the next search.
 */
function SubjectEmoji({ subject }: { subject: Subject }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const pick = (emoji: string | null): void => {
    setOpen(false);
    if (emoji === subject.emoji && emoji !== null) return;
    setSubjectEmoji(subject.id, emoji);
    if (emoji === null) showSnack(t('Claude picks its emoji on its next search.'));
  };
  return (
    <>
      <Tappable pebble={0} accessibilityRole="button" accessibilityLabel={t('Change the subject’s emoji')} hitSlop={4} onPress={() => setOpen(true)} style={styles.headEmoji}>
        {subject.emoji ? (
          <AppText style={styles.headEmojiChar} allowFontScaling={false}>
            {subject.emoji}
          </AppText>
        ) : (
          <Icon name="newspaper" size={26} color={theme.color.inkMuted} />
        )}
      </Tappable>
      <EmojiSheet visible={open} value={subject.emoji} allowNone={subject.emojiPicked} noneLabel={t('Let Claude choose')} title={t('Subject’s emoji')} onPick={pick} onDismiss={() => setOpen(false)} />
    </>
  );
}

function SubjectView({ state, now, onEdit, onBinned }: { state: SubjectState; now: number; onEdit: () => void; onBinned: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const settings = useLibraryStore(s => s.settings);
  const { subject, briefings } = state;
  const [menu, setMenu] = useState(false);
  const [readBefore] = useState(subject.readAt);
  const latestId = briefings[0]?.id;
  // Read once it has been in front of the eyes: this screen focused (not under the form or Réglages) and the app in front.
  const focused = useIsFocused();
  const [inFront, setInFront] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setInFront(state === 'active'));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!latestId || !focused || !inFront) return;
    const timer = setTimeout(() => markRead(subject.id), READ_AFTER_MS);
    return () => clearTimeout(timer);
  }, [subject.id, latestId, focused, inFront]);
  const claude = useServerFeature('claude');
  // Without a key nothing searches yet: the notice says so, no subject says it is being read.
  const searching = claude && refreshPending(subject);
  const refresh = (): void => {
    refreshSubject(subject.id);
    // Without a key it is searched once one is added, as the notice says: nothing to promise now.
    if (claude) showSnack(t('Claude is searching; the news shows here in a minute or two.'));
  };
  const [latest, ...earlier] = briefings;
  return (
    <View style={styles.subject}>
      <View style={styles.head}>
        <View style={styles.titleRow}>
          <SubjectEmoji subject={subject} />
          <AppText variant="display" accessibilityRole="header" style={styles.title}>
            {subject.title}
          </AppText>
        </View>
        <AppText variant="meta" color={theme.color.inkMuted}>
          {followWords(subject, ringHour(subject, settings), isOver(subject, now, settings.timeZone))}
        </AppText>
        <View style={styles.actions}>
          <Button kind="tonal" icon="refresh" label={t('Refresh')} busy={searching} onPress={refresh} />
          <IconButton icon="more" label={t('More actions')} onPress={() => setMenu(true)} />
        </View>
      </View>
      <Status subject={subject} briefings={briefings} now={now} onRetry={refresh} />
      {latest ? (
        <Organic outline="panel" style={styles.panel}>
          <BriefingView briefing={latest} subjectTitle={subject.title} timeZone={settings.timeZone} now={now} fresh={readBefore === null || latest.at > readBefore} latest />
        </Organic>
      ) : searching ? (
        <Organic outline="panel" style={styles.panel}>
          <ReadingTrack width={120} />
          <AppText variant="body">{t('Claude is searching; the news shows here in a minute or two.')}</AppText>
        </Organic>
      ) : subject.checkedAt !== null ? (
        <EmptyLine glyph="newspaper" text={t('Nothing recent on this subject yet: Claude looks again on its next search.')} />
      ) : null}
      {earlier.length > 0 ? (
        <View style={styles.earlierList}>
          <AppText variant="section" accessibilityRole="header" style={styles.section}>
            {t('Earlier')}
          </AppText>
          {earlier.map(briefing => (
            <Earlier key={briefing.id} briefing={briefing} subject={subject} now={now} timeZone={settings.timeZone} />
          ))}
        </View>
      ) : null}
      <Menu
        visible={menu}
        onDismiss={() => setMenu(false)}
        items={[
          { label: t('Edit'), icon: 'edit', onPress: onEdit },
          {
            label: subject.paused ? t('Resume') : tc('subject', 'Pause'),
            icon: subject.paused ? 'go' : 'pause',
            onPress: () => showUndo(subject.paused ? t('Searched again') : t('Paused: not searched until you resume it'), setPaused(subject.id, !subject.paused)),
          },
          {
            label: subject.notify ? t('Turn notifications off') : t('Turn notifications on'),
            icon: subject.notify ? 'bellOff' : 'bell',
            onPress: () => showUndo(subject.notify ? t('Its news no longer rings') : t('Its news rings again'), setNotify(subject.id, !subject.notify)),
          },
          {
            label: t('Move to bin'),
            icon: 'trash',
            danger: true,
            separatorBefore: true,
            onPress: () => {
              const undo = trashSubject(subject.id);
              onBinned();
              showUndo(t('Subject moved to the bin'), undo);
            },
          },
        ]}
      />
    </View>
  );
}

export function HomeScreen({ navigation, route }: ScreenProps<'Home'>) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const now = useMinute();
  const drawerOpen = useUiStore(selectDrawerOpen);
  const subjects = useLibraryStore(s => s.subjects);
  const briefings = useLibraryStore(s => s.briefings);
  const settings = useLibraryStore(s => s.settings);
  const claude = useServerFeature('claude');
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  const pullToSync = usePullToSync();
  const states = useMemo(() => subjectStates(Object.values(subjects), Object.values(briefings), settings, now), [subjects, briefings, settings, now]);
  const found = useMemo(() => (searching ? searchRadar(Object.values(subjects), Object.values(briefings), query) : []), [searching, subjects, briefings, query]);
  const asked = route.params?.subjectId;
  // A subject asked for (a chip, a notice) and not here (binned elsewhere, or not synced yet) says so, as on the web: never another one in its place.
  const shown = (asked ? states.find(state => state.subject.id === asked) : states[0]) ?? null;

  const show = useCallback((id: string) => navigation.setParams({ subjectId: id }), [navigation]);
  // Opened on the subject first in line (unread first), the home keeps it: marking it read must not
  // bring the next unread one in its place while it is being read.
  const first = asked ? null : (shown?.subject.id ?? null);
  useEffect(() => {
    if (first) show(first);
  }, [first, show]);
  const add = (): void => navigation.navigate('Edit');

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

  const goPlace = (place: DrawerPlace): void => {
    if (place === 'bin') navigation.navigate('Bin');
    else if (place === 'settings') navigation.navigate('Settings');
    else navigation.navigate('Admin');
  };

  let body: React.ReactNode;
  if (searching)
    body = (
      <>
        {found.length > 0 ? (
          <>
            <AppText variant="meta" style={styles.summary} accessibilityLiveRegion="polite">
              {searchSummary(query, found.length)}
            </AppText>
            <View style={styles.list}>
              {found.map(hit => (
                <ListRow
                  key={hit.subject.id}
                  leading={<SubjectMark subject={hit.subject} color={theme.color.ink} />}
                  title={hit.subject.title}
                  supporting={hit.briefing ? `${briefingWhen(hit.briefing.at, now)} · ${hit.briefing.headline}` : undefined}
                  onPress={() => {
                    setQuery('');
                    show(hit.subject.id);
                  }}
                />
              ))}
            </View>
          </>
        ) : (
          <EmptyState scene="search" title={searchSummary(query, 0)} text={APP_WORDS.radar.searchHint} style={styles.empty} />
        )}
      </>
    );
  else if (states.length === 0)
    body = (
      <EmptyState scene="radar" title={t('No subjects followed yet')} text={t('Add what you want to keep up with: a phone, a team, a company, an event.')} style={styles.empty}>
        <Button kind="tonal" icon="plus" label={t('Follow a subject')} onPress={add} />
      </EmptyState>
    );
  else
    body = (
      <>
        <Chips states={states} shown={shown?.subject.id ?? null} onShow={show} onNew={add} />
        {!claude ? (
          <View style={styles.notice}>
            <Icon name="info" size={18} color={theme.color.inkMuted} />
            <AppText variant="meta" color={theme.color.inkMuted} style={styles.grow}>
              {t('Claude searches your subjects once a key is set in the Administration.')}
            </AppText>
          </View>
        ) : null}
        {shown ? (
          <SubjectView key={shown.subject.id} state={shown} now={now} onEdit={() => navigation.navigate('Edit', { id: shown.subject.id })} onBinned={() => navigation.setParams({ subjectId: undefined })} />
        ) : asked && states.length > 0 ? (
          <EmptyLine glyph="newspaper" text={t('This subject is no longer here.')} action={{ label: t('Back to your subjects'), onPress: () => navigation.setParams({ subjectId: undefined }) }} />
        ) : null}
      </>
    );

  return (
    <View style={styles.screen}>
      <Ground />
      <SearchHeader query={query} onQuery={setQuery} onMenu={() => setDrawerOpen(true)} placeholder={APP_WORDS.radar.search} onServer={() => navigation.navigate('Admin', { section: 'server' })} localText={t('Nothing is searched without a server.')} />
      <EdgeScrollView contentContainerStyle={[styles.content, { paddingBottom: FAB_CLEARANCE + 24 }]} keyboardShouldPersistTaps="handled" refreshControl={pullToSync}>
        <SyncLine />
        {body}
      </EdgeScrollView>
      <FabMenu actions={[{ icon: 'plus', label: t('Follow a subject'), onPress: add }]} visible={!searching} />
      <Drawer
        open={drawerOpen}
        shown={shown?.subject.id ?? null}
        onClose={() => setDrawerOpen(false)}
        onSubject={id => {
          setDrawerOpen(false);
          show(id);
        }}
        onNew={() => {
          setDrawerOpen(false);
          add();
        }}
        onPlace={place => {
          setDrawerOpen(false);
          goPlace(place);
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
    // An emoji leads it a little closer to the edge, as an icon leads a chip.
    chipMarked: { paddingLeft: 12, gap: 6 },
    chipOn: { backgroundColor: theme.color.actionContainer, borderColor: 'transparent' },
    chipName: { flexShrink: 1 },
    chipNew: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.color.dashed, ...corners(SHAPES.chip) },
    dot: { width: 7, height: 7, borderRadius: 4 },
    notice: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 12, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: theme.color.paperHigh, ...corners(SHAPES.tab) },
    subject: { gap: 12 },
    head: { paddingHorizontal: 24, paddingTop: 8, gap: 2 },
    // The emoji leads the title's first line (35 high, centred on the 44 button), the title wrapping beside it.
    titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4, marginLeft: -8 },
    title: { flex: 1, paddingTop: 4 },
    headEmoji: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    headEmojiChar: { fontSize: 28, lineHeight: 34, textAlign: 'center', color: theme.color.ink },
    actions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10 },
    status: { marginHorizontal: 24 },
    failed: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 24 },
    panel: { marginHorizontal: 12, paddingHorizontal: 16, paddingVertical: 16, gap: 8, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.hairline, boxShadow: theme.lift.card },
    earlierList: { marginTop: 8, gap: 4 },
    section: { marginHorizontal: 28, marginBottom: 4 },
    earlier: { marginHorizontal: 12, ...corners(SHAPES.tab) },
    earlierOpen: { backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.hairline },
    earlierRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 12, paddingVertical: 8, ...corners(SHAPES.tab) },
    turned: { transform: [{ rotate: '180deg' }] },
    earlierBody: { paddingHorizontal: 12, paddingBottom: 14 },
  });
}
