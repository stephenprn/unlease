/**
 * The search: one's events and the calendars shown, by their title, place, description and labels; a
 * series is one result, opened at its next occurrence.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { APP_WORDS } from '@unlease/core/appWords';
import { t } from '@unlease/core/i18n';
import { searchSummary } from '@unlease/core/services/searchWords';
import { searchEvents } from '@unlease/calendar/services/search';
import { upcoming } from '@unlease/calendar/services/occurrences';
import { weekdayDay } from '@unlease/calendar/services/eventText';
import { nameOf } from '@app/mentionNames';
import { useEventsShown } from '@app/shownEvents';
import { useLibraryStore } from '@app/store/libraryStore';

import { AppText, EdgeFlatList, EmptyLine, EmptyState, Ground, ListRow, SearchHeader } from '@shared/ui/components';
import { useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import type { ScreenProps } from '../navigation/types';

export function SearchScreen({ navigation }: ScreenProps<'Search'>) {
  const styles = useThemedStyles(makeStyles);
  // As the views name them: an event known only as busy is found, and listed, as « Occupé ».
  const events = useEventsShown();
  const feeds = useLibraryStore(s => s.feeds);
  const [query, setQuery] = useState('');
  const found = useMemo(() => {
    const state = useLibraryStore.getState();
    return searchEvents(Object.values(events), feeds, query, target => nameOf(state, target) ?? '').slice(0, 100);
  }, [events, feeds, query]);
  const now = Date.now();
  const summary = searchSummary(query, found.length);
  return (
    <View style={styles.screen}>
      <Ground />
      {/* The homes' strip, Back at its start: the same field, placeholder and count in every app. */}
      <SearchHeader query={query} onQuery={setQuery} onBack={() => navigation.goBack()} placeholder={APP_WORDS.calendar.search} focusKey={1} />
      <EdgeFlatList
        data={found}
        keyboardShouldPersistTaps="handled"
        // Scrolling with the events: the count.
        ListHeaderComponent={
          query.trim() && found.length > 0 ? (
            <View style={styles.search}>
              <AppText variant="meta">{summary}</AppText>
            </View>
          ) : undefined
        }
        // As in every app, nothing found is the search's empty state: the count, and what it looks through.
        // Before a word, what it looks through (the other apps show the list it looks in).
        ListEmptyComponent={
          query.trim() ? <EmptyState scene="search" title={summary} text={APP_WORDS.calendar.searchHint} /> : <EmptyLine glyph="search" text={APP_WORDS.calendar.searchHint} style={styles.search} />
        }
        keyExtractor={event => event.id}
        renderItem={({ item }) => {
          // A series opens at its next occurrence, else at its first.
          const next = item.rrule ? upcoming([item], now, 400, 1)[0] : undefined;
          const day = next?.firstDay ?? item.start.slice(0, 10);
          return (
            <ListRow
              title={item.title.trim() || t('Untitled')}
              supporting={[weekdayDay(day), item.place.trim()].filter(Boolean).join(' · ')}
              icon={item.rrule ? 'refresh' : 'calendar'}
              onPress={() => navigation.navigate('Event', { id: item.id, at: next?.occurrence })}
            />
          );
        }}
      />
    </View>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.wall },
    search: { gap: 4, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  });
