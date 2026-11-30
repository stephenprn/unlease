/**
 * Radar's web app: the shell (`@shared`) with Radar's module, at `/radar/`. Its English, the
 * shell's and the design system's, before anything is shown.
 */
import { addRadarFrench } from '@unlease/radar/i18n';
import { startApp } from '@shared/start';

import { radarModule } from './module';

addRadarFrench();
void startApp(radarModule, {
  demo: import.meta.env.MODE === 'demo' || import.meta.env.DEV ? async scene => (await import('@demo/demo')).startDemo(scene) : undefined,
});
