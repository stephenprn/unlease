/**
 * Sport's records as its web app holds them, and what this browser keeps of it (the rest it counts).
 * A leaf: it pulls in none of Sport's screens. Agenda shows the sessions through Sport's package,
 * never through this web app.
 */
import type { AppData } from '@shared/modules';
import { sportProjection } from './app/store/library';
import { loadRest, resetRest } from './app/store/rest';

export const sportData: AppData = {
  id: 'sport',
  projection: sportProjection,
  load: loadRest,
  reset: resetRest,
};
