/**
 * Tasks' drawer, in the suite's frame (`NavDrawer`): « Ma journée », « Suivies », the tasks that come
 * back and the history, then the lists (the one shown on its wash, each with its open count, a shared
 * one with the faces of who else has it) and
 * « Nouvelle liste »; then the bin, Réglages and the Administration; the suite's other apps under them.
 */
import React, { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { listsInOrder, listTitle, openCount } from '@unlease/tasks/services/lists';
import { useLibraryStore } from '@app/store/libraryStore';
import { AppText, Icon } from '@shared/ui/components';
import { AdminDrawerItem, DrawerDivider, DrawerHeading, DrawerItem, NavDrawer } from '@shared/ui/components/NavDrawer';
import { RootFaces } from '@shared/ui/features/sharing/ShareSheet';
import { useTheme } from '@shared/ui/theme/ThemeProvider';

import type { HomePlace } from './types';

export type DrawerPlace = 'routines' | 'history' | 'bin' | 'settings' | 'admin';

export interface DrawerProps {
  readonly open: boolean;
  readonly shown: HomePlace | null;
  readonly onClose: () => void;
  readonly onHome: (place: HomePlace) => void;
  readonly onNewList: () => void;
  readonly onPlace: (place: DrawerPlace) => void;
}

function DrawerComponent({ open, shown, onClose, onHome, onNewList, onPlace }: DrawerProps) {
  const theme = useTheme();
  const lists = useLibraryStore(s => s.lists);
  const tasks = useLibraryStore(s => s.tasks);
  const ordered = useMemo(() => listsInOrder(Object.values(lists)), [lists]);
  const all = useMemo(() => Object.values(tasks), [tasks]);
  return (
    <NavDrawer open={open} app="tasks" onClose={onClose}>
      <DrawerItem label={t('My day')} icon="sun" selected={shown === 'today'} onPress={() => onHome('today')} />
      <DrawerItem label={t('Starred')} icon="star" selected={shown === 'starred'} onPress={() => onHome('starred')} />
      <DrawerItem label={t('Recurring')} icon="refresh" onPress={() => onPlace('routines')} />
      <DrawerItem label={t('History')} icon="calendar" onPress={() => onPlace('history')} />
      <DrawerDivider />
      <DrawerHeading title={t('Lists')} />
      {ordered.map(list => {
        const count = openCount(list.id, all);
        return (
          <DrawerItem
            key={list.id}
            label={listTitle(list)}
            icon="list"
            selected={shown === `list:${list.id}`}
            trailing={
              <View style={styles.end}>
                <RootFaces type="taskList" id={list.id} />
                {count > 0 ? (
                  <AppText variant="labelSmall" color={theme.color.inkMuted}>
                    {count}
                  </AppText>
                ) : null}
              </View>
            }
            onPress={() => onHome(`list:${list.id}`)}
          />
        );
      })}
      <DrawerItem label={t('New list')} leading={<Icon name="plus" size={24} color={theme.color.link} />} onPress={onNewList} />
      <DrawerDivider />
      <DrawerItem label={t('Bin')} icon="trash" onPress={() => onPlace('bin')} />
      <DrawerItem label={t('Settings')} icon="settings" onPress={() => onPlace('settings')} />
      <AdminDrawerItem onPress={() => onPlace('admin')} />
    </NavDrawer>
  );
}

// A shared list's faces, then its count, at the row's end.
const styles = StyleSheet.create({ end: { flexDirection: 'row', alignItems: 'center', gap: 8 } });

export const Drawer = memo(DrawerComponent);
