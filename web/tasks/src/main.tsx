/**
 * Tasks' web app: the shell (`@shared`) with Tasks' module, at `/tasks/`. Its English, the shell's
 * and the design system's, before anything is shown.
 */
import { addTasksFrench } from '@unlease/tasks/i18n';
import { startApp } from '@shared/start';

import { tasksModule } from './module';

addTasksFrench();
void startApp(tasksModule, {
  demo: import.meta.env.MODE === 'demo' || import.meta.env.DEV ? async scene => (await import('@demo/demo')).startDemo(scene) : undefined,
});
