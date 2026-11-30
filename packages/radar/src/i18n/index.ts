/**
 * What Radar's programs add to the dictionary at start, before anything is shown: its own French
 * (it shows none of the other apps' records).
 */
import { addFrench } from '@unlease/core/i18n';
import { RADAR_FRENCH } from './fr';

export function addRadarFrench(): void {
  addFrench(RADAR_FRENCH);
}
