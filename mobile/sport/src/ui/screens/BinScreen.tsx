/** Sport's bin on the phone: the sessions and routines binned, each a week; restored with « Annuler », deleted for good after asking. */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import { formatRelative, plural } from '@unlease/core/services/format';
import { routinesById, sessionLook } from '@unlease/sport/services/history';
import { routineTitle } from '@unlease/sport/services/routines';
import { deleteForGood, emptyBin, restoreRoutine, restoreSession } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { useMinute } from '@shared/app/hooks/useMinute';
import { showSnack } from '@shared/app/store/uiStore';
import { BinList, BinRow, Dialog, EmblemStone, Ground, IconButton, TopBar } from '@shared/ui/components';
import { useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';

import type { ScreenProps } from '../navigation/types';

export function BinScreen({ navigation }: ScreenProps<'Bin'>) {
  const styles = useThemedStyles(makeStyles);
  const now = useMinute();
  const sessions = useLibraryStore(s => s.sessions);
  const routines = useLibraryStore(s => s.routines);
  const byId = useMemo(() => routinesById(Object.values(routines)), [routines]);
  const binned = useMemo(
    () => [
      ...Object.values(routines).filter(routine => routine.trashedAt !== null && routine.deletedAt === null).map(routine => ({ id: routine.id, at: routine.trashedAt! })),
      ...Object.values(sessions).filter(session => session.trashedAt !== null && session.deletedAt === null).map(session => ({ id: session.id, at: session.trashedAt! })),
    ].sort((a, b) => b.at - a.at),
    [routines, sessions],
  );
  const [asking, setAsking] = useState(false);
  return (
    <View style={styles.screen}>
      <Ground />
      <TopBar title={t('Bin')} onBack={() => navigation.goBack()} actions={binned.length > 0 ? <IconButton icon="broom" label={t('Empty the bin')} onPress={() => setAsking(true)} /> : undefined} />
      <BinList
        ids={binned.map(item => item.id)}
        retention={t('Sessions and routines deleted stay here a week.')}
        emptyText={t('Sessions and routines deleted stay here a week.')}
        renderRow={id => {
          const routine = routines[id];
          if (routine) return <BinRow title={routineTitle(routine)} meta={t('Routine')} leading={<EmblemStone id={routine.id} emblem={routine.art} color={routine.color} size={20} width={36} height={36} />} onRestore={() => restoreRoutine(id)} onDelete={() => deleteForGood(id)} />;
          const session = sessions[id];
          if (!session) return null;
          const look = sessionLook(session, byId);
          return <BinRow title={look.title} meta={formatRelative(session.startedAt, now)} leading={<EmblemStone id={session.routineId ?? session.activity} emblem={look.art} color={look.color} size={20} width={36} height={36} />} onRestore={() => restoreSession(id)} onDelete={() => deleteForGood(id)} />;
        }}
      />
      <Dialog
        visible={asking}
        title={t('Empty the bin?')}
        message={t('What is in it is deleted for good, on every device.')}
        confirmLabel={t('Empty the bin')}
        danger
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          const count = emptyBin();
          setAsking(false);
          showSnack(t('Bin emptied: {count}', { count: plural(count, 'item') }), undefined, { tone: 'success' });
        }}
      />
    </View>
  );
}

const makeStyles = (theme: Theme) => StyleSheet.create({ screen: { flex: 1, backgroundColor: theme.color.wall } });
