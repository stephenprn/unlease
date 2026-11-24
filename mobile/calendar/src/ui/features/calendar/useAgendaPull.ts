/**
 * Agenda's views pulled down: the sync every app's pull asks for, and the subscribed calendars read
 * again by the server (none read in the last minute), their events coming by that sync. Quiet when
 * all went well; a calendar that failed says so on a slip that leads to « Autres agendas ».
 */
import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { readFeedsAgain } from '@app/feedReading';
import { usePullToSync } from '@shared/ui/components';
import type { RootStackParamList } from '../../navigation/types';

export function useAgendaPull(): ReturnType<typeof usePullToSync> {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const onPull = useCallback(() => readFeedsAgain({ quiet: true, see: () => navigation.navigate('Feeds') }), [navigation]);
  return usePullToSync(onPull);
}
