/** Clock's French for its phone app's screens. Keys are the English exactly as written in `t()` / `tx()`. */
import type { Dictionary } from '@unlease/core/i18n';

export const FR_PHONE: Dictionary = {
  // The alarms
  'It won’t ring on {day}': 'Elle ne sonnera pas le {day}',
  'No server: your alarms stay on this phone.': 'Pas de serveur : les alarmes restent sur ce téléphone.',

  // The editor
  'Hours': 'Heures',
  'Quick choices': 'Choix rapides',
  'Morning or afternoon': 'Matin ou après-midi',
  'Shown as it rings, such as “Train to Lyon”.': 'Affiché quand elle sonne, comme « Train pour Lyon ».',
  'Silent and without vibration, it only shows on the screen.': 'Silencieuse et sans vibreur, elle ne fait que s’afficher.',
  'Skip the next one ({day})': 'Ignorer la prochaine ({day})',
  'It rings again the time after.': 'Elle sonnera de nouveau la fois suivante.',
  'Stop skipping': 'Ne plus ignorer',
  'Phone sound…': 'Son du téléphone…',
  'One of this phone’s alarm sounds': 'Une sonnerie d’alarme de ce téléphone',

  // Réglages: what keeps the alarms from ringing
  'So that your alarms ring': 'Pour que vos alarmes sonnent',
  'Alarms may ring late': 'Les alarmes peuvent sonner en retard',
  'The ringing screen can’t show': 'L’écran de l’alarme ne peut pas s’afficher',
  'The alarm volume is off': 'Le volume des alarmes est coupé',
  'Do Not Disturb silences alarms': 'Ne pas déranger coupe les alarmes',
  '“Alarms ringing” turned down': '« Alarmes qui sonnent » atténuées',
  'The alarm volume is low': 'Le volume des alarmes est bas',

  // Réglages: « Alarmes »
  'Try an alarm': 'Essayer une alarme',
  'An alarm rings in 10 seconds, as yours ring on this phone.': 'Une alarme sonne dans 10 secondes, comme les vôtres sur ce téléphone.',

  // Réglages: « Au réveil »
  'Here': 'Ici',
  'A place': 'Un lieu',
  'Where the phone last was, to a kilometre or so.': 'Là où le téléphone était en dernier, à un kilomètre près.',
  'The location isn’t allowed: the weather is read for the place below.': 'La localisation n’est pas autorisée : la météo est lue pour le lieu ci-dessous.',
  'Otherwise': 'Sinon',
  'Search for a town': 'Rechercher une ville',
  'When the phone says nothing of where it is.': 'Quand le téléphone ne dit pas où il est.',
  'The weather where you are': 'La météo là où vous êtes',
  'Only for the weather as an alarm rings: where the phone last was, to a kilometre or so, goes to your server, which asks for the forecast.': 'Uniquement pour la météo quand une alarme sonne : là où le téléphone était en dernier, à un kilomètre près, part vers votre serveur, qui demande les prévisions.',
  'The location is turned off for this app in Android’s settings.': 'La localisation est désactivée pour cette application dans les paramètres d’Android.',
  'Open settings': 'Ouvrir les paramètres',
  'Without the location, the weather is read for the place below.': 'Sans la localisation, la météo est lue pour le lieu ci-dessous.',
  'Pick a place from the list, so its weather can be found.': 'Choisissez un lieu dans la liste, pour que sa météo soit trouvée.',

  // Réglages: « La veille au soir »
  'A word the evening before when tomorrow’s first event comes too soon after your alarm, with a way to ring earlier.': 'Un mot la veille au soir quand le premier événement du lendemain arrive trop tôt après votre réveil, avec de quoi sonner plus tôt.',
  'Check at {time}': 'Vérifier à {time}',
  'Between your alarm and the first event.': 'Entre votre réveil et le premier événement.',

  '{app} · your alarms, at home': '{app} · vos alarmes, chez vous',
  // The home-screen widget « Prochaine alarme » (mobile/clock/src/app/widgetPayloads.ts).
  'Alarms don’t ring on this phone': 'Les alarmes ne sonnent pas sur ce téléphone',
  'Ringing': 'Sonne',
  'Not on this phone': 'Pas sur ce téléphone',
  // The quiet pass: rows with their values or what to allow, their explanations in the info cards.
  'Without these, an alarm may ring late, unheard, or without its ringing screen, Snooze and Stop. A restricted battery still lets alarms ring: only the notices and the sync wait. Each row opens the page that fixes it.': 'Sans cela, une alarme peut sonner en retard, sans être entendue, ou sans son écran, ni Répéter ni Arrêter. Une batterie restreinte laisse sonner les alarmes : seuls les avis et la synchronisation attendent. Chaque ligne ouvre la page qui règle cela.',
  'Allow alarms in it.': 'Autorisez-y les alarmes.',
  'Let them pop up on screen.': 'Laissez-les s’afficher à l’écran.',
  'Allow full-screen notifications.': 'Autorisez les notifications en plein écran.',
  'Set the volume you want to wake to.': 'Réglez le volume auquel vous voulez vous réveiller.',
  'Raise the alarm volume.': 'Montez le volume des alarmes.',
  'The + button saves the ones you start again and again.': 'Le bouton + garde ceux que vous lancez encore et encore.',
  'The + button adds a city.': 'Le bouton + ajoute une ville.',
  'The + button below sets one.': 'Le bouton + en bas en règle une.',
  'Turn “Ring on this phone” off on a tablet or a second phone: your alarms ring on your other phones. Left ringing, an alarm stops and says it was missed. The notice before an alarm is a quiet notification, to skip it.': 'Désactivez « Sonner sur ce téléphone » sur une tablette ou un second téléphone : vos alarmes sonnent sur vos autres téléphones. Laissée sonner, une alarme s’arrête et indique qu’elle a été manquée. L’avis avant une alarme est une notification discrète, pour l’ignorer.',
  'What a new alarm shows as it rings: the weather, and the day’s first events from your calendar. Each alarm can change it.': 'Ce qu’une nouvelle alarme montre en sonnant : la météo, et les premiers événements du jour de votre agenda. Chaque alarme peut le changer.',
  'In 10 seconds': 'Dans 10 secondes',
};
