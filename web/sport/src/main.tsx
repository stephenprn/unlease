/**
 * Sport's web app: the shell (`@shared`) with Sport's module, at `/sport/`. Its English, the shell's
 * and the design system's, before anything is shown.
 */
import { addSportFrench } from '@unlease/sport/i18n';
import { startApp } from '@shared/start';

import { sportModule } from './module';

addSportFrench();
void startApp(sportModule, {
  demo: import.meta.env.MODE === 'demo' || import.meta.env.DEV ? async scene => (await import('@demo/demo')).startDemo(scene) : undefined,
});
