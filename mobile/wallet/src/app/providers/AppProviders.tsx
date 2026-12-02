/** Wallet's root: the suite's shell (`AppShell`) around its navigator, the sync following the app in and out of the foreground. */
import React, { useEffect } from 'react';

import { useAppLifecycle } from '@shared/app/hooks/useAppLifecycle';
import { selectOnboarded, useSettingsStore } from '@shared/app/store/settingsStore';
import { AppShell } from '@shared/ui/AppShell';
import { linking, RootNavigator } from '@ui/navigation/RootNavigator';
import { navigate, navigationRef } from '@ui/navigation/navigationRef';
import { FingerprintOffer } from '@ui/features/vault/FingerprintOffer';

import { bootstrap } from '../bootstrap';
import { useNotices } from '../hooks/useNotices';
import { listenForShares, sharedKind } from '../intake';

/** A notification pressed: its item. */
const openItem = (id: string): void => navigate('Item', { id });

function Overlays(): React.ReactElement {
  useAppLifecycle();
  useNotices(openItem);
  // A pass, a ticket's PDF or a card's pictures handed by another app: a new item's form with them.
  const onboarded = useSettingsStore(selectOnboarded);
  useEffect(() => (onboarded ? listenForShares(shared => navigate('Edit', { kind: sharedKind(shared), shared })) : undefined), [onboarded]);
  return <FingerprintOffer />;
}

export function AppProviders(): React.ReactElement {
  return (
    <AppShell app="wallet" bootstrap={bootstrap} linking={linking} navigationRef={navigationRef} overlays={<Overlays />} onSettings={() => navigate('Settings')}>
      <RootNavigator />
    </AppShell>
  );
}
