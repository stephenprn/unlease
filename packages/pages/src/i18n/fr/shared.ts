/** French for Pages' words its two clients share. Keys are the English exactly as written in `t()` / `tx()`, single-quoted, one per line. */
import type { Dictionary } from '@unlease/core/i18n';

export const FR_SHARED: Dictionary = {
  'Calendar': 'Agenda',
  'Events shown': 'Événements montrés',
  'Label': 'Libellé',
  'All events': 'Tous les événements',
  '{count} d': '{count} j',
  'Days shown': 'Jours montrés',
  'Nothing planned in the next {count} days.': 'Rien de prévu les {count} prochains jours.',
  'Your next events, a label’s or all of them': 'Vos prochains événements, ceux d’un libellé ou tous',
  'This event no longer exists.': 'Cet événement n’existe plus.',
  'A page, a contact, an event, a note, a collection or a link': 'Une page, un contact, un événement, une note, une collection ou un lien',
  'Open the calendar': 'Ouvrir l’agenda',
  'Pages, contacts, events, notes, collections, links and dates': 'Pages, contacts, événements, notes, collections, liens et dates',
  'Event': 'Événement',
  // « [[ » with nothing typed and no other page (both clients)
  'No other page yet.': 'Aucune autre page pour l’instant.',
  // A select column's options, none yet (both clients)
  'Type an option’s name to create it.': 'Tapez le nom d’une option pour la créer.',
  // A code block's language search finding none (both clients)
  'No language matches.': 'Aucun langage ne correspond.',
  // A link's or an embed's address that cannot be read (both clients)
  'That isn’t an address: type for example example.org or https://example.org/page.': 'Ce n’est pas une adresse : tapez par exemple example.org ou https://example.org/page.',
  // Protected pages, and Carnet's protected notes shown here (both clients)
  'A page above this one is protected: it opens with the password.': 'Une page au-dessus de celle-ci est protégée : elle s’ouvre avec le mot de passe.',
  'Choose the password that will protect this page.': 'Choisissez le mot de passe qui protégera cette page.',
  'Page protected: it is now in Protected': 'Page protégée : elle est maintenant dans Protégées',
  'Protect with a password': 'Protéger par mot de passe',
  'Protected by a password': 'Protégée par mot de passe',
  'Protected link': 'Lien protégé',
  'Remove the protection': 'Retirer la protection',
  'This note is protected: it opens in {app} with the password.': 'Cette note est protégée : elle s’ouvre dans {app} avec le mot de passe.',
  'This page is protected: it opens with the password.': 'Cette page est protégée : elle s’ouvre avec le mot de passe.',
  'This page no longer asks for the password': 'Cette page ne demande plus le mot de passe',
  // Pages' protected section (both clients)
  'Protected page': 'Page protégée',
  'No protected pages': 'Aucune page protégée',
  'Protect a page from its menu: it then shows only here, behind the password.': 'Protégez une page depuis son menu : elle n’apparaît alors qu’ici, derrière le mot de passe.',
  'Your protected pages open with the password.': 'Vos pages protégées s’ouvrent avec le mot de passe.',
  'Your protected pages open with your fingerprint or the password.': 'Vos pages protégées s’ouvrent avec votre empreinte ou le mot de passe.',
  'The protected section keeps pages behind a password, out of the tree, search and the other apps.': 'La section protégée garde des pages derrière un mot de passe, hors de l’arborescence, de la recherche et des autres applications.',
  'Choose the password that keeps your protected pages.': 'Choisissez le mot de passe qui garde vos pages protégées.',
  'Its pages go back where they were among your others, where anyone holding this device sees them.': 'Ses pages reprennent leur place parmi les autres, là où quiconque tient cet appareil les voit.',
  'Page back among your pages': 'Page revenue parmi vos pages',
  'Pages back among your pages': 'Pages revenues parmi vos pages',
  'Each person keeps the page where they like among their own.': 'Chacun range la page où il veut parmi les siennes.',
  '{owner} shares this page with you: you can view it.': '{owner} vous partage cette page : vous pouvez la voir.',
};
