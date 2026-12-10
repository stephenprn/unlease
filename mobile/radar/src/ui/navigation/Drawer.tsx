/**
 * Radar's drawer, in the suite's frame (`NavDrawer`): the subjects followed, each by its emoji (the
 * one shown on its wash, a dot at the end of those holding something unread, a paused or finished
 * one receded with its state at its end), « Suivre un sujet », then the bin,
 * Réglages and the Administration; the suite's other apps under them.
 */
import React, { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { subjectStates } from '@unlease/radar/services/subjects';
import { useLibraryStore } from '@app/store/libraryStore';
import { useMinute } from '@shared/app/hooks/useMinute';
import { DrawerDivider, DrawerItem, NavDrawer } from '@shared/ui/components/NavDrawer';
import { Icon } from '@shared/ui/components';
import { useTheme } from '@shared/ui/theme/ThemeProvider';
import { SubjectMark } from '../features/SubjectMark';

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
      {states.map(({ subject, unread, resting }) => {
        const selected = shown === subject.id;
        const ink = selected ? theme.color.onActionContainer : theme.color.ink;
        return (
          <DrawerItem
            key={subject.id}
            label={subject.title}
            leading={<SubjectMark subject={subject} color={ink} solid={selected} recede={resting} />}
            selected={selected}
            trailing={
              unread || resting ? (
                <View style={styles.trailing}>
                  {resting ? <Icon name={subject.paused ? 'pause' : 'flag'} size={18} color={selected ? ink : theme.color.inkMuted} /> : null}
                  {unread ? <View style={[styles.dot, { backgroundColor: theme.color.link }]} accessibilityLabel={t('New')} /> : null}
                </View>
              ) : undefined
            }
            onPress={() => onSubject(subject.id)}
          />
        );
      })}
      <DrawerItem label={t('Follow a subject')} icon="plus" onPress={onNew} />
      <DrawerDivider />
      <DrawerItem label={t('Bin')} icon="trash" onPress={() => onPlace('bin')} />
      <DrawerItem label={t('Settings')} icon="settings" onPress={() => onPlace('settings')} />
      <DrawerItem label={t('Administration')} icon="server" onPress={() => onPlace('admin')} />
    </NavDrawer>
  );
}

const styles = StyleSheet.create({
  trailing: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});

export const Drawer = memo(DrawerComponent);
