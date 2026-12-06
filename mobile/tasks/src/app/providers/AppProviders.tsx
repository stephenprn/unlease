/**
 * Tasks' root: the suite's shell (`AppShell`) around its navigator, the sync following the app in and
 * out of the foreground, the day settled when the app comes back on a later day, its notices kept
 * armed, its widgets drawn again as the records change, and what other apps hand it opened as a new task.
 */
import React, { useCallback, useEffect } from 'react';

import { useAppLifecycle } from '@shared/app/hooks/useAppLifecycle';
import { selectOnboarded, useSettingsStore } from '@shared/app/store/settingsStore';
import { AppShell } from '@shared/ui/AppShell';
import { linking, RootNavigator } from '@ui/navigation/RootNavigator';
import { navigate, navigationRef, pushWhenReady } from '@ui/navigation/navigationRef';
import type { NoticeEvent } from '@platform/notifications';

import { bootstrap } from '../bootstrap';
import { listenForShares } from '../intake';
import { useNotices } from '../hooks/useNotices';
import { useWidgets } from '../hooks/useWidgets';
import { settleDays } from '../store/actions';

/** A notification pressed: its task, the planner or the review. */
const openNotice = (event: NoticeEvent): void => {
  if (event.kind === 'task') navigate('Task', { id: event.taskId });
  else if (event.kind === 'plan') navigate('Plan');
  else if (event.kind === 'review') navigate('Review', { day: event.day });
};

function Overlays(): null {
  const settle = useCallback(() => settleDays(), []);
  useAppLifecycle(settle);
  useNotices(openNotice);
  useWidgets();
  // Text shared to Tasks, words selected elsewhere: the new task's form, filled in, once the app is set up.
  const onboarded = useSettingsStore(selectOnboarded);
  useEffect(() => (onboarded ? listenForShares(draft => pushWhenReady('Task', { title: draft.title, notes: draft.notes })) : undefined), [onboarded]);
  return null;
}

export function AppProviders(): React.ReactElement {
  return (
    <AppShell app="tasks" bootstrap={bootstrap} linking={linking} navigationRef={navigationRef} overlays={<Overlays />} onSettings={() => navigate('Settings')}>
      <RootNavigator />
    </AppShell>
  );
}
