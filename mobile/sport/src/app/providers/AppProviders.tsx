/** Sport's root: the suite's shell (`AppShell`) around its navigator, the sync following the app in and out of the foreground, the engine handed the session running, the rest's end flashing over everything. */
import React, { useEffect } from 'react';

import { useAppLifecycle } from '@shared/app/hooks/useAppLifecycle';
import { AppShell } from '@shared/ui/AppShell';
import { RestFlash } from '@ui/features/RestFlash';
import { linking, RootNavigator } from '@ui/navigation/RootNavigator';
import { navigate, navigationRef } from '@ui/navigation/navigationRef';

import { bootstrap } from '../bootstrap';
import { followEngine } from '../engine';

function Overlays(): React.ReactElement {
  useAppLifecycle();
  useEffect(() => followEngine(), []);
  return <RestFlash />;
}

export function AppProviders(): React.ReactElement {
  return (
    <AppShell app="sport" bootstrap={bootstrap} linking={linking} navigationRef={navigationRef} overlays={<Overlays />} onSettings={() => navigate('Settings')}>
      <RootNavigator />
    </AppShell>
  );
}
