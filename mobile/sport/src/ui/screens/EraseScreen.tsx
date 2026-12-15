/** « Effacer des données » for Sport (the suite's `EraseScreen`): the sessions, the routines, one's own exercises and machine settings. */
import React, { useMemo } from 'react';

import { eraseParts } from '@unlease/sport/services/erase';
import { eraseSport } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { EraseScreen as SuiteErase } from '@shared/ui/screens/EraseScreen';

import type { ScreenProps } from '../navigation/types';

export function EraseScreen({ navigation }: ScreenProps<'Erase'>) {
  const sessions = useLibraryStore(s => s.sessions);
  const routines = useLibraryStore(s => s.routines);
  const exercises = useLibraryStore(s => s.exercises);
  const parts = useMemo(() => eraseParts(Object.values(sessions), Object.values(routines), Object.values(exercises)), [sessions, routines, exercises]);
  return <SuiteErase app="sport" parts={parts} run={chosen => eraseSport(chosen)} onBack={() => navigation.goBack()} onDone={() => navigation.reset({ index: 0, routes: [{ name: 'Home' }] })} />;
}
