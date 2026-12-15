/**
 * Sport's drawer, in the suite's frame (`NavDrawer`): « Séance » (the home), « Historique »,
 * « Exercices », then the bin, Réglages and the Administration; the suite's other apps under them.
 */
import React, { memo } from 'react';

import { t } from '@unlease/core/i18n';
import { AdminDrawerItem, DrawerDivider, DrawerItem, NavDrawer } from '@shared/ui/components/NavDrawer';

export type DrawerPlace = 'home' | 'history' | 'exercises' | 'bin' | 'settings' | 'admin';

export interface DrawerProps {
  readonly open: boolean;
  readonly current: DrawerPlace;
  readonly onClose: () => void;
  readonly onPlace: (place: DrawerPlace) => void;
}

function DrawerComponent({ open, current, onClose, onPlace }: DrawerProps) {
  return (
    <NavDrawer open={open} app="sport" onClose={onClose}>
      <DrawerItem label={t('Session')} icon="dumbbell" selected={current === 'home'} onPress={() => onPlace('home')} />
      <DrawerItem label={t('History')} icon="calendar" selected={current === 'history'} onPress={() => onPlace('history')} />
      <DrawerItem label={t('Exercises')} icon="progress" selected={current === 'exercises'} onPress={() => onPlace('exercises')} />
      <DrawerDivider />
      <DrawerItem label={t('Bin')} icon="trash" onPress={() => onPlace('bin')} />
      <DrawerItem label={t('Settings')} icon="settings" onPress={() => onPlace('settings')} />
      <AdminDrawerItem onPress={() => onPlace('admin')} />
    </NavDrawer>
  );
}

export const Drawer = memo(DrawerComponent);
