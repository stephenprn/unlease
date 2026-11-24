/**
 * Pulling a home's list down asks for a sync, in every app and every view: the spinner turns in the
 * focus ink on paper for a moment (a sync answers in the background; its line says what came of it).
 * An app may add its own work to the pull (Agenda: its subscriptions read again by the server): the
 * spinner then turns until it ends too, never longer than `PULL_WAIT_MAX_MS`.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl } from 'react-native';

import { requestSync } from '@shared/app/sync/syncManager';

import { useTheme } from '../theme/ThemeProvider';

/** How long the spinner turns: long enough to be seen, never a wait on the sync itself. */
export const PULL_SPIN_MS = 900;

/** The longest the spinner waits on an app's own work; what it says comes later on its slip. */
export const PULL_WAIT_MAX_MS = 10_000;

/** The `RefreshControl` element for a scroller's `refreshControl`, themed as every list's; `onPull` is the app's own work. */
export function usePullToSync(onPull?: () => Promise<unknown>): React.ReactElement<React.ComponentProps<typeof RefreshControl>> {
  const theme = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Each pull's number: the work of an earlier one ending stops nothing (nor anything once unmounted).
  const pull = useRef(0);
  useEffect(
    () => () => {
      pull.current += 1;
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    requestSync();
    if (timer.current) clearTimeout(timer.current);
    const started = Date.now();
    const mine = (pull.current += 1);
    const stop = (): void => {
      if (mine !== pull.current) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setRefreshing(false), Math.max(0, PULL_SPIN_MS - (Date.now() - started)));
    };
    if (!onPull) {
      stop();
      return;
    }
    // Whichever comes first: the work's end (after the spinner's least), or the longest wait.
    timer.current = setTimeout(() => setRefreshing(false), PULL_WAIT_MAX_MS);
    onPull().then(stop, stop);
  }, [onPull]);
  return <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[theme.color.focus]} progressBackgroundColor={theme.color.paper} />;
}
