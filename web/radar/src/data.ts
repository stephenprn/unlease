/**
 * Radar's records as its web app holds them. A leaf: it pulls in none of Radar's screens. No other
 * app shows subjects, so no other app installs it.
 */
import type { AppData } from '@shared/modules';
import { radarProjection } from './app/store/library';

export const radarData: AppData = {
  id: 'radar',
  projection: radarProjection,
};
