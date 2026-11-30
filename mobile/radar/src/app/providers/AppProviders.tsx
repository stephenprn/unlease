/** Radar's root: the suite's shell (`AppShell`) around its navigator, the sync following the app in and out of the foreground, its news kept armed. */
import React from 'react';

import { useAppLifecycle } from '@shared/app/hooks/useAppLifecycle';
import { AppShell } from '@shared/ui/AppShell';
import { linking, RootNavigator } from '@ui/navigation/RootNavigator';
import { navigate, navigationRef } from '@ui/navigation/navigationRef';

import { bootstrap } from '../bootstrap';
import { useNotices } from '../hooks/useNotices';

/** A notification pressed: its subject. */
const openSubject = (subjectId: string): void => navigate('Home', { subjectId });

function Overlays(): null {
  useAppLifecycle();
  useNotices(openSubject);
  return null;
}

export function AppProviders(): React.ReactElement {
  return (
    <AppShell app="radar" bootstrap={bootstrap} linking={linking} navigationRef={navigationRef} overlays={<Overlays />} onSettings={() => navigate('Settings')}>
      <RootNavigator />
    </AppShell>
  );
}
