/** French for the phones' shared code alone (`mobile/shared`): the short lines of the quiet settings. Keys are the English exactly as written in `t()` / `tx()`, single-quoted, one per line. */
import type { Dictionary } from '..';

export const FR_PHONE_SHELL: Dictionary = {
  'Under “Battery”, choose “Optimized” or “Unrestricted”.': 'Dans « Batterie », choisissez « Optimisée » ou « Sans restriction ».',
  'Allow unrestricted data usage.': 'Autorisez l’utilisation des données sans restriction.',
  'While the app is closed, Android stops its sync. Each row opens the page that fixes it.': 'Tant que l’application est fermée, Android empêche sa synchronisation. Chaque ligne ouvre la page qui règle cela.',
  'While the app is closed, Android stops its sync and holds back its notifications. Each row opens the page that fixes it.': 'Tant que l’application est fermée, Android empêche sa synchronisation et retient ses notifications. Chaque ligne ouvre la page qui règle cela.',
  'Allow them in Android’s settings.': 'Autorisez-les dans les réglages d’Android.',
  'Allow “Alarms & reminders”.': 'Autorisez « Alarmes et rappels ».',
  'Let the app start and run in the background.': 'Laissez l’application démarrer et s’exécuter en arrière-plan.',
  'Keeps the app ready to ring.': 'Garde l’application prête à sonner.',
  'Android can hold notifications back or let them ring late. Each row opens the page that fixes it.': 'Android peut retenir les notifications ou les faire sonner en retard. Chaque ligne ouvre la page qui règle cela.',
  'Under “Permissions”, allow it.': 'Dans « Autorisations », autorisez-le.',
  'Battery “Restricted”: sync stops while the app is closed.': 'Batterie « Restreinte » : la synchronisation s’arrête tant que l’application est fermée.',
  'Data Saver: sync stops while the app is closed.': 'Économiseur de données : la synchronisation s’arrête tant que l’application est fermée.',
  'Agenda’s week and Clock’s “Workdays” follow them.': 'La semaine d’Agenda et « Jours travaillés » de Clock les suivent.',
  'No key': 'Aucune clé',

  // Accounts on the phone (the web's words are `accounts.ts`).
  'No account: everything stays on this phone': 'Pas de compte : tout reste sur ce téléphone',
  'Sign out of this app?': 'Se déconnecter de cette application ?',
  '{changes} not sent yet will be lost. Your data stays on the server; this app forgets it until you sign in again.': '{changes} pas encore envoyées seront perdues. Vos données restent sur le serveur ; cette application les oublie jusqu’à votre prochaine connexion.',
  'Your data stays on the server; this app forgets it until you sign in again.': 'Vos données restent sur le serveur ; cette application les oublie jusqu’à votre prochaine connexion.',
  'Your server has accounts now: sign in with yours, so each person keeps their own data and this phone can be signed out on its own.': 'Votre serveur a désormais des comptes : connectez-vous avec le vôtre, pour que chacun garde ses propres données et que ce téléphone puisse être déconnecté à part.',
  'Copy refused by the phone': 'Copie refusée par le téléphone',
  'Your password': 'Votre mot de passe',
  'The one you sign in with.': 'Celui avec lequel vous vous connectez.',
  'This setting is kept on a server, for all your devices: this phone has none.': 'Ce réglage est gardé sur un serveur, pour tous vos appareils : ce téléphone n’en a pas.',
};
