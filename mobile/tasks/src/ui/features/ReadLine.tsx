/**
 * What a typed line will become, under the field that adds it (the web's quick line does the same):
 * its title, then what was read at its end (« Demain 18:00 », « Chaque lundi », « Suivie », « dans
 * « Courses » »), before it is saved. Nothing while it reads nothing.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { dateShown } from '@unlease/core/services/dates';
import { dateRun } from '@unlease/core/services/richText';
import { findList, listTitle } from '@unlease/tasks/services/lists';
import { readQuickTask } from '@unlease/tasks/services/quickAdd';
import { repeatWords } from '@unlease/tasks/services/repeat';
import { useLibraryStore } from '@app/store/libraryStore';
import { useMinute } from '@shared/app/hooks/useMinute';
import { AppText, Icon } from '@shared/ui/components';
import { useTheme } from '@shared/ui/theme/ThemeProvider';

export function ReadLine({ typed, style }: { typed: string; style?: object }) {
  const theme = useTheme();
  const now = useMinute();
  const lists = useLibraryStore(s => s.lists);
  if (!typed.trim()) return null;
  const read = readQuickTask(typed, now);
  const found: string[] = [];
  if (read.due) {
    const run = dateRun(read.due, read.time);
    if (run) found.push(dateShown(run, now));
  }
  if (read.repeat) found.push(repeatWords(read.repeat));
  if (read.starred) found.push(t('Starred'));
  const into = read.list ? findList(Object.values(lists), read.list) : null;
  if (into) found.push(t('in “{list}”', { list: listTitle(into) }));
  if (found.length === 0 || !read.title) return null;
  return (
    <View style={[styles.line, style]} accessibilityLiveRegion="polite">
      <Icon name="sparkle" size={14} color={theme.color.inkMuted} />
      <AppText variant="meta" color={theme.color.inkMuted} style={styles.text}>
        {t('“{title}”, {found}', { title: read.title, found: found.join(' · ') })}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16 },
  text: { flexShrink: 1 },
});
