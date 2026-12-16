# Contributing

Thank you for helping. Issues and pull requests are welcome in English or French. Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Before you start

- For anything larger than a fix, open an issue first, so we agree on the shape before you spend time on it.
- Read `CLAUDE.md`: it is the list of conventions every change follows (the suite's layout, layers, how records are written and synced, the design system's rules, translations). It is written for coding agents and people alike. `docs/ARCHITECTURE.md` explains the suite, the sync and Carnet's link reading, `DESIGN.md` the design system.

## Set up

Node 24, plus Java 17 and the Android SDK for the phone apps.

```bash
npm install                                    # the root workspace: the shared packages' tools, the web apps, the server
cp server/.env.example server/.env             # set UNLEASE_TOKEN and UNLEASE_DATA_DIR=./data
(cd mobile/notes && npm install)               # an app for Android (here Carnet): its own install, React Native pins its own React, ESLint, Jest, Babel
```

The phone apps are `mobile/notes` (Carnet), `pages`, `contacts`, `calendar` (Agenda), `clock`, `radar`, `tasks` and `sport`, all on one shared layer (`mobile/shared`, no install of its own); install the ones you work on.

- The web apps: `npm run dev -w web`, then http://localhost:5173/notes (Carnet), /pages, /contacts, /agenda, /clock, /radar, /tasks or /sport. `?demo` runs them against a fake server inside the page (no server, no key, nothing spent).
- Server: `npm run dev -w server`.
- An Android app: `npm start` (Metro) and `npm run android` in its `mobile/<app>`, on a device or emulator ([mobile/README.md](mobile/README.md)). It installs a dev build (« Carnet Dev », `com.stephenprn.carnet.dev`) beside the app you use, never over it: connect it to a server of your own ([mobile/README.md#dev-builds](mobile/README.md#dev-builds)).

## Where things go

- `packages/core`: what every app shares (sync, ids, references, rich text, i18n, formatting, search, the apps' registry, the setup). `packages/design`: the design system's data. `packages/<app>`: an app's domain (`notes` for Carnet, `pages` for Pages), shared by its phone app, its web app and its part of the server.
- `web/shared`: the shell every web app shares (setup, Réglages, the Administration, storage, sync, components); `web/<app>`: an app's web app (its page, entry and screens). `mobile/shared`: what every phone app shares; `mobile/<app>`: an app's APK. `server/src/apps/<app>`: its part of the server; the rest of `server/src` is the platform, the same for every app.

## Running the tests

The shared packages, the web apps and the server are tested with [Vitest](https://vitest.dev), each phone app with Jest. Each part has one command that runs its typecheck, lint and tests; CI runs the same checks, and the dictionary check, on every push and pull request (`.github/workflows/ci.yml`).

```bash
npm run verify                                 # shared packages: typecheck, lint, tests
npm run verify -w web                          # the web apps and the website: the same, then their builds
npm run verify -w server                       # server: typecheck, tests
(cd mobile/notes && LANG=fr_FR.UTF-8 npm run verify)   # a phone app (its screen tests read French), mobile/shared's tests included
node tools/i18n/check.mjs                      # every sentence is English and has its French
```

While you work, run the tests alone, or only the ones you touch:

```bash
npm test                                       # the shared packages' tests
npx vitest run packages/notes                  # a package's
npx vitest packages/core/src/services          # watched, again on each save
npm test -w web -- --project notes             # one web app's (a project per app, `site` for the website)
npm test -w server -- test/calendar.test.ts    # one file of the server's
(cd mobile/tasks && npm test -- src/ui)        # part of a phone app's (Jest takes a path)
npm run test:coverage                          # the shared packages' tests with their coverage (coverage/packages)
npm run test:coverage -w server                # the server's (server/coverage); CI shows both on each run's summary page
```

Tests sit in a `__tests__/` folder beside what they test (`*.test.ts` or `*.test.tsx`), the server's in `server/test/`. A fix comes with the test that would have caught it; a change to the record types, the sync or a package's services comes with tests in its package, where both clients and the server get them.

## A few rules that bite

- `packages/` is compiled into the phone, the web and the server: no dependency, no React, React Native, Node or DOM API there, and `core` and `design` know no app, Carnet's package never imports Pages' (lint enforces all three).
- Every sentence the interface shows goes through `t()` from `@unlease/core/i18n`, written in English (the key), with its French in its package's dictionary (Carnet's: `packages/notes/src/i18n/fr/`, Pages': `packages/pages/src/i18n/fr/`, the shell's: `packages/core/src/i18n/fr/`; `node tools/i18n/check.mjs` refuses a French key and lists what is missing, `--move` files a sentence where every code using it can count on it). A new language is a dictionary beside the French one.
- A synced field is added to its record type's declaration (`packages/<app>/src/sync/types.ts`) and to that package's `sync/entities.ts`; ship the server before the apps.
- New records get `createId()` (a UUIDv7); a mention or an embed points at a type and an id (`packages/core/src/refs.ts`).
- Generated files (icons, widget resources, textures, the emoji catalogue, fonts) are rebuilt with their scripts in `tools/`, never edited by hand.
- Keep a change to what it is about: no unrelated reformatting or refactoring in the same pull request.

## Pull requests

One subject per pull request, with a short description of what changes for the person using the app and how you checked it (screenshots for anything visible, on both clients when both change). Commit messages are one line, `type: subject` (`fix: keep the caret when a block is turned into a list`).

Anything a person running Unlease would notice adds its line to `CHANGELOG.md`, under Unreleased and the right heading (Added, Changed, Deprecated, Removed, Fixed, Security), written for them; a break starts with **Breaking:** and says what to do. Leave the versions alone: a release sets them (`docs/RELEASING.md`).

By contributing you agree that your contribution is licensed under the MIT licence.
