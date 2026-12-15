/**
 * Looking for a place, as Google Calendar does it: a whole screen over the form, the search strip at
 * its top holding the caret (Back at its start, a × to clear at its end), the places under it with
 * all the room above the keyboard, so nothing in the form moves while one is typed. What is offered:
 * with nothing typed, the places this device already used; as words come, « Utiliser « … » » to keep
 * them as written (Enter does the same), the places known that answer them (`clock`), then the
 * server's (`mapPin`, `GET /api/places`, after a short pause, three letters at least), each its name
 * over its detail, OpenStreetMap credited under them. A field that has contacts to offer (`people`)
 * lists their addresses as a group of their own, « Adresses de vos contacts »: the contacts whose
 * name or address answers the words, each its name over its address (a few with nothing typed, when
 * the device has no place of its own yet), as Google Calendar offers them. A place picked, or the words kept, close it and
 * go back to the form; Back or the arrow leave it as it was.
 *
 * One at a time: a field asks (`openPlaceSearch`) and the screen's `PlaceSearchHost`, mounted at its
 * root over everything else, shows it.
 */
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, StyleSheet, TextInput, View } from 'react-native';
import { EdgeScrollView } from './ScrollEdges';
import Animated, { Keyframe } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';

import { t } from '@unlease/core/i18n';
import { knownPlaces, PLACE_QUERY_MIN, placesCredit, type Place } from '@unlease/core/sync/places';
import { foldText } from '@unlease/core/services/search';
import { SHAPES } from '@unlease/design/shapes';

import { findPlaces, placesFound, rememberPicked } from '@shared/app/places';
import { selectServer, useSettingsStore } from '@shared/app/store/settingsStore';
import { accelerate, decelerate, duration } from '../theme/motion';
import { corners } from '../theme/shape';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider';
import type { Theme } from '../theme/theme';
import { variantStyle } from '../theme/typography';
import { AppText } from './AppText';
import { EmptyLine } from './EmptyLine';
import { Ground } from './Ground';
import { IconButton } from './IconButton';
import { ListRow } from './ListRow';
import { useModalLayer } from './useModalLayer';
import { Organic } from './Organic';
import { SEARCH_HEIGHT, SEARCH_TOP } from './SearchHeader';
import { useKeyboardTop } from './useKeyboardVisible';

/** A contact's address, offered by name (« Léa Martin » over « 12 rue des Lilas, Lyon »). */
export interface PersonPlace {
  readonly who: string;
  readonly place: Place;
}

/** The most of a group shown. */
const PEOPLE_SHOWN = 4;

/** What a field asks for. */
export interface PlaceSearchRequest {
  /** What the field holds now: the search starts from it. */
  readonly value: string;
  /** The places this device already used (an event's place), offered first. */
  readonly known: readonly Place[];
  /** The contacts' addresses, a group of their own (Agenda's event, which knows Contacts'). */
  readonly people?: readonly PersonPlace[];
  /** Read out for the screen (« Lieu », « Rue »). */
  readonly label: string;
  /** A place picked (`place`), or the words kept as written (`place` null; empty clears the field). */
  readonly onDone: (text: string, place: Place | null) => void;
}

const usePlaceSearchStore = create<{ readonly request: PlaceSearchRequest | null }>(() => ({ request: null }));

/** Opens the search for a field (the screen must hold a `PlaceSearchHost`). */
export function openPlaceSearch(request: PlaceSearchRequest): void {
  usePlaceSearchStore.setState({ request });
}

function closePlaceSearch(): void {
  usePlaceSearchStore.setState({ request: null });
}

/** A pause after the last key before the server is asked. */
const PAUSE_MS = 300;

type Search = { readonly typed: string; readonly places: readonly Place[]; readonly failed: boolean };

/** The server's places for what is typed: kept per query, asked after a pause, never under three letters. */
function useFoundPlaces(typed: string): Search & { readonly waiting: boolean; readonly asks: boolean } {
  const server = useSettingsStore(selectServer);
  const [search, setSearch] = useState<Search>({ typed: '', places: [], failed: false });
  const query = typed.replace(/\s+/g, ' ').trim();
  const asks = server !== null && query.length >= PLACE_QUERY_MIN;
  useEffect(() => {
    if (!asks || !server || placesFound(query)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      findPlaces(server, query, controller.signal).then(
        places => setSearch({ typed: query, places, failed: false }),
        () => {
          if (!controller.signal.aborted) setSearch({ typed: query, places: [], failed: true });
        },
      );
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [asks, server, query]);
  if (!asks) return { typed: query, places: [], failed: false, waiting: false, asks };
  const found = placesFound(query);
  if (found) return { typed: query, places: found, failed: false, waiting: false, asks };
  return { ...search, waiting: search.typed !== query, asks };
}

/** It rises a little into place over the form, and fades away. */
const IN = new Keyframe({ 0: { opacity: 0, transform: [{ translateY: 24 }] }, 100: { opacity: 1, transform: [{ translateY: 0 }], easing: decelerate } }).duration(duration.medium);
const OUT = new Keyframe({ 0: { opacity: 1 }, 100: { opacity: 0, easing: accelerate } }).duration(duration.short);

function PlaceSearchLayer({ request }: { request: PlaceSearchRequest }) {
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboardTop = useKeyboardTop();
  const [text, setText] = useState(request.value);
  const [height, setHeight] = useState(0);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const found = useFoundPlaces(text);
  const typed = text.replace(/\s+/g, ' ').trim();

  const done = (words: string, place: Place | null): void => {
    if (place) rememberPicked(place);
    closePlaceSearch();
    request.onDone(words, place);
  };

  // Back leaves it as it was.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closePlaceSearch();
      return true;
    });
    return () => subscription.remove();
  }, []);

  // A row is what it reads (its name and its detail): two reading the same are one; the words typed are their own row.
  const { mine, theirs } = useMemo(() => {
    const seen = new Set<string>();
    const fresh = (place: Place): boolean => {
      const key = `${place.name}|${place.detail}`.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    };
    return { mine: knownPlaces(request.known, typed, typed ? 4 : 8).filter(fresh), theirs: found.places.filter(fresh) };
  }, [request.known, typed, found.places]);
  // The contacts whose name or address starts with the words typed; with nothing typed, a few while the device has no place of its own.
  const people = useMemo(() => {
    const all = request.people ?? [];
    const words = foldText(typed).split(/[\s,]+/).filter(Boolean);
    if (words.length === 0) return request.known.length === 0 ? all.slice(0, PEOPLE_SHOWN) : [];
    return all
      .filter(({ who, place }) => {
        const starts = foldText(`${who} ${place.label}`).split(/[\s,'’-]+/);
        return words.every(word => starts.some(start => start.startsWith(word)));
      })
      .slice(0, PEOPLE_SHOWN);
  }, [request.people, request.known.length, typed]);

  const credit = placesCredit(theirs);
  const typedEnough = typed.length >= PLACE_QUERY_MIN;
  const status = !typedEnough
    ? null
    : !found.asks
      ? t('Without a server, only places already used are offered.')
      : found.waiting
        ? t('Looking for places…')
        : found.failed
          ? t('The place search is not answering: the place is kept as written.')
          : theirs.length === 0 && mine.length === 0 && people.length === 0
            ? t('No place found: it is kept as written.')
            : null;
  // Over the whole screen, it is all TalkBack reaches (with the slip) while it is up.
  const layer = useModalLayer(true);
  // The rows keep clear of the keyboard: what lies under it scrolls up.
  const under = keyboardTop !== null && height > 0 ? Math.max(0, height - keyboardTop) : 0;

  return (
    <Animated.View ref={layer} collapsable={false} entering={IN} exiting={OUT} style={styles.layer} onLayout={event => setHeight(event.nativeEvent.layout.height)} accessibilityViewIsModal>
      <Ground />
      <View style={{ paddingTop: insets.top + SEARCH_TOP }}>
        <Organic frost style={styles.strip}>
          <IconButton icon="back" label={t('Back')} onPress={closePlaceSearch} />
          <TextInput
            ref={input}
            value={text}
            onChangeText={setText}
            autoFocus
            placeholder={request.people?.length ? t('Search for a place, an address or a contact') : t('Search for a place or an address')}
            placeholderTextColor={theme.color.inkFaint}
            selectionColor={theme.color.highlight}
            selectionHandleColor={theme.color.focus}
            cursorColor={theme.color.focus}
            autoCorrect={false}
            autoComplete="off"
            importantForAutofill="no"
            returnKeyType="done"
            submitBehavior="blurAndSubmit"
            onSubmitEditing={() => done(typed, null)}
            accessibilityLabel={request.label}
            style={[variantStyle(theme, 'body'), styles.input]}
          />
          {text ? <IconButton icon="close" label={t('Clear')} onPress={() => (setText(''), input.current?.focus())} /> : null}
        </Organic>
      </View>
      <EdgeScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[styles.list, { paddingBottom: under + insets.bottom + 16 }]}>
        {typed ? (
          <ListRow icon="edit" title={t('Use “{place}”', { place: typed })} onPress={() => done(typed, null)} />
        ) : request.value.trim() ? (
          <ListRow icon="close" title={t('Clear the place')} onPress={() => done('', null)} />
        ) : null}
        {mine.map(place => (
          <ListRow key={`k:${place.name}|${place.detail}`} icon="clock" title={place.name} supporting={place.detail || undefined} onPress={() => done(place.label, place)} />
        ))}
        {people.length > 0 ? (
          <>
            <AppText variant="metaStrong" color={theme.color.inkMuted} accessibilityRole="header" style={styles.group}>
              {t('Your contacts’ addresses')}
            </AppText>
            {people.map(({ who, place }) => (
              <ListRow key={`p:${who}|${place.label}`} icon="person" title={who} supporting={place.label} onPress={() => done(place.label, place)} />
            ))}
          </>
        ) : null}
        {/* After the contacts' group, the places found under a name of their own, so they never read as a contact's. */}
        {people.length > 0 && theirs.length > 0 ? (
          <AppText variant="metaStrong" color={theme.color.inkMuted} accessibilityRole="header" style={styles.group}>
            {t('Places')}
          </AppText>
        ) : null}
        {theirs.map(place => (
          <ListRow key={`f:${place.name}|${place.detail}`} icon="mapPin" title={place.name} supporting={place.detail || undefined} onPress={() => done(place.label, place)} />
        ))}
        {status ? <EmptyLine text={status} glyph="info" slot={24} gap={16} style={styles.status} /> : null}
        {credit ? (
          <AppText variant="labelSmall" color={theme.color.inkMuted} style={styles.credit}>
            {credit}
          </AppText>
        ) : null}
      </EdgeScrollView>
    </Animated.View>
  );
}

/** Where a screen shows the place search its fields ask for: at its root, after everything else. */
function PlaceSearchHostComponent() {
  const request = usePlaceSearchStore(s => s.request);
  // Gone with the screen.
  useEffect(() => closePlaceSearch, []);
  return request ? <PlaceSearchLayer request={request} /> : null;
}

export const PlaceSearchHost = memo(PlaceSearchHostComponent);

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    layer: { ...StyleSheet.absoluteFill, backgroundColor: theme.color.wall },
    // The search strip, as at the top of every home: the field's veil, the bar's corners, its outline.
    strip: {
      marginHorizontal: 12,
      height: SEARCH_HEIGHT,
      ...corners(SHAPES.search),
      backgroundColor: theme.color.fieldVeil,
      borderWidth: 1,
      borderColor: theme.color.outline,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 4,
    },
    input: { flex: 1, color: theme.color.ink, paddingVertical: 0, height: SEARCH_HEIGHT - 2 },
    // On the strip's margin: the rows' glyphs under its Back arrow.
    list: { paddingTop: 8, paddingHorizontal: 12 },
    // On the rows' columns (inset 6, padded 10): its glyph in their glyphs' slot, its words on their text.
    status: { paddingHorizontal: 16, paddingVertical: 14 },
    // A group's name over its rows, on their words (16 in, past the 24 slot and its 16).
    group: { paddingLeft: 16 + 24 + 16, paddingRight: 16, paddingTop: 16, paddingBottom: 4 },
    credit: { paddingLeft: 56, paddingRight: 16, paddingTop: 4 },
  });
