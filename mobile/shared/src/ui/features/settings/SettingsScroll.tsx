/**
 * Réglages' scroll, landing on the section a search asked for (the `Settings` screen's `section`,
 * `core/services/settingsSearch`): each section with an `anchor` says where it lies as it is laid
 * out, and the scroll goes to the one asked for, following it while the sections above it settle
 * (a status read, a list filled), until the person moves the scroll themself.
 *
 * Given `search` (Réglages' own screen), it opens with Réglages' search field: while words are
 * typed, the places they name stand in for the sections (`SettingsMatches`); Back clears the words
 * first. A place of Réglages itself lets go of the words and lands on its section; any other opens
 * through the screen's `onOpen`.
 */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { BackHandler, ScrollView, type LayoutChangeEvent, type ScrollViewProps } from 'react-native';

import { ScrollEdges, splitScrollStyle } from '../../components/ScrollEdges';
import { SettingsMatches, settingsScreenOf, SettingsSearchField, type PhoneSettingsPlace, type SettingsSearchProps } from './SettingsMatches';

type Report = (anchor: string, y: number) => void;

const AnchorContext = createContext<Report | null>(null);

/** Over the section landed on, the room the screen's list keeps at its top (its 12 of padding). */
const LAND_GAP = 12;

export function SettingsScroll({ section, search, children, onScrollBeginDrag, style, ...props }: ScrollViewProps & { readonly section?: string | null; readonly search?: SettingsSearchProps }) {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const moved = useRef(false);
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  // Where to land: the screen's `section`, or a place of Réglages found by its own search.
  const [landing, setLanding] = useState<string | null | undefined>(section);
  useEffect(() => {
    setLanding(section);
    moved.current = false;
  }, [section]);
  const report = useCallback(
    (anchor: string, y: number) => {
      if (anchor !== landing || moved.current) return;
      // After this layout pass, so the content is as tall as it will be drawn.
      requestAnimationFrame(() => scroll.current?.scrollTo({ y: Math.max(0, y - LAND_GAP), animated: false }));
    },
    [landing],
  );

  // Back lets go of the words before it leaves Réglages.
  useEffect(() => {
    if (!searching) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setQuery('');
      return true;
    });
    return () => subscription.remove();
  }, [searching]);

  const open = (place: PhoneSettingsPlace): void => {
    setQuery('');
    if (settingsScreenOf(place) !== 'Settings') {
      search?.onOpen(place);
      return;
    }
    // Here: the sections come back and the one found is landed on as it is laid out again.
    moved.current = false;
    if (place.section) setLanding(place.section);
    else scroll.current?.scrollTo({ y: 0, animated: false });
  };

  const { outer, inner } = splitScrollStyle(style);
  return (
    <AnchorContext.Provider value={report}>
      <ScrollEdges style={outer}>
        <ScrollView
          ref={scroll}
          style={inner}
          // A place found is pressed with the keyboard still up.
          keyboardShouldPersistTaps={search ? 'handled' : undefined}
          {...props}
          onScrollBeginDrag={event => {
            moved.current = true;
            onScrollBeginDrag?.(event);
          }}
        >
          {search ? <SettingsSearchField query={query} onQuery={setQuery} /> : null}
          {search && searching ? <SettingsMatches query={query} own={search.own} onOpen={open} /> : children}
        </ScrollView>
      </ScrollEdges>
    </AnchorContext.Provider>
  );
}

/** A section's own layout, told to the scroll it lies in, when it is one a search can land on. */
export function useAnchorLayout(anchor: string | undefined): ((event: LayoutChangeEvent) => void) | undefined {
  const report = useContext(AnchorContext);
  if (!anchor || !report) return undefined;
  return event => report(anchor, event.nativeEvent.layout.y);
}
