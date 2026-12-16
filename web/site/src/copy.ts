/**
 * The website's words, in English (the default, at the site's root) and in French (`/fr/`). One
 * object per language with the same shape, so a sentence missing in one is a type error. Facts come
 * from the README: a claim changed there changes here.
 *
 * French keeps its no-break spaces before a colon and inside « ».
 */
import { APPS, SUITE_NAME, type AppId } from '@unlease/core/apps';

const { notes: CARNET, calendar: AGENDA, contacts: CONTACTS, clock: CLOCK, tasks: TASKS } = Object.fromEntries(Object.entries(APPS).map(([id, app]) => [id, app.name])) as Record<AppId, string>;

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
  /** The page's title and description, as a search engine and a shared link show them. */
  readonly title: string;
  readonly description: string;
  /** What the picture of a shared link shows. */
  readonly card: { readonly alt: string };
  readonly skip: string;
  readonly nav: { readonly apps: string; readonly holds: string; readonly run: string; readonly faq: string; readonly source: string; readonly label: string; readonly rail: string };
  readonly theme: string;
  /** The other language: its name there, and its code. */
  readonly other: { readonly name: string; readonly locale: Locale };
  readonly hero: { readonly stop: string; readonly your: string; readonly data: string; readonly whole: string; readonly sub: string; readonly facts: readonly [string, string, string] };
  readonly demo: string;
  /** The demo's button where the bar has little room. */
  readonly demoShort: string;
  readonly runIt: string;
  readonly inPlaceOf: (name: string) => string;
  readonly openInDemo: (name: string) => string;
  readonly onPhone: (name: string) => string;
  readonly fresh: string;
  readonly apps: Readonly<Record<AppId, AppCopy>>;
  /** The same apps on a phone and in a browser. */
  readonly both: { readonly title: string; readonly text: string; readonly points: readonly [string, string, string]; readonly address: string; readonly inBrowser: (name: string) => string };
  /** The people of one server: each their own account and data, and what they share. */
  readonly together: {
    readonly title: string;
    readonly text: string;
    readonly points: readonly [string, string, string];
    /** What the drawing shows, said whole. */
    readonly label: string;
    readonly who: string;
    /** Three people of a household, the first one sharing with the second. */
    readonly people: readonly [string, string, string];
    readonly list: string;
    readonly items: readonly [string, string, string, string];
    readonly shared: string;
    readonly busy: string;
  };
  /** How the apps show one another's data: a note, the day it lands on, the alarm that rings with it. */
  readonly linked: {
    readonly title: string;
    readonly text: string;
    /** What the drawing shows, said whole. */
    readonly label: string;
    /** A note naming an event and a person: `{event}` and `{person}` become their chips. */
    readonly note: { readonly title: string; readonly body: string; readonly event: string; readonly person: string };
    /** The day in Agenda: its title, a birthday from Contacts, a task from Tasks, the event. */
    readonly day: { readonly title: string; readonly birthday: string; readonly task: string; readonly time: string };
    /** The alarm as it rings: the hour, the weather, the day's first word. */
    readonly ring: { readonly day: string; readonly weather: string; readonly today: string };
    /** What each sheet says, under it: Carnet, Agenda, Clock. */
    readonly captions: readonly [string, string, string];
  };
  /** What each app takes from Google (and Notion) when one moves in. */
  readonly moveIn: { readonly title: string; readonly text: string; readonly from: readonly (readonly [source: string, file: string, app: AppId])[] };
  readonly holds: { readonly title: string; readonly items: readonly (readonly [title: string, text: string])[] };
  readonly run: { readonly title: string; readonly steps: readonly string[]; readonly guide: string; readonly phones: string; readonly where: string; readonly comment: string; readonly commands: string; readonly copy: string; readonly copied: string; readonly copyFailed: string };
  /** What people ask before they install it, answered from the README. */
  readonly faq: { readonly title: string; readonly text: string; readonly items: readonly (readonly [question: string, answer: string])[] };
  readonly close: { readonly title: string; readonly text: string };
  readonly foot: {
    readonly tagline: string;
    readonly note: string;
    readonly made: string;
    readonly try: string;
    readonly host: string;
    readonly demo: string;
    readonly phones: string;
    readonly guide: string;
    readonly docs: string;
    readonly privacy: string;
    readonly changelog: string;
    readonly apps: string;
    readonly version: (version: string) => string;
  };
}

const en: Copy = {
  title: `${SUITE_NAME}: open-source, self-hosted alternative to Google’s apps`,
  description: 'Free, open-source apps you self-host in place of Google Keep, Docs, Calendar, Contacts, Clock and Tasks: Android and web, one Docker container, no tracking.',
  card: { alt: `${SUITE_NAME}: stop leasing your data. Eight everyday apps on a server you own, in place of Google’s.` },
  skip: 'Skip to content',
  nav: { apps: 'The apps', holds: 'Principles', run: 'Install', faq: 'FAQ', source: 'GitHub', label: 'The apps', rail: 'Go to an app' },
  theme: 'Switch between light and dark',
  other: { name: 'Français', locale: 'fr' },
  hero: { stop: 'Stop leasing', your: 'your', data: 'data', whole: 'Stop leasing your data', sub: 'Eight everyday apps for Android and the web, on a server you own, in place of Google’s.', facts: ['Free and open source', 'One Docker container', 'Works offline'] },
  demo: 'Try the demo',
  demoShort: 'Demo',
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
    sport: {
      instead: 'Google Fit', insteadShort: 'Fit', word: 'workouts',
      lead: 'Your routines and your sessions at the gym, set by set, with the rest counted between them and the progress you made.',
      points: ['Big buttons, made for the gym floor', 'Last time’s numbers already filled in', 'Your records and how far you have come'],
    },
  },
  both: {
    title: 'On your phone, and in any browser.',
    text: 'Every app is an Android app and a web app, served by your own server: the same notes, pages and days on both.',
    points: ['An Android app each, installed from the releases', 'The web apps are already at your server’s address', 'Both keep working without a network'],
    address: 'your-server.example',
    inBrowser: name => `${name} in a browser, and on a phone`,
  },
  together: {
    title: 'For the whole household.',
    text: 'Everyone on your server has their own account and their own data. You share what you choose, with whom you choose.',
    points: ['Each person signs in with their face and a password', 'Share a list, a note, a page or an event, to edit or only to view', 'Invite someone to see your calendar, or only when you’re busy'],
    label: 'Camille, Léa and Hugo on one server: Camille shares her weekend shopping list with Léa, and Léa sees when Camille is busy.',
    who: 'Who are you?',
    people: ['Camille', 'Léa', 'Hugo'],
    list: 'Weekend shopping',
    items: ['Sourdough bread', 'Clementines', 'Comté', 'Candles'],
    shared: 'Camille shares it, Léa can edit',
    busy: 'Busy',
  },
  linked: {
    title: 'Apps that know each other.',
    text: 'Each app stays simple, and each shows what the others hold. No copying, no exporting, nothing to keep in step.',
    label: `A note in ${CARNET} names Saturday’s dinner and Léa; in ${AGENDA}, that Saturday shows Hugo’s birthday from ${CONTACTS} and a task from ${TASKS} beside the dinner; ${CLOCK}’s alarm rings with the day ahead.`,
    note: { title: 'Saturday', body: 'Bring the Comté to {event}, and ask {person} about the wine.', event: 'Dinner at Léa’s', person: 'Léa' },
    day: { title: 'Saturday 20 December', birthday: 'Hugo’s birthday', task: 'Buy candles', time: '19:30' },
    ring: { day: 'Saturday', weather: 'Sunny, 9°', today: 'Dinner at Léa’s at 19:30' },
    captions: ['A note names a person or an event', 'Birthdays and tasks land in your week', 'Your alarm rings with the day ahead'],
  },
  moveIn: {
    title: 'Bring everything with you.',
    text: 'Each app reads what Google lets you take, shows you every item and what it will become, and writes nothing until you say so.',
    from: [
      ['Google Keep', 'Takeout', 'notes'],
      ['Google Tasks', 'Takeout', 'tasks'],
      ['Google Contacts', 'vCard or CSV', 'contacts'],
      ['Google Calendar', 'iCalendar', 'calendar'],
      ['Notion', 'Its export, or any Markdown', 'pages'],
    ],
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
    commands: 'The commands that start the server',
    copy: 'Copy',
    copied: 'Copied',
    copyFailed: 'Select the commands to copy them',
  },
  faq: {
    title: 'Before you start.',
    text: 'What people ask before they move in. The guide answers the rest.',
    items: [
      ['Is it free?', `Yes. ${SUITE_NAME} is open source under the MIT licence: no account, no subscription, no licence key. You pay for your own server, and for Claude only if you give it a key.`],
      ['What do I need to run it?', 'A machine with Docker: a NAS, a Raspberry Pi 4 or 5 or a small VPS, amd64 or arm64; 1 GB of memory is comfortable. The Android apps need HTTPS in front of it; browsers on your own network are fine without.'],
      ['Can my whole household use it?', 'Yes. Each person has an account on your server, with their own notes, pages, contacts and calendar, kept apart from everyone else’s. An admin adds people; each one shares what they choose, to edit or only to view.'],
      ['Can I take just one app?', 'Yes. Run one app or all eight, and turn each on or off later without losing its data. On Android, install only the apps you want: each is its own APK.'],
      ['Do I need Claude?', 'No, every app works without it. With your own API key, the links you save are read and filed, Radar follows your subjects and you can ask about your pages or your week, within a monthly budget you set. Reading a link costs one to three cents.'],
      ['Can I bring my data from Google?', 'Yes: Google Keep and Google Tasks from Takeout, Google Contacts as vCard or CSV, Google Calendar as iCalendar. Each app shows you everything it will import before it writes a thing.'],
      ['Is there an iPhone app?', 'No, the phone apps are for Android. On an iPhone, as on any computer, the web apps run in the browser and keep a copy to work offline.'],
      ['Is it ready for every day?', `${SUITE_NAME} is young (0.x) and used every day by the person who makes it. Until 1.0, a minor version may break things, and the changelog says what to do.`],
      ['Does anything leave my server?', 'Only what a feature you turned on needs: what Claude reads of a link, the calendars you subscribe to, the backups you send to your own storage. No analytics, no tracker.'],
    ],
  },
  close: { title: 'Unleash yourself.', text: 'Eight apps, one container, your own server. Start with one.' },
  foot: {
    tagline: 'Everyday apps, on your own server.',
    note: 'Open source, MIT. This site sets no cookie and counts nothing.',
    made: 'Created by {name}',
    try: 'Try it',
    host: 'Host it',
    demo: 'Demo',
    phones: 'Android apps',
    guide: 'Self-hosting guide',
    docs: 'Documentation',
    privacy: 'Privacy and costs',
    changelog: 'Changelog',
    apps: 'The apps',
    version: version => `Version ${version}`,
  },
};

const fr: Copy = {
  title: `${SUITE_NAME} : l’alternative libre et auto-hébergée aux apps de Google`,
  description: 'Des apps libres et gratuites, chez vous, à la place de Google Keep, Docs, Agenda, Contacts, Horloge et Tasks : Android, web, un conteneur Docker, aucun traceur.',
  card: { alt: `${SUITE_NAME} : cessez de louer vos données. Huit apps du quotidien sur un serveur à vous, à la place de celles de Google.` },
  skip: 'Aller au contenu',
  nav: { apps: 'Les apps', holds: 'Nos principes', run: 'L’installer', faq: 'Questions', source: 'GitHub', label: 'Les apps', rail: 'Aller à une app' },
  theme: 'Passer du clair au sombre',
  other: { name: 'English', locale: 'en' },
  hero: { stop: 'Cessez de louer', your: 'vos', data: 'données', whole: 'Cessez de louer vos données', sub: 'Huit apps du quotidien pour Android et le web, sur un serveur à vous, à la place de celles de Google.', facts: ['Libre et gratuit', 'Un conteneur Docker', 'Marche hors ligne'] },
  demo: 'Essayer la démo',
  demoShort: 'Démo',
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
    sport: {
      instead: 'Google Fit', insteadShort: 'Fit', word: 'séances',
      lead: 'Vos séances types et vos séances à la salle, série par série, avec le repos compté entre elles et les progrès accomplis.',
      points: ['De grands boutons, faits pour la salle', 'Les chiffres de la dernière fois déjà remplis', 'Vos records et le chemin parcouru'],
    },
  },
  both: {
    title: 'Sur votre téléphone, et dans n’importe quel navigateur.',
    text: 'Chaque app est une app Android et une app web, servie par votre propre serveur : les mêmes notes, les mêmes pages et les mêmes journées des deux côtés.',
    points: ['Une app Android chacune, installée depuis les versions publiées', 'Les apps web sont déjà à l’adresse de votre serveur', 'Les deux continuent de marcher sans réseau'],
    address: 'votre-serveur.example',
    inBrowser: name => `${name} dans un navigateur, et sur un téléphone`,
  },
  together: {
    title: 'Pour toute la maison.',
    text: 'Chaque personne de votre serveur a son compte et ses données. Vous partagez ce que vous voulez, avec qui vous voulez.',
    points: ['Chacun se connecte avec son visage et son mot de passe', 'Partagez une liste, une note, une page ou un événement, à modifier ou seulement à voir', 'Invitez quelqu’un à voir votre agenda, ou seulement quand vous êtes occupé'],
    label: 'Camille, Léa et Hugo sur un même serveur : Camille partage sa liste de courses du week-end avec Léa, et Léa voit quand Camille est occupée.',
    who: 'Qui êtes-vous ?',
    people: ['Camille', 'Léa', 'Hugo'],
    list: 'Courses du week-end',
    items: ['Pain au levain', 'Clémentines', 'Comté', 'Bougies'],
    shared: 'Partagée par Camille, Léa peut modifier',
    busy: 'Occupée',
  },
  linked: {
    title: 'Des apps qui se connaissent.',
    text: 'Chaque app reste simple, et chacune montre ce que gardent les autres. Ni copier-coller, ni export, rien à tenir à jour.',
    label: `Une note de ${CARNET} nomme le dîner de samedi et Léa ; dans ${AGENDA}, ce samedi montre l’anniversaire d’Hugo venu de ${CONTACTS} et une tâche venue de ${TASKS} à côté du dîner ; l’alarme de ${CLOCK} sonne avec la journée à venir.`,
    note: { title: 'Samedi', body: 'Apporter le comté au {event}, et demander le vin à {person}.', event: 'Dîner chez Léa', person: 'Léa' },
    day: { title: 'Samedi 20 décembre', birthday: 'Anniversaire d’Hugo', task: 'Acheter des bougies', time: '19:30' },
    ring: { day: 'Samedi', weather: 'Ensoleillé, 9°', today: 'Dîner chez Léa à 19:30' },
    captions: ['Une note nomme une personne ou un événement', 'Anniversaires et tâches arrivent dans votre semaine', 'Votre alarme sonne avec la journée à venir'],
  },
  moveIn: {
    title: 'Emportez tout avec vous.',
    text: 'Chaque app lit ce que Google vous laisse emporter, vous montre chaque élément et ce qu’il deviendra, et n’écrit rien avant votre accord.',
    from: [
      ['Google Keep', 'Takeout', 'notes'],
      ['Google Tasks', 'Takeout', 'tasks'],
      ['Google Contacts', 'vCard ou CSV', 'contacts'],
      ['Google Agenda', 'iCalendar', 'calendar'],
      ['Notion', 'Son export, ou du Markdown', 'pages'],
    ],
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
    commands: 'Les commandes qui démarrent le serveur',
    copy: 'Copier',
    copied: 'Copié',
    copyFailed: 'Sélectionnez les commandes pour les copier',
  },
  faq: {
    title: 'Avant de commencer.',
    text: 'Ce qu’on demande avant de s’installer. Le guide répond au reste.',
    items: [
      ['Est-ce gratuit ?', `Oui. ${SUITE_NAME} est open source, sous licence MIT : ni compte, ni abonnement, ni clé de licence. Vous payez votre propre serveur, et Claude seulement si vous lui donnez une clé.`],
      ['De quoi ai-je besoin ?', 'D’une machine avec Docker : un NAS, un Raspberry Pi 4 ou 5 ou un petit VPS, amd64 ou arm64 ; 1 Go de mémoire suffit largement. Les apps Android demandent du HTTPS devant lui ; les navigateurs de votre propre réseau s’en passent.'],
      ['Toute la maison peut-elle s’en servir ?', 'Oui. Chaque personne a un compte sur votre serveur, avec ses notes, ses pages, ses contacts et son agenda, à part de ceux des autres. Un administrateur ajoute les personnes ; chacune partage ce qu’elle veut, à modifier ou seulement à voir.'],
      ['Puis-je ne prendre qu’une app ?', 'Oui. Faites tourner une app ou les huit, et activez-les ou coupez-les plus tard sans perdre leurs données. Sur Android, n’installez que les apps voulues : chacune est son propre APK.'],
      ['Faut-il Claude ?', 'Non, chaque app marche sans. Avec votre propre clé d’API, les liens que vous gardez sont lus et rangés, Radar suit vos sujets et vous pouvez interroger vos pages ou votre semaine, dans un budget mensuel que vous fixez. Lire un lien coûte un à trois centimes.'],
      ['Puis-je reprendre mes données de Google ?', 'Oui : Google Keep et Google Tasks depuis Takeout, Google Contacts en vCard ou CSV, Google Agenda en iCalendar. Chaque app vous montre tout ce qu’elle va importer avant d’écrire quoi que ce soit.'],
      ['Y a-t-il une app iPhone ?', 'Non, les apps pour téléphone sont pour Android. Sur un iPhone, comme sur n’importe quel ordinateur, les apps web marchent dans le navigateur et gardent une copie pour marcher hors ligne.'],
      ['Est-ce prêt pour tous les jours ?', `${SUITE_NAME} est jeune (0.x) et sert chaque jour à la personne qui le fait. Jusqu’à la 1.0, une version mineure peut casser des choses, et le journal des versions dit quoi faire.`],
      ['Quelque chose quitte-t-il mon serveur ?', 'Seulement ce dont a besoin une fonction que vous avez activée : ce que Claude lit d’un lien, les calendriers auxquels vous vous abonnez, les sauvegardes envoyées vers votre propre stockage. Aucune mesure d’audience, aucun traceur.'],
    ],
  },
  close: { title: 'Libérez-vous.', text: 'Huit apps, un conteneur, votre propre serveur. Commencez par une.' },
  foot: {
    tagline: 'Les apps de tous les jours, sur votre propre serveur.',
    note: 'Open source, sous licence MIT. Ce site ne pose aucun cookie et ne compte rien.',
    made: 'Créé par {name}',
    try: 'L’essayer',
    host: 'L’héberger',
    demo: 'Démo',
    phones: 'Apps Android',
    guide: 'Guide d’auto-hébergement',
    docs: 'Documentation',
    privacy: 'Vie privée et coûts',
    changelog: 'Journal des versions',
    apps: 'Les apps',
    version: version => `Version ${version}`,
  },
};

export const COPY: Readonly<Record<Locale, Copy>> = { en, fr };
