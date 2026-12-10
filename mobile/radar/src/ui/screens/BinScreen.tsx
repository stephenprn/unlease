/** Radar's bin on the phone: the subjects binned, each a week; restored with « Annuler », deleted for good after asking. */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { formatRelative, plural } from '@unlease/core/services/format';
import { TRASH_RETENTION_DAYS } from '@unlease/radar/models/subject';
import { binnedSubjects } from '@unlease/radar/services/subjects';
import { deleteForGood, emptyBin, restoreSubject } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { useMinute } from '@shared/app/hooks/useMinute';
import { showSnack } from '@shared/app/store/uiStore';
import { BinList, BinRow, Dialog, Ground, IconButton, TopBar } from '@shared/ui/components';
import { SubjectMark } from '../features/SubjectMark';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import type { ScreenProps } from '../navigation/types';

const showUndo = (message: string, undo: () => void): void => void showSnack(message, { label: t('Undo'), run: undo }, { tone: 'success' });

export function BinScreen({ navigation }: ScreenProps<'Bin'>) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const now = useMinute();
  const subjects = useLibraryStore(s => s.subjects);
  const binned = useMemo(() => binnedSubjects(Object.values(subjects)), [subjects]);
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('Bin')} onBack={() => navigation.goBack()} actions={binned.length > 0 ? <IconButton icon="broom" label={t('Empty the bin')} onPress={() => setAsking('all')} /> : undefined} />
      <BinList
        ids={binned.map(subject => subject.id)}
        retention={t('Subjects in the bin are deleted after {days} days, with their summaries.', { days: TRASH_RETENTION_DAYS })}
        emptyText={t('Subjects you bin stay here {days} days, time to change your mind.', { days: TRASH_RETENTION_DAYS })}
        renderRow={id => {
          const subject = subjects[id];
          if (!subject) return null;
          return (
            <BinRow
              title={subject.title}
              meta={t('Binned {when}', { when: formatRelative(subject.trashedAt ?? now, now) })}
              leading={<SubjectMark subject={subject} color={theme.color.inkMuted} />}
              onRestore={() => showUndo(t('Subject restored'), restoreSubject(id))}
              onDelete={() => setAsking(id)}
            />
          );
        }}
      />
      <Dialog
        visible={asking !== null}
        title={asking === 'all' ? t('Empty the bin?') : t('Delete for good?')}
        message={asking === 'all' ? t('The subjects and their summaries go for good, on every device.') : t('The subject and its summaries go for good, on every device.')}
        confirmLabel={asking === 'all' ? t('Empty') : t('Delete')}
        danger
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          if (asking === 'all') showSnack(t('Bin emptied: {count}', { count: plural(emptyBin(), 'subject') }), undefined, { tone: 'success' });
          else if (asking) {
            deleteForGood(asking);
            showSnack(t('Subject deleted for good'), undefined, { tone: 'success' });
          }
          setAsking(null);
        }}
      />
    </View>
  );
}

const makeStyles = (theme: Theme) => StyleSheet.create({ screen: { flex: 1, backgroundColor: theme.color.wall } });
