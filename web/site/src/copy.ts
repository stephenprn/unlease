/**
 * The website's words, in English (the default, at the site's root) and in French (`/fr/`). One
 * object per language with the same shape, so a sentence missing in one is a type error. Facts come
 * from the README: a claim changed there changes here.
 *
 * French keeps its no-break spaces before a colon and inside « ».
 */
import { SUITE_NAME, type AppId } from '@unlease/core/apps';

export const LOCALES = ['en', 'fr'] as const;
export type Locale = (typeof LOCALES)[number];

export interface AppCopy {
  /** Google's app it stands in place of, and its short name for a card. */
  readonly instead: string;
  readonly insteadShort: string;
  /** What you stop leasing, in the opening's sentence. */
  readonly word: string;
  readonly lead: string;
  readonly points: readonly [string, string, string];
}

export interface Copy {
  readonly title: string;
  readonly description: string;
  readonly nav: { readonly apps: string; readonly holds: string; readonly run: string; readonly source: string; readonly label: string };
  readonly theme: string;
  /** The other language: its name there, and its code. */
  readonly other: { readonly name: string; readonly locale: Locale };
  readonly hero: { readonly stop: string; readonly your: string; readonly data: string; readonly whole: string; readonly sub: string };
  readonly demo: string;
  readonly runIt: string;
  readonly inPlaceOf: (name: string) => string;
  readonly openInDemo: (name: string) => string;
  readonly onPhone: (name: string) => string;
  readonly fresh: string;
  readonly apps: Readonly<Record<AppId, AppCopy>>;
  /** The same apps on a phone and in a browser. */
  readonly both: { readonly title: string; readonly text: string; readonly points: readonly [string, string, string]; readonly address: string; readonly inBrowser: (name: string) => string };
  readonly holds: { readonly title: string; readonly items: readonly (readonly [title: string, text: string])[] };
  readonly run: { readonly title: string; readonly steps: readonly string[]; readonly guide: string; readonly phones: string; readonly where: string; readonly comment: string; readonly copy: string; readonly copied: string };
  readonly close: { readonly title: string; readonly text: string };
  readonly foot: { readonly note: string; readonly demo: string; readonly docs: string; readonly changelog: string };
}

const en: Copy = {
  title: `${SUITE_NAME}: stop leasing your data`,
  description: 'Seven everyday apps on a server you own, in place of Google’s: notes, pages, a calendar, contacts, an alarm clock, the news you follow and your to-do lists.',
  nav: { apps: 'The apps', holds: 'What it holds to', run: 'Run it yourself', source: 'GitHub', label: 'The apps' },
  theme: 'Switch between light and dark',
  other: { name: 'Français', locale: 'fr' },
  hero: { stop: 'Stop leasing', your: 'your', data: 'data', whole: 'Stop leasing your data', sub: 'Seven everyday apps for Android and the web, on a server you own, in place of Google’s.' },
  demo: 'Try the demo',
  runIt: 'Run it yourself',
  inPlaceOf: name => `in place of ${name}`,
  openInDemo: name => `Open ${name} in the demo`,
  onPhone: name => `${name} on a phone`,
  fresh: 'New',
  apps: {
    notes: {
      instead: 'Google Keep', insteadShort: 'Keep', word: 'notes',
      lead: 'Notes, checklists and drawings on a wall of cards, and collections of links that are read, summed up and filed for you.',
      points: ['Share a link from any app: it lands in the right collection', 'A link keeps its picture and its price, and says when it drops', 'Labels, colours and papers, photos and drawings'],
    },
    pages: {
      instead: 'Google Docs and Notion', insteadShort: 'Docs and Notion', word: 'pages',
      lead: 'Nested pages of headings, tasks, tables and drawings, citing your notes, your people and your events.',
      points: ['Tables with typed columns, blocks side by side', 'Mention a person or an event with @', 'Every version kept, to read and restore'],
    },
    calendar: {
      instead: 'Google Calendar', insteadShort: 'Calendar', word: 'calendar',
      lead: 'Your events, repeats and reminders, with the birthdays, tasks and public holidays that belong beside them.',
      points: ['Every view, from the day to the year', 'Birthdays and your tasks’ days, already in', 'Subscribes to any calendar, Google’s included'],
    },
    contacts: {
      instead: 'Google Contacts', insteadShort: 'Contacts', word: 'contacts',
      lead: 'People, their numbers, addresses and birthdays, mentioned wherever you need them across the suite.',
      points: ['Moves in from Google Contacts, duplicates merged', 'A call, a text or WhatsApp in one tap', 'The door code, kept with the address'],
    },
    clock: {
      instead: 'Google Clock', insteadShort: 'Clock', word: 'mornings',
      lead: 'Alarms that ring on the minute, with the weather and the day ahead as they ring.',
      points: ['Rings whatever happens, even with the app closed', 'Your morning beside tomorrow’s first event', 'Timers, a stopwatch and world clocks'],
    },
    radar: {
      instead: 'Google Alerts and News', insteadShort: 'Alerts and News', word: 'news',
      lead: 'The subjects you follow, summed up in a few lines with their sources, at the hour you choose.',
      points: ['A few lines when something is new, silence when nothing is', 'Sources in every language, each one named', 'Runs on your own Claude key, within the budget you set'],
    },
    tasks: {
      instead: 'Google Tasks', insteadShort: 'Tasks', word: 'to-dos',
      lead: 'Your to-do lists, the day you plan from them each morning, and a calm look back each evening.',
      points: ['Plan the day in a few taps', 'In the evening, every leftover gets a place', 'Tasks that come back: the bins, the laundry, the groceries'],
    },
  },
  both: {
    title: 'On your phone, and in any browser.',
    text: 'Every app is an Android app and a web app, served by your own server: the same notes, pages and days on both.',
    points: ['An Android app each, installed from the releases', 'The web apps are already at your server’s address', 'Both keep working without a network'],
    address: 'your-server.example',
    inBrowser: name => `${name} in a browser, and on a phone`,
  },
  holds: {
    title: 'Yours, and it stays that way.',
    items: [
      ['On your server', 'One Docker container on a NAS, a Raspberry Pi or a small VPS. Your data is one file and your photos, copied every day.'],
      ['Offline first', 'The apps keep everything on the phone and sync when they reach your server. No network, no problem.'],
      ['No Google, no tracker', 'No analytics, no third-party SDK, no service that phones home. Not in the apps, not on this site.'],
      ['Open, and yours to leave', `MIT licensed. Backups are Markdown, JSON, vCard and iCalendar, readable without ${SUITE_NAME}.`],
    ],
  },
  run: {
    title: 'Run it at home.',
    steps: ['Start the server with Docker Compose', 'Put the HTTPS you already have in front of it', 'Open your address and run the setup, once', 'Install the apps you chose: each is its own APK'],
    guide: 'Read the guide',
    phones: 'Get the Android apps',
    where: 'On a machine with Docker',
    comment: 'One container runs the whole suite',
    copy: 'Copy',
    copied: 'Copied',
  },
  close: { title: 'Unleash yourself.', text: 'Seven apps, one container, your own server. Start with one.' },
  foot: { note: 'Open source, MIT. This site sets no cookie and counts nothing.', demo: 'Demo', docs: 'Documentation', changelog: 'Changelog' },
};

const fr: Copy = {
  title: `${SUITE_NAME} : cessez de louer vos données`,
  description: 'Sept apps du quotidien sur un serveur à vous, à la place de celles de Google : des notes, des pages, un agenda, des contacts, un réveil, les actus que vous suivez et vos listes de tâches.',
  nav: { apps: 'Les apps', holds: 'Nos principes', run: 'L’installer', source: 'GitHub', label: 'Les apps' },
  theme: 'Passer du clair au sombre',
  other: { name: 'English', locale: 'en' },
  hero: { stop: 'Cessez de louer', your: 'vos', data: 'données', whole: 'Cessez de louer vos données', sub: 'Sept apps du quotidien pour Android et le web, sur un serveur à vous, à la place de celles de Google.' },
  demo: 'Essayer la démo',
  runIt: 'L’installer chez soi',
  inPlaceOf: name => `à la place de ${name}`,
  openInDemo: name => `Ouvrir ${name} dans la démo`,
  onPhone: name => `${name} sur un téléphone`,
  fresh: 'Nouveau',
  apps: {
    notes: {
      instead: 'Google Keep', insteadShort: 'Keep', word: 'notes',
      lead: 'Des notes, des listes à cocher et des dessins sur un mur de cartes, et des collections de liens lus, résumés et rangés pour vous.',
      points: ['Partagez un lien depuis n’importe quelle app : il arrive dans la bonne collection', 'Un lien garde son image et son prix, et prévient quand il baisse', 'Labels, couleurs et papiers, photos et dessins'],
    },
    pages: {
      instead: 'Google Docs et Notion', insteadShort: 'Docs et Notion', word: 'pages',
      lead: 'Des pages imbriquées de titres, de tâches, de tableaux et de dessins, qui citent vos notes, vos contacts et vos événements.',
      points: ['Des tableaux aux colonnes typées, des blocs côte à côte', 'Mentionnez une personne ou un événement avec @', 'Chaque version gardée, à relire et à restaurer'],
    },
    calendar: {
      instead: 'Google Agenda', insteadShort: 'Agenda', word: 'rendez-vous',
      lead: 'Vos événements, répétitions et rappels, avec les anniversaires, les tâches et les jours fériés qui vont avec.',
      points: ['Toutes les vues, du jour à l’année', 'Les anniversaires et les jours de vos tâches, déjà là', 'S’abonne à n’importe quel calendrier, ceux de Google compris'],
    },
    contacts: {
      instead: 'Google Contacts', insteadShort: 'Contacts', word: 'contacts',
      lead: 'Les personnes, leurs numéros, leurs adresses et leurs anniversaires, mentionnées partout où il le faut dans la suite.',
      points: ['Arrive de Google Contacts, doublons fusionnés', 'Un appel, un SMS ou WhatsApp en un geste', 'Le code de la porte, gardé avec l’adresse'],
    },
    clock: {
      instead: 'Google Horloge', insteadShort: 'Horloge', word: 'matins',
      lead: 'Des alarmes qui sonnent à la minute, avec la météo et la journée à venir au moment où elles sonnent.',
      points: ['Sonne quoi qu’il arrive, même l’app fermée', 'Votre matin à côté du premier événement du lendemain', 'Minuteurs, chronomètre et horloges du monde'],
    },
    radar: {
      instead: 'Google Alertes et Actualités', insteadShort: 'Alertes et Actualités', word: 'actus',
      lead: 'Les sujets que vous suivez, résumés en quelques lignes avec leurs sources, à l’heure que vous choisissez.',
      points: ['Quelques lignes quand il y a du nouveau, le silence sinon', 'Des sources dans toutes les langues, chacune nommée', 'Tourne avec votre propre clé Claude, dans le budget que vous fixez'],
    },
    tasks: {
      instead: 'Google Tasks', insteadShort: 'Tasks', word: 'tâches',
      lead: 'Vos listes de tâches, la journée que vous en tirez chaque matin, et un regard calme en arrière chaque soir.',
      points: ['Planifiez la journée en quelques gestes', 'Le soir, chaque tâche restante trouve sa place', 'Les tâches qui reviennent : les poubelles, la lessive, les courses'],
    },
  },
  both: {
    title: 'Sur votre téléphone, et dans n’importe quel navigateur.',
    text: 'Chaque app est une app Android et une app web, servie par votre propre serveur : les mêmes notes, les mêmes pages et les mêmes journées des deux côtés.',
    points: ['Une app Android chacune, installée depuis les versions publiées', 'Les apps web sont déjà à l’adresse de votre serveur', 'Les deux continuent de marcher sans réseau'],
    address: 'votre-serveur.example',
    inBrowser: name => `${name} dans un navigateur, et sur un téléphone`,
  },
  holds: {
    title: 'À vous, et pour de bon.',
    items: [
      ['Sur votre serveur', 'Un conteneur Docker sur un NAS, un Raspberry Pi ou un petit VPS. Vos données tiennent en un fichier et vos photos, copiés chaque jour.'],
      ['Hors ligne d’abord', 'Les apps gardent tout sur le téléphone et se synchronisent dès qu’elles joignent votre serveur. Pas de réseau, pas de problème.'],
      ['Ni Google, ni traceur', 'Aucune mesure d’audience, aucun SDK tiers, aucun service qui rapporte. Ni dans les apps, ni sur ce site.'],
      ['Ouvert, et libre d’en partir', `Sous licence MIT. Les sauvegardes sont en Markdown, JSON, vCard et iCalendar, lisibles sans ${SUITE_NAME}.`],
    ],
  },
  run: {
    title: 'L’installer chez soi.',
    steps: ['Démarrez le serveur avec Docker Compose', 'Mettez devant lui le HTTPS que vous avez déjà', 'Ouvrez votre adresse et faites la configuration, une fois', 'Installez les apps choisies : chacune est son propre APK'],
    guide: 'Lire le guide',
    phones: 'Télécharger les apps Android',
    where: 'Sur une machine avec Docker',
    comment: 'Un seul conteneur fait tourner toute la suite',
    copy: 'Copier',
    copied: 'Copié',
  },
  close: { title: 'Libérez-vous.', text: 'Sept apps, un conteneur, votre propre serveur. Commencez par une.' },
  foot: { note: 'Open source, sous licence MIT. Ce site ne pose aucun cookie et ne compte rien.', demo: 'Démo', docs: 'Documentation', changelog: 'Journal des versions' },
};

export const COPY: Readonly<Record<Locale, Copy>> = { en, fr };
