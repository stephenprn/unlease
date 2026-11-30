/** French for Radar's models and services, both clients'. Keys are the English exactly as written in `t()` / `tx()`. */
import type { Dictionary } from '@unlease/core/i18n';

export const FR_SHARED: Dictionary = {
  // How often
  'Every 6 hours': 'Toutes les 6 heures',
  'Twice a day': 'Deux fois par jour',
  'Every day': 'Chaque jour',
  'Every other day': 'Un jour sur deux',
  'Every week': 'Chaque semaine',
  'Only when I ask': 'Seulement quand je le demande',
  'About {cost} per search': 'Environ {cost} par recherche',
  'About {cost} a month': 'Environ {cost} par mois',
  // Erasing
  'Subjects': 'Sujets',
  'No subjects': 'Aucun sujet',
  '{subjects}, with their summaries': '{subjects}, avec leurs résumés',
  'Summaries only': 'Les résumés seulement',
  'No summaries': 'Aucun résumé',
  '{summaries}; the subjects stay': '{summaries} ; les sujets restent',
  'subject': 'sujet',
  'subjects': 'sujets',
  'summary': 'résumé',
  'summaries': 'résumés',
  // Réglages
  'News': 'Actualité',
  'Notification hour': 'Heure des notifications',
  'Notify on this phone': 'Notifier sur ce téléphone',
  // The server's reasons a search failed (`server/src/apps/radar`)
  'Claude has no key: add one in the Administration.': 'Claude n’a pas de clé : ajoutez-en une dans l’administration.',
  'Search refused by Claude': 'Recherche refusée par Claude',
  'Search too long': 'Recherche trop longue',
  'Search error': 'Erreur de la recherche',
  // Days and how a subject is followed
  'Today {time}': 'Aujourd’hui {time}',
  'Yesterday {time}': 'Hier {time}',
  'Followed until {day}': 'Suivi jusqu’au {day}',
  'Paused': 'En pause',
  'notified at {hour}': 'notifié à {hour}',
  'until {day}': 'jusqu’au {day}',
};
