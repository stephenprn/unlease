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
  // The import of Google Tasks, on both clients
  '{tasks} imported': '{tasks} importées',
  'No Tasks.json in this archive: tick “Tasks” in Google Takeout.': 'Pas de Tasks.json dans cette archive : cochez « Tasks » dans Google Takeout.',
  'Writing the tasks…': 'Écriture des tâches…',
  'Your lists and their tasks, subtasks and days, from Google Takeout.': 'Vos listes et leurs tâches, sous-tâches et dates, depuis Google Takeout.',
  'On a computer, open takeout.google.com, untick everything, then tick “Tasks” alone.': 'Sur un ordinateur, ouvrez takeout.google.com, décochez tout, puis cochez seulement « Tasks ».',
  'They go under “Done” in their lists, with the day they were done.': 'Elles vont sous « Terminées » dans leurs listes, avec le jour où elles ont été faites.',
  'See my tasks': 'Voir mes tâches',
  'This file does not read as Google Tasks’ export.': 'Ce fichier ne se lit pas comme un export de Google Tasks.',
  'Everything that just came in can go again: “Undo” on the message.': 'Tout ce qui vient d’arriver peut repartir : « Annuler » sur le message.',
  'Google emails you a .zip archive: download it.': 'Google vous envoie par e-mail une archive .zip : téléchargez-la.',
  'Import {tasks}': 'Importer {tasks}',
  'Bring the tasks done already': 'Importer les tâches déjà faites',
  'Your Google Tasks': 'Vos tâches Google',
  'From Google Tasks': 'Depuis Google Tasks',
};
