/**
 * What Sport's programs add to the dictionary at start, before anything is shown: the design system's
 * French (the look's words, its colours, the emblems' names) and its own (it shows none of the other
 * apps' records).
 */
import { addFrench } from '@unlease/core/i18n';
import { DESIGN_FRENCH } from '@unlease/design/i18n/fr';
import { SPORT_FRENCH } from './fr';

export function addSportFrench(): void {
  addFrench(DESIGN_FRENCH, SPORT_FRENCH);
}
