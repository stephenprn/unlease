/** From the root: the widgets kept in step with the library, and drawn again as the day turns (their day, their plan). */
import { useEffect } from 'react';

import { useMinute } from '@shared/app/hooks/useMinute';
import { todayOf } from '@unlease/tasks/services/days';

import { refreshWidgets, startWidgets } from '../widgets';

export function useWidgets(): void {
  const today = todayOf(useMinute());
  useEffect(() => startWidgets(), []);
  useEffect(() => refreshWidgets(), [today]);
}
