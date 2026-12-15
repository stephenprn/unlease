/** Sport's models and services: what both clients and the server's words share. */
import type { Dictionary } from '@unlease/core/i18n';

export const FR_SHARED: Dictionary = {
  // Counts
  'session': 'séance',
  'sessions': 'séances',
  'set': 'série',
  'sets': 'séries',
  'exercise': 'exercice',
  'exercises': 'exercices',
  'routine': 'séance type',
  'routines': 'séances types',
  // Units
  '{seconds} s': '{seconds} s',
  '{minutes} min': '{minutes} min',
  '{hours} h {minutes}': '{hours} h {minutes}',
  '{weight} × {reps}': '{weight} × {reps}',
  '{reps} reps': '{reps} répétitions',
  'level {level}': 'niveau {level}',
  // Exercises
  'Untitled exercise': 'Exercice sans nom',
  'Exercise deleted': 'Exercice supprimé',
  'Untitled routine': 'Séance type sans titre',
  // Records
  'Heaviest': 'Charge maximale',
  'Estimated 1RM': '1RM estimé',
  'Most reps': 'Plus de répétitions',
  'Best set': 'Meilleure série',
  'Longest': 'Plus long',
  'Farthest': 'Plus loin',
  // Charts
  'Heaviest weight': 'Charge maximale',
  'Volume': 'Volume',
  'Time [length]': 'Durée',
  'Distance': 'Distance',
  '3 months': '3 mois',
  '1 year': '1 an',
  'All': 'Tout',
  // History
  'This week': 'Cette semaine',
  'Last week': 'La semaine dernière',
  'Week of {day}': 'Semaine du {day}',
  '{sessions} · {time}': '{sessions} · {time}',
  // Erasing
  'Your sessions': 'Vos séances',
  'No sessions': 'Aucune séance',
  'Your routines': 'Vos séances types',
  'No routines': 'Aucune séance type',
  'Your exercises and machine settings': 'Vos exercices et réglages de machines',
  'Nothing kept': 'Rien de gardé',
  // Réglages
  'Sport [settings]': 'Sport',
  'Weight unit': 'Unité de poids',
  'Rest between sets': 'Repos entre les séries',
  'Start the rest after each set': 'Lancer le repos après chaque série',
  'End of the rest': 'Fin du repos',
  'Sound plays on': 'Le son passe par',
  'When a rest is over, the screen flashes, then the phone vibrates, then a sound plays, each a little stronger, each step for the seconds you choose. Set a step to 0 to leave it out. With headphones only, nothing plays aloud when none are connected.':
    'À la fin d’un repos, l’écran clignote, puis le téléphone vibre, puis un son retentit, chaque étape un peu plus fort, pendant les secondes que vous choisissez. Mettez une étape à 0 pour la passer. Avec « Écouteurs seulement », rien ne sonne à voix haute sans écouteurs branchés.',
};
