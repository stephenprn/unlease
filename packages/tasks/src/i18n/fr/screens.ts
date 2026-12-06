/**
 * Tasks' screens, the words both clients show. A word another app already translates otherwise (its
 * « Terminé ») takes a context here (`Done [task]`: a task is feminine), so neither overrides the other.
 */
import type { Dictionary } from '@unlease/core/i18n';

export const FR_SCREENS: Dictionary = {
  'Done [task]': 'Faite',
  'Coming up [tasks]': 'Bientôt',
  'This list was deleted, or has not reached this device yet.': 'Cette liste a été supprimée, ou n’est pas encore arrivée sur cet appareil.',
  'This task was deleted, or has not reached this device yet.': 'Cette tâche a été supprimée, ou n’est pas encore arrivée sur cet appareil.',
};
