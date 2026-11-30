/**
 * Radar's drawer, in the suite's frame (`NavDrawer`): the subjects followed (the one shown on its
 * wash, a dot at the end of those holding something unread), « Suivre un sujet », then the bin,
 * Réglages and the Administration; the suite's other apps under them.
 */
import React, { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { subjectStates } from '@unlease/radar/services/subjects';
import { useLibraryStore } from '@app/store/libraryStore';
import { useMinute } from '@shared/app/hooks/useMinute';
import { DrawerDivider, DrawerItem, NavDrawer } from '@shared/ui/components/NavDrawer';
import { useTheme } from '@shared/ui/theme/ThemeProvider';

export type DrawerPlace = 'bin' | 'settings' | 'admin';

export interface DrawerProps {
  readonly open: boolean;
  readonly shown: string | null;
  readonly onClose: () => void;
  readonly onSubject: (id: string) => void;
  readonly onNew: () => void;
  readonly onPlace: (place: DrawerPlace) => void;
}

function DrawerComponent({ open, shown, onClose, onSubject, onNew, onPlace }: DrawerProps) {
  const theme = useTheme();
  const now = useMinute();
  const subjects = useLibraryStore(s => s.subjects);
  const briefings = useLibraryStore(s => s.briefings);
  const settings = useLibraryStore(s => s.settings);
  const states = useMemo(() => subjectStates(Object.values(subjects), Object.values(briefings), settings, now), [subjects, briefings, settings, now]);
  return (
    <NavDrawer open={open} app="radar" onClose={onClose}>
      {states.map(({ subject, unread, resting }) => (
        <DrawerItem
          key={subject.id}
          label={subject.title}
          icon={subject.paused ? 'pause' : resting ? 'flag' : 'newspaper'}
          selected={shown === subject.id}
          trailing={unread ? <View style={[styles.dot, { backgroundColor: theme.color.link }]} accessibilityLabel={t('New')} /> : undefined}
          onPress={() => onSubject(subject.id)}
        />
      ))}
      <DrawerItem label={t('Follow a subject')} icon="plus" onPress={onNew} />
      <DrawerDivider />
      <DrawerItem label={t('Bin')} icon="trash" onPress={() => onPlace('bin')} />
      <DrawerItem label={t('Settings')} icon="settings" onPress={() => onPlace('settings')} />
      <DrawerItem label={t('Administration')} icon="server" onPress={() => onPlace('admin')} />
    </NavDrawer>
  );
}

const styles = StyleSheet.create({ dot: { width: 7, height: 7, borderRadius: 4 } });

export const Drawer = memo(DrawerComponent);
