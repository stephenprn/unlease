/** « Effacer des données » for Radar (the suite's `EraseScreen`): the subjects with their summaries, or the summaries alone. */
import React, { useMemo } from 'react';

import { eraseParts } from '@unlease/radar/services/erase';
import { eraseRadar } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { EraseScreen as SuiteErase } from '@shared/ui/screens/EraseScreen';

import type { ScreenProps } from '../navigation/types';

export function EraseScreen({ navigation }: ScreenProps<'Erase'>) {
  const subjects = useLibraryStore(s => s.subjects);
  const briefings = useLibraryStore(s => s.briefings);
  const parts = useMemo(() => eraseParts(Object.values(subjects), Object.values(briefings)), [subjects, briefings]);
  return <SuiteErase app="radar" parts={parts} run={chosen => eraseRadar(chosen)} onBack={() => navigation.goBack()} onDone={() => navigation.reset({ index: 0, routes: [{ name: 'Home' }] })} />;
}
