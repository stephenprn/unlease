/** « Effacer des données » for Tasks (the suite's `EraseScreen`): the tasks with every list but the first, or the history of the days. */
import React, { useMemo } from 'react';

import { eraseParts } from '@unlease/tasks/services/erase';
import { eraseTasks } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { EraseScreen as SuiteErase } from '@shared/ui/screens/EraseScreen';

import type { ScreenProps } from '../navigation/types';

export function EraseScreen({ navigation }: ScreenProps<'Erase'>) {
  const tasks = useLibraryStore(s => s.tasks);
  const lists = useLibraryStore(s => s.lists);
  const days = useLibraryStore(s => s.days);
  const parts = useMemo(() => eraseParts(Object.values(tasks), Object.values(lists), Object.values(days)), [tasks, lists, days]);
  return <SuiteErase app="tasks" parts={parts} run={chosen => eraseTasks(chosen)} onBack={() => navigation.goBack()} onDone={() => navigation.reset({ index: 0, routes: [{ name: 'Home' }] })} />;
}
