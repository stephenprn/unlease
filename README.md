<p align="center">
  <img src="docs/images/marks.svg" alt="The marks of Carnet, Pages, Agenda, Contacts, Clock, Radar, Tasks and Sport" height="64">
</p>

<h1 align="center">Unlease</h1>

<p align="center">
  <b>Stop leasing your data to Google, and unleash yourself.</b><br>
  Notes, documents, a calendar, contacts, an alarm clock, the news you follow, your to-do lists and your workouts on your own server, in place of Google Keep, Docs, Calendar, Contacts, Clock, Alerts, Tasks and Fit.<br>
  One Docker container, apps for the web and Android, offline first.
</p>

<p align="center">
  <a href="https://unlease.org">Website</a> ·
  <a href="https://demo.unlease.org/?lang=en"><b>Try the demo</b></a> ·
  <a href="#install">Install</a> ·
  <a href="https://github.com/stephenprn/unlease/releases/latest">Download</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center">
  <a href="https://github.com/stephenprn/unlease/releases/latest"><img src="https://img.shields.io/github/v/release/stephenprn/unlease?sort=semver&style=flat-square&color=5b8a32" alt="Latest release"></a>
  <a href="https://github.com/stephenprn/unlease/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/stephenprn/unlease/ci.yml?branch=main&style=flat-square&label=CI" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/stephenprn/unlease?style=flat-square&color=5b8a32" alt="Licence: MIT"></a>
  <a href="https://github.com/stephenprn/unlease/pkgs/container/unlease"><img src="https://img.shields.io/badge/image-amd64%20%7C%20arm64-5b8a32?style=flat-square&logo=docker&logoColor=white" alt="Docker image for amd64 and arm64"></a>
</p>

<p align="center">
  <a href="https://demo.unlease.org/?lang=en"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.jpg"><img src="docs/images/banner-light.jpg" alt="Six of the apps side by side: Carnet's wall of notes, Pages' recent pages, a week in Agenda, the list in Contacts, the alarms in Clock and the day in Tasks"></picture></a>
</p>

Unlease is eight apps you run yourself, in place of Google's: **Carnet** for Keep, **Pages** for Docs and Notion, **Agenda** for Calendar, **Contacts** for Contacts, **Clock** for Clock, **Radar** for Alerts and News, **Tasks** for Tasks and **Sport** for Fit. Your notes, documents, calendar, address book, alarms, the subjects you follow, your to-do lists and your workouts live in one place you own and on every device you use, and they keep working without a network. Take one app or all eight: each stands on its own, and together they see into each other. A page cites a checklist, your contacts' birthdays show in your calendar, a task's day sits beside your meetings, and your alarm shows the day ahead.

- **Modular.** Run one app or all eight, and turn each on or off later in the Administration (its data is kept). On Android, install only the apps you want: each is its own APK.
- **One container on your homelab.** One Docker image for amd64 and arm64: a NAS, a Raspberry Pi 4 or 5, a small VPS. 1 GB of memory is comfortable. All your data is one SQLite file plus your photos, copied every day.
- **Offline first.** The Android apps keep everything on the phone and sync with your server when they reach it. Installed from your server, the web apps keep an offline copy too.
- **A server is optional.** Without one, an app keeps everything on that phone or in that browser, and you connect it to a server whenever you like.
- **Claude is optional.** With your own API key, the links you save are read, summarised and filed, and you can ask about your pages or your week, within a monthly budget you set. Without one, everything else works.
- **Private.** No analytics, no tracker, no Google service. Backups go to your own S3 storage as Markdown, JSON, vCard and iCalendar, which you can read without Unlease.

| What you need | Needed? | What it gives you |
| --- | --- | --- |
| An Android phone or a browser | Yes | The apps |
| The Unlease server (Docker) | No | Sync between your devices, the web apps at your address, backups, Claude |
| HTTPS in front of the server | For the Android apps | Phones refuse plain HTTP; browsers on your LAN are fine without it |
| Internet access | No | Only for what reads the web: links, Claude, public holidays, weather, place suggestions |
| A Claude API key | No | Links read and filed, answers about your pages and your week |
| S3 storage, Seafile | No | Backups away from home; photos and files in your Seafile library |
| Immich, Seerr | No | Your Immich albums in pages and its faces as contacts' photos; films and series sent to Seerr from Carnet |
| A Meta access token | No | Instagram posts and reels (and your Pages' Facebook posts) read whole, through Meta's API |

**Try it first:** [the demo](https://demo.unlease.org/?lang=en) runs the eight web apps in your browser, with made-up notes, pages, people, events, alarms, news, tasks and workouts, in English or French. Nothing leaves your browser, and every reload starts afresh. The pictures below come from it.

> [!WARNING]
> Unlease is young (0.x). Until 1.0, a minor version (0.2 to 0.3) may break things, and the [changelog](CHANGELOG.md) says what to do. The Android apps are APKs from the [releases](https://github.com/stephenprn/unlease/releases/latest), not on a store.

## The apps

### <img src="docs/images/marks/carnet.svg" width="28" height="28" align="top" alt=""> Carnet

**Replaces Google Keep.** Notes, checklists and drawings on a wall of cards, and collections of links that Claude reads, summarises and files: each link keeps its picture, its shop and its price, and says when the price drops.

<p align="center">
  <a href="https://demo.unlease.org/notes/?lang=en"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/carnet-dark.jpg"><img src="docs/images/carnet-light.jpg" alt="A collection of links in Carnet, Fashion: each link with its picture, its shop and its price, a price drop, one page still being read and one the shop keeps from robots"></picture></a>
</p>

<details>
<summary><b>Everything Carnet does</b></summary>

- **Notes and checklists**, Keep's way: a wall of cards, pinned and archived, labels, colours and papers, photos, drawings, undo and a bin; « Add to Tasks » makes a note a task, with its day and time. A link written in a note opens from the note's bar while your cursor is on it, without the text jumping. Moves in from a Google Keep export (Takeout).
- **Collections of links**: share a link from any app, or paste it, and Claude writes what matters (title, price, key facts, its pictures kept) and files it in the right collection, so your lists stay useful after the pages disappear.
- **Modules on links**, switched on per collection: promo codes, the same item cheaper elsewhere or second-hand, a recipe for N people with its shopping list and a cook mode, ratings, a series' recap up to where you stopped, a film or series in your Seerr, the same story in other outlets, the way to a place, an event's date and place into Agenda, a copy of an article kept as a page in Pages, a question to Claude.
- **On Android**: the share sheet, with your collections in its first row; « Note in Carnet » on any selected text; shortcuts on the icon and a Quick Settings tile for a new note; six home-screen widgets, among them a label's lists to tick and add to from the home screen.

</details>

### <img src="docs/images/marks/pages.svg" width="28" height="28" align="top" alt=""> Pages

**Replaces Google Docs and Notion.** Nested pages of headings, tasks, tables with typed columns, pictures and drawings, citing and embedding your notes, links, people and events.

<p align="center">
  <a href="https://demo.unlease.org/pages/?lang=en"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/pages-dark.jpg"><img src="docs/images/pages-light.jpg" alt="Part of a page in Pages, Trip to Lisbon: tasks with their dates, the departure and the return written as dates, a Carnet checklist and a collection cited in the text, and a budget table with typed columns (an amount, paid or not, a category, a date)"></picture></a>
</p>

<details>
<summary><b>Everything Pages does</b></summary>

- **Nested pages** of headings, lists, tasks, toggles, callouts, code, tables with typed columns, side-by-side columns, pictures, videos, PDFs, files, drawings and photos from Immich, with templates for a new page.
- **Your other apps inside**: Carnet's notes, collections and links cited inline or embedded as a list or a table; people and events mentioned with `@`; dates that show in Agenda.
- **Questions to Claude** about a page, its sub-pages or all your pages, each answer pointing at the passages it rests on. Off until you turn it on; a page you keep private is never sent.
- **Version history**: your server keeps each page's past versions (every one for a day, then one a day for 90 days), to read and restore.
- **On Android**: share text from any app as a new page; a new page or the search from the icon's shortcuts.

</details>

### <img src="docs/images/marks/agenda.svg" width="28" height="28" align="top" alt=""> Agenda

**Replaces Google Calendar.** Every view from the day to the year, repeating events, reminders and subscriptions, with your contacts' birthdays, your tasks' days and the public holidays beside your events.

<p align="center">
  <a href="https://demo.unlease.org/agenda/?lang=en"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/agenda-dark.jpg"><img src="docs/images/agenda-light.jpg" alt="A week in Agenda: the weather on each day, two birthdays from Contacts and tasks from Tasks at the top, a task with its time among the team stand-ups, a site visit, a lunch and the dentist, and the line marking now"></picture></a>
</p>

<details>
<summary><b>Everything Agenda does</b></summary>

- **Day, three days, week, month, year, a schedule and Today**; repeating events and their exceptions, reminders, time zones, labels, places with their weather, guests from Contacts, files kept with an event.
- **Beside your events**: your contacts' birthdays (with a message or a gift idea a tap away), the tasks with a day from Tasks (ticked from Agenda's Today), the days written in your pages and your country's public holidays.
- **Getting there**: an event with a place shows the way there in your maps app (or Google Maps or OpenStreetMap on the web), and its reminder has a « Get there » button.
- **Calendars in and out**: subscribe to any calendar by its address (Google's secret iCal address included), or with a login over CalDAV (your mailbox's, Nextcloud's, iCloud's), import Google Calendar's export, publish yours at a secret address. Type an event in a few words, or ask Claude about your week; a meeting's notes become a page in one tap.
- **On Android**: five widgets (the schedule with the line marking now, today, the month, the next event and a countdown); « Add to calendar » in your other apps opens Agenda's form, filled in; `webcal://` links subscribe; selected text becomes an event; a Quick Settings tile and the icon's shortcuts.

</details>

### <img src="docs/images/marks/contacts.svg" width="28" height="28" align="top" alt=""> Contacts

**Replaces Google Contacts.** People, their numbers, addresses (with the door code to get in) and birthdays, labels and favourites, moved in from Google; a call, a message or WhatsApp in one tap.

<p align="center">
  <a href="https://demo.unlease.org/contacts/?lang=en"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/contacts-dark.jpg"><img src="docs/images/contacts-light.jpg" alt="A contact in Contacts, Léa Martin: a call, WhatsApp or an e-mail in one tap, her number and e-mail, her birthday in three days and a note about her"></picture></a>
</p>

<details>
<summary><b>Everything Contacts does</b></summary>

- **An address book**: names, numbers, e-mails, addresses, birthdays, labels and favourites, imported from Google Contacts (vCard or CSV) or from the phone's own contacts; duplicates found and merged; a photo taken from the faces Immich recognised.
- **The door code** of a building or its intercom, kept with the address and shown on its card for the day you go there; it stays in Unlease, never in the phone's own contacts.
- **One tap** to call, text or open WhatsApp; birthday notifications and wishes; gift ideas kept in Carnet.
- **Where each person appears**: the pages and notes that mention them, the events you share.
- **On Android**: two widgets, quick calls to your favourites (or a label) and a new contact; « Add contact » in your dialer or Messages opens Contacts' form, filled in.

</details>

### <img src="docs/images/marks/clock.svg" width="28" height="28" align="top" alt=""> Clock

**Replaces Google Clock.** Alarms that ring on the minute, with the morning ahead as they ring (the weather where you are and your day from Agenda), and timers, a stopwatch and world clocks beside them. The evening before, it tells you when tomorrow's first event comes too soon after your alarm.

<p align="center">
  <a href="https://demo.unlease.org/clock/?lang=en"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/clock-dark.jpg"><img src="docs/images/clock-light.jpg" alt="The alarms in Clock: the week ahead with each morning's alarm, the next alarm with what Agenda holds after it, and the list of alarms with their days"></picture></a>
</p>

<details>
<summary><b>Everything Clock does</b></summary>

- **Alarms** for once or for some days of the week, with a label, one of nine sounds (gentle, classic or lively, all freely licensed) or one of your phone's own, and vibration; skip the next one, or set one from another app or the assistant; search them by label or time.
- **As it rings**: the time large on a dark screen over the lock screen, the weather where you are, your day from Agenda and « View the day »; snooze with one tap, stop by sliding the pebble (or with the notification, or the volume keys); its volume rises gently, and an alarm left ringing stops after a while and says it was missed.
- **The evening before** (21:00 by default): when tomorrow's first event starts before your alarm or less than 30 minutes after it, a notification says so and offers to ring earlier that morning.
- **Timers**: one tap on a usual length, or any length typed on a keypad as on a microwave; save the ones you use (« Pasta », « Green tea ») on every device. Several run at once; on Android each counts in its notification and rings on time with the app closed.
- **Stopwatch** with hundredths and laps, the fastest and slowest named, counting on with the app closed; **world clocks** for the cities you choose, day or night there, with a ruler of hours to find a good time to call.
- **Rings whatever happens**: Android's own alarm-clock alarms, so neither the battery saver nor a closed app holds it back; armed again after a restart, before you unlock the phone too, and after an update; a ring missed while the phone was off rings late if there is still time, or says it was missed. « Try an alarm » in Settings rings one ten seconds later.
- **On Android**: five widgets (the next alarm with the morning's first event, the clock, your timers, the stopwatch and your world clocks); « New timer » and « Stopwatch » on the icon's shortcuts.
- **On the web**: your alarms, timers and world clocks, to see and change them from a computer; alarms ring on your phone, a timer in the open page.

</details>

### <img src="docs/images/marks/radar.svg" width="28" height="28" align="top" alt=""> Radar

**Replaces Google Alerts and Google News.** The subjects you follow (« Pixel 11 GrapheneOS », « Euro 2026 »): Claude reads what is new on each across news sites, blogs, forums and social networks, in every language, and sums it up in a few lines with its sources, at the hour you choose. It needs your server and a Claude key.

<p align="center">
  <a href="https://demo.unlease.org/radar/?lang=en"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/radar-dark.jpg"><img src="docs/images/radar-light.jpg" alt="A subject in Radar, a phone system's next version: today's summary marked new and important, four points each followed by the numbers of its sources, two dates to come with « Add to Agenda », the five sources with their site, language and day, and an earlier summary folded below"></picture></a>
</p>

<details>
<summary><b>Everything Radar does</b></summary>

- **A subject at a time**: its latest summary whole (the news in one sentence, a few points, each followed by the numbers of the pages it rests on), then the earlier ones; the subjects with something unread marked.
- **Fresh and short**: each search looks only for what is new since the last one and never repeats what you were told; a quiet day says « nothing new » and rings nothing; big news is marked important.
- **Sources in every language**: Claude searches the subject's own press and communities as well as English ones, and names each source, its language and its day; an address no search returned is never shown.
- **When it looks**: every 6 or 12 hours, every day, every other day, every week, or only when you press « Refresh »; each search runs a little before the subject's hour so the news is fresh when it rings. What a subject costs a month is shown as you choose.
- **Dates to come** (a release, a match) under a summary, each one tap from Agenda's form, filled.
- **Pause** a subject, or give it a last day (the final): it is searched no more after it.
- **On Android**: the news rings at its hour (the default one, or the subject's own), armed on the phone; read on one device, it rings on none. **On the web**: the same subjects and summaries.

</details>

### <img src="docs/images/marks/tasks.svg" width="28" height="28" align="top" alt=""> Tasks

**Replaces Google Tasks.** Your to-do lists, with their stars, subtasks and days, and each morning the day you plan from them: what is left over from yesterday, the chores that come back due, the starred ones. In the evening you look back on it, every unfinished task gets a place, and each day is kept in a history.

<p align="center">
  <a href="https://demo.unlease.org/tasks/?lang=en"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/tasks-dark.jpg"><img src="docs/images/tasks-light.jpg" alt="My day in Tasks: two of six done, one task left from before to decide on, a field to add a task for today, four tasks with their day, time, list or star, one put off three times offering to split it, give it a day or let it go, and the done ones folded"></picture></a>
</p>

<details>
<summary><b>Everything Tasks does</b></summary>

- **Lists, Google's way**: a task with its details, its day and maybe its time, a star (« Starred » gathers them from every list), subtasks; sorted your own way, by date, by star or by title; the done ones folded under « Done ». Type « Call the garage tomorrow 9am » or « Bins every Monday » and the day, the time or the rhythm are read as you type. Moves in from Google Tasks (Takeout).
- **My day**: plan the day from your lists in a few taps (left over from yesterday first, then what comes back due, the starred tasks, those due soon, every list), or add tasks just for today; a task due today joins it by itself. It tells you, calmly, when the day holds more than a full day's worth (six, Ivy Lee's number, or yours).
- **Every unfinished task gets a place**: in the evening, « Look back » offers each one done after all, tomorrow, another day, back to its list, or let go, and keeps a word on the day. What you leave undecided waits to be decided the next morning, or moves on by itself, as you choose. A task put off three times asks to be split, given a day or let go: no red, no streaks.
- **Tasks that come back**: on a calendar's rhythm (the bins every Monday, the rent on the 1st), some time after the last time (the laundry every 4 days, done early or late), or whenever needed (the groceries). Ticked, they stay, keep every day they were done and say how long ago it was, with a calm gauge filling as they come due again.
- **History**: each day as it went, week by week: its plan, what became of each task, what was done besides, and the word you left.
- **Across the suite**: tasks with a day show in Agenda, and « Add to Tasks » on a note in Carnet makes it a task (Carnet's reminders moved here).
- **On Android**: a notification each morning to plan the day and each evening to look back on it, on the weekdays you pick; a task's time rings with « Done » and « Tomorrow » on the notification; two widgets (My day, a list to tick and add to); shortcuts on the icon.

</details>

### <img src="docs/images/marks/sport.svg" width="28" height="28" align="top" alt=""> Sport

**Replaces Google Fit.** Your sessions at the gym and elsewhere: start one in a press, follow your routine set by set with big buttons made for the gym floor, rest between sets, and see your records and how far you have come.

<p align="center">
  <a href="https://demo.unlease.org/sport/?lang=en"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/sport-dark.jpg"><img src="docs/images/sport-light.jpg" alt="An exercise in Sport, the bench press: its records (heaviest 65 kg × 10, an estimated 1RM, the best set, the most reps) and the chart of its weight climbing over three months"></picture></a>
</p>

<details>
<summary><b>Everything Sport does</b></summary>

- **A session in one press**, its chronometer running; or a routine (« Upper body », « Legs »), its exercises and sets laid out with last time's weights already in; or another activity (a run, a swim, a class) timed with its distance, laps or rounds.
- **Made for the gym floor**: the set to do on its own card, its weight and reps as large steppers (± 2.5 kg or 5 lb, ± 1 rep), last time's numbers beside them, « Set done » full width; warm-up, drop and failure sets; an exercise swapped when the machine is taken.
- **The rest, rung on the phone**: each set ticked starts it (its own length per exercise, or yours); its end is said in rising steps you set: a flash growing, then a vibration growing harder, then a sound swelling, each for its seconds, any left out, the sound in your headphones only, on the speaker only or both, even with the app closed (« +15 s » and « Skip » on its notification).
- **A catalogue of the gym**: 99 exercises on 51 machines and weights, by muscle, found in French or English (« presse à cuisses » or « leg press »), and your own, each machine's setting kept (« Seat 4, back 2 »). Kilograms or pounds.
- **History and progress**: sessions week by week with the weeks' time as bars, the records each session set, and each exercise's records and chart (heaviest weight, estimated 1RM, volume, reps, time, distance) over three months, a year or always. No streaks.
- **Across the suite**: turn on « Sport sessions » among Agenda's layers to see your sessions in your calendar.

</details>

| | Carnet | Pages | Agenda | Contacts | Clock | Radar | Tasks | Sport |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| On the web | `/notes` | `/pages` | `/agenda` | `/contacts` | `/clock` (alarms ring on the phone) | `/radar` (news rings on the phone) | `/tasks` (reminders ring on the phone) | `/sport` (rests ring on the phone too) |
| On Android | `carnet-vX.Y.Z.apk` | `pages-vX.Y.Z.apk` | `agenda-vX.Y.Z.apk` | `contacts-vX.Y.Z.apk` | `clock-vX.Y.Z.apk` | `radar-vX.Y.Z.apk` | `tasks-vX.Y.Z.apk` | `sport-vX.Y.Z.apk` |
| Without a server | ✓ | ✓ | ✓ | ✓ | ✓ (no weather) | – | ✓ | ✓ |
| Home-screen widgets | 6 | – | 5 | 2 | 5 | – | 2 | – |
| Moves in from | Google Keep (Takeout) | – | Google Calendar (iCalendar) | Google Contacts (vCard, CSV), the phone | – | – | Google Tasks (Takeout) | – |
| With Claude | reads and files links | answers about your pages | answers about your week | – | – | searches and sums up the news | – | – |

## How the apps behave

The eight apps are one suite: on the phone and on the web they look, move and answer alike, so what you learn in one works in the others.

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/android-dark.jpg"><img src="docs/images/android-light.jpg" alt="The eight Android apps side by side, each in its own colours: Carnet's wall of notes, a page in Pages, the days ahead in Agenda, the list in Contacts, the week's alarms in Clock, a briefing in Radar, the day planned in Tasks and a set at the gym in Sport, its rest counting down"></picture>
</p>

- **Bars meet what scrolls with a clean line.** A header or a form's buttons draw one hairline once content runs under them, none at rest; a soft fade only says a sideways row or a small panel holds more.
- **Every empty place says so**, in a heading and its one action: a small paper collage on a whole screen, one line in a picker or a menu, both arriving with a little motion.
- **Quiet screens.** A row is a title and at most one line, a setting shows its value, and what a section is for opens from its « i ».
- **Gestures (Android):** a sheet follows your finger from anywhere and closes with a pull down; rows slide to act (a link done, a contact called or texted), clicking as they pass the point where they will act, and acting only when you let go; pull a list down to sync; Back closes what is open first, then a search or a narrowed list, then leaves.
- **Transitions:** going deeper slides in, a form rises over the screen, menus grow from where you opened them; what you remove fades and the rest close ranks, what you add settles in. Android's "Remove animations" and your browser's "Reduce motion" are honoured.
- **Keys (web):** `C` makes something new, `/` searches, `?` lists every key, `Esc` closes, `Ctrl`+`K` opens the spotlight, in every app.
- **On Android, part of the phone:** the share sheet (straight into a Carnet collection), selected text into a note or an event, "Add to calendar" and "Add contact" from your other apps, `webcal://` links, shortcuts on each icon, Quick Settings tiles, widgets, and icons that follow your wallpaper's themed style.

The full rules live in [DESIGN.md](DESIGN.md).

## How the apps work together

Each app keeps its own data, all of it on your one server, so each can show what the others hold. Type `@` in a page or a note to mention a person or an event; embed a checklist or a whole collection of links in a page; see birthdays, your tasks' days and the days written in your pages in your calendar; open a contact to find everything that mentions them. A launcher in each app's corner moves between them, and on Android the second app you install reuses the first one's connection.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/links-dark.jpg">
  <img src="docs/images/links-light.jpg" alt="One person seen from the four apps, in the demo. In the middle, Léa Martin's card in Contacts: her birthday, the dinner at hers seen together, and what mentions her. A page in Pages, Trip to Lisbon, mentions her; a Carnet note, Léa's birthday, mentions her and became a task, which Agenda shows tomorrow at 18:00; Agenda shows her birthday and the dinner at hers.">
</picture>

## How it runs

One Docker container serves the sync, the API and the web apps on one port, behind the HTTPS you already have. The Android apps keep everything on the phone and sync when they can. Everything the server holds sits in one volume: the database, your photos and files, and a copy of the database every day. Claude, S3, Seafile, Immich and Seerr are optional, set from the apps' Administration.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/run-dark.jpg">
  <img src="docs/images/run-light.jpg" alt="How Unlease runs. Your devices, the Android apps (which work offline and sync when they can) and the web apps, talk over HTTPS to one Docker container on your server, which syncs every app, serves the web apps you pick and keeps everything in its /data volume: unlease.sqlite with every record, blobs for photos and files, and a copy of the database each day. Optionally, the server asks the Claude API to read links and answer questions, keeps photos and files in Seafile, and sends backups you can read to S3 storage.">
</picture>

## Install

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/install-dark.jpg">
  <img src="docs/images/install-light.jpg" alt="Install in four steps: start the server with Docker Compose, add HTTPS in front of it, run the setup in a browser, then install the apps.">
</picture>

### On your homelab or a VPS

You need a machine with Docker. One container runs the whole suite, whatever apps you choose.

1. **Start the server**:

   ```bash
   mkdir unlease && cd unlease
   curl -fsSLO https://github.com/stephenprn/unlease/releases/latest/download/docker-compose.yml
   curl -fsSL -o .env https://github.com/stephenprn/unlease/releases/latest/download/example.env
   sed -i "s/^UNLEASE_TOKEN=.*/UNLEASE_TOKEN=$(openssl rand -hex 32)/" .env   # your token, in .env
   docker compose up -d
   ```

2. **Add HTTPS** in front of port 8080, through the reverse proxy or tunnel you already run: [SELF-HOSTING.md](docs/SELF-HOSTING.md#https-in-front) has Caddy, nginx, Traefik and Cloudflare Tunnel.
3. **Run the setup**: open your address in a browser. It asks once, for every app: the token (`grep UNLEASE_TOKEN .env`), which apps to run, and optionally Claude, backups to S3, files in Seafile, Immich and Seerr. [Before you start](docs/SELF-HOSTING.md#before-you-start) lists everything it may ask and where you find it.
4. **Install the apps**: the web apps are already at your address. On Android, download the APK of each app you chose from the [latest release](https://github.com/stephenprn/unlease/releases/latest), open it on the phone (allow installing from your browser or file manager) and enter your server's address and token. Updates are new APKs from the releases, installed over the old ones.

<details>
<summary><b>Already run a Compose stack? Add the service to it</b></summary>

```yaml
services:
  unlease:
    image: ghcr.io/stephenprn/unlease:latest   # or a release, such as 0.5.0
    init: true
    restart: unless-stopped
    environment:
      UNLEASE_TOKEN: change-me                 # openssl rand -hex 32
      UNLEASE_DATA_DIR: /data
      TZ: Europe/Paris
    volumes:
      - unlease-data:/data
    ports:
      - "127.0.0.1:8080:8080"                  # your reverse proxy in front
volumes:
  unlease-data:
```

Every other setting is optional: [SELF-HOSTING.md](docs/SELF-HOSTING.md#settings) lists them.

</details>

**Back up** the volume's `backups/` and `blobs/` (never the live `unlease.sqlite`), or turn on Unlease's own S3 backups in the Administration: [your data](docs/SELF-HOSTING.md#your-data).

### On your LAN only, or without internet

- **LAN only:** browsers on your LAN use the web apps over plain HTTP. The Android apps need HTTPS with a certificate Android trusts: Tailscale's, or one for a name you own (Let's Encrypt's DNS challenge issues one for a name only your LAN resolves). See [without a public address](docs/SELF-HOSTING.md#without-a-public-address).
- **Without internet:** the server needs no account, no licence and no outside service to run. Bring the image in with `docker save` and `docker load`, copy the APKs to the phones, and everything works except what reads the web (links, Claude, holidays, weather). See [without internet access](docs/SELF-HOSTING.md#without-internet-access).
- **Without a server:** open a web app or install an APK and choose « Keep everything in this browser » or « Keep everything on this phone ». Connect a server later from the Administration.

## Upgrade

Read the [changelog](CHANGELOG.md) up to the new version, then upgrade the server first: set `UNLEASE_VERSION` to it in `.env` and run `docker compose pull && docker compose up -d`. Then install the release's APKs; the web apps update with the server. [UPGRADING.md](docs/UPGRADING.md) explains why the server goes first, the version tags, and how to go back.

## Claude, costs and privacy

Claude is optional: without an API key every app works, Carnet keeps links as they are, unread, and the questions to Claude stay off. With a key (set once for every app, kept on your server, the only part that talks to Anthropic), a link costs roughly one to three cents to read, the server stops at the monthly budget you set, and your notes and pages are never sent to read a link.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/privacy-dark.jpg">
  <img src="docs/images/privacy-light.jpg" alt="What leaves your server. Your notes, pages, events, contacts, photos, files, keys and secrets stay on it, with no analytics and no tracker. It leaves only when a feature needs it: Claude receives what it needs to file a link (its address, what the server read of it, your collections' names), a web search on a link for a module, or a page's text for a question, only with your key and within your budget; the pages you save are read by your server; your S3 storage, Seafile and Seerr, once you set them up; the calendars you subscribe to, and your country, a place's name or what you type for an address; your browser's push service carries an encrypted reminder if you turn notifications on. The apps themselves load a link's own picture until the server keeps a copy, and a video's player when you play it.">
</picture>

[PRIVACY.md](docs/PRIVACY.md) lists what each feature sends, to whom, when, and what it costs.

## Documentation

| | |
| --- | --- |
| [Self-hosting](docs/SELF-HOSTING.md) | Proxies, every setting, your data, backups, a LAN without internet |
| [Upgrading](docs/UPGRADING.md) | Versions, the server first, going back |
| [Privacy and costs](docs/PRIVACY.md) | What leaves your server, when, and what Claude costs |
| [Architecture](docs/ARCHITECTURE.md) | The suite, its apps and their data across apps, sync, Carnet's link reading |
| [Server API](server/README.md) | Every route, the configuration, the data on disk |
| [Changelog](CHANGELOG.md) | What changed in each release |

The full map, by what you need, is [docs/README.md](docs/README.md).

## Contributing

Issues and pull requests are welcome, in English or French. One repository holds the server, every app and the shared design system; to try a change, run the web apps on a server simulated in the page:

```bash
npm install
npm run dev -w web    # then open http://localhost:5173/notes?demo
```

[CONTRIBUTING.md](CONTRIBUTING.md) sets up the rest (the phone apps: [mobile/README.md](mobile/README.md)) and lists the checks. Please follow the [code of conduct](CODE_OF_CONDUCT.md); report a vulnerability privately as [SECURITY.md](SECURITY.md) says; [SUPPORT.md](SUPPORT.md) says where to ask a question. The README's pictures come from the demo and the design system: `npm run readme-images -w web` makes them again.

## Licence

[MIT](LICENSE).
