/**
 * What Tasks' programs add to the dictionary at start, before anything is shown: the design system's
 * French (the look's words, its colours) and its own (it shows none of the other apps' records).
 */
import { addFrench } from '@unlease/core/i18n';
import { DESIGN_FRENCH } from '@unlease/design/i18n/fr';
import { TASKS_FRENCH } from './fr';

export function addTasksFrench(): void {
  addFrench(DESIGN_FRENCH, TASKS_FRENCH);
}
