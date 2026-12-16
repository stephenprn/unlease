/**
 * The apps this server can run, made once for `main.ts` and the tests (`test/helpers.ts`): a new
 * app's module is listed here alone. Every app is made and loaded whatever the Administration turned
 * on (its record types are known, its data synced and backed up); `AppRunner` and the routes' gate
 * follow what is on. What the apps share comes from the platform and is made here once: Claude's
 * client and what it has cost (`claude/`, `/api/usage`), the guarded fetcher that reads web
 * pages (`reading/`) with Meta's API for Instagram and Facebook posts (`reading/meta.ts`), and the
 * places found as they are typed (`places/`, `/api/places`).
 */
import type { Hono } from 'hono';
import type { BlobStore } from '../blobs/store';
import { ClaudeProvider } from '../claude/provider';
import { usageRoute } from '../claude/routes';
import { UsageStore } from '../claude/usage';
import type { Effort } from '../config';
import type { Database } from '../db/database';
import type { SettingsStore } from '../settings/store';
import type { SettingsChecks } from '../settings/update';
import type { RecordStore } from '../sync/records';
import type { PushRepair, PushRule, SyncService } from '../sync/service';
import { createFetcher, type Fetcher } from '../reading/fetcher';
import { checkMetaToken, MetaReader } from '../reading/meta';
import { PlaceFinder } from '../places/finder';
import { placesRoute } from '../places/routes';
import { immichRoutes } from '../immich/routes';
import { checkImmichServer } from '../immich/check';
import { LinkModelProvider } from './notes/analysis/provider';
import { READ_TASK } from './notes/analysis/usage';
import { createNotesApp, NOTES_PUSH_RULES, type NotesApp } from './notes';
import { checkSeerrServer } from './notes/seerr';
import { createCalendarApp, CALENDAR_PUSH_RULES, type CalendarApp } from './calendar';
import { createContactsApp, CONTACTS_PUSH_RULES, type ContactsApp } from './contacts';
import { createPagesApp, PAGES_PUSH_REPAIRS, PAGES_PUSH_RULES, type PagesApp } from './pages';
import { createClockApp, type ClockApp } from './clock';
import { createRadarApp, type RadarApp } from './radar';
import { createTasksApp, type TasksApp } from './tasks';
import { createSportApp, type SportApp } from './sport';
import { checkStravaApp } from './sport/strava/client';
import type { Env, ServerApp } from './types';

/** Every app's rules for what a push brings, given to the sync before any app is made: they hold whatever is on. */
export const PUSH_RULES: readonly PushRule[] = [...NOTES_PUSH_RULES, ...PAGES_PUSH_RULES, ...CALENDAR_PUSH_RULES, ...CONTACTS_PUSH_RULES];

/** Every app's repairs of a whole push (`PushRepair`), given to the sync with the rules. */
export const PUSH_REPAIRS: readonly PushRepair[] = [...PAGES_PUSH_REPAIRS];

export interface AppDeps {
  readonly db: Database;
  readonly sync: SyncService;
  readonly records: RecordStore;
  readonly blobs: BlobStore;
  readonly settings: SettingsStore;
  /** What Claude has cost, shared by every person's apps (the platform's file): one monthly budget. */
  readonly usage?: UsageStore;
  /** How hard Claude thinks, and how many links are read at once. */
  readonly claudeEffort: Effort;
  readonly analysisConcurrency: number;
  /** Photon's address for the places offered as they are typed (`UNLEASE_PLACES_URL`); null or absent: off. */
  readonly placesUrl?: string | null;
  /** France's address registry, asked with Photon for a French search (`UNLEASE_PLACES_FR_URL`); null or absent: not asked. */
  readonly placesFrUrl?: string | null;
  /** What tests stand in for: how pages are fetched, how Claude is reached, how Seerr is called. */
  readonly fetcher?: Fetcher;
  readonly claude?: ClaudeProvider;
  readonly seerrFetch?: typeof fetch;
  /** How push services are reached, for the web's reminders. */
  readonly pushFetch?: typeof fetch;
  /** How the places' geocoder is reached. */
  readonly placesFetch?: typeof fetch;
  /** How Immich is reached. */
  readonly immichFetch?: typeof fetch;
  /** How Meta's Graph API is reached. */
  readonly metaFetch?: typeof fetch;
  /** How Strava is reached. */
  readonly stravaFetch?: typeof fetch;
  readonly now?: () => number;
  /** How often Radar looks for subjects due; tests set it. */
  readonly radarTickMs?: number;
}

export interface Suite {
  /** In the suite's order (`READY_APPS`). */
  readonly apps: readonly ServerApp[];
  readonly notes: NotesApp;
  readonly pages: PagesApp;
  readonly contacts: ContactsApp;
  readonly calendar: CalendarApp;
  readonly clock: ClockApp;
  readonly radar: RadarApp;
  readonly tasks: TasksApp;
  readonly sport: SportApp;
  /** What Claude has cost, month by month, every app's calls together. */
  readonly usage: UsageStore;
  /** Routes the apps share, served whatever is on: Claude's spending, the places found as they are typed, Immich. */
  readonly routes: (app: Hono<Env>) => void;
  /** How the Administration's settings that belong to an app are tried (Seerr, Carnet's; the holidays, Agenda's; Strava's application, Sport's). */
  readonly checks: Partial<SettingsChecks>;
}

export function createApps(deps: AppDeps): Suite {
  const { db, sync, records, blobs, settings } = deps;
  const now = deps.now ?? Date.now;
  // `analyses` counts Carnet's links read; every app's calls count in the costs.
  const usage = deps.usage ?? new UsageStore(db, now, { counted: [READ_TASK] });
  const claude = deps.claude ?? new ClaudeProvider(settings, { effort: deps.claudeEffort });
  const fetcher = deps.fetcher ?? createFetcher();
  // Meta's token is the server's, read on every link: a new one applies at once, a refused one is left alone.
  const social = new MetaReader({
    config: () => {
      const meta = settings.meta();
      return meta && meta.refusedAt === null ? meta : null;
    },
    refused: at => settings.markMetaRefused(at),
    ...(deps.metaFetch ? { fetcher: deps.metaFetch } : {}),
    now,
  });
  const shared = { db, sync, records, blobs, settings, usage, fetcher, social, now };
  const links = new LinkModelProvider(claude);
  const notes = createNotesApp({ ...shared, analysis: () => links.current(), claude: () => claude.current(), analysisConcurrency: deps.analysisConcurrency, ...(deps.seerrFetch ? { seerrFetch: deps.seerrFetch } : {}) });
  const pages = createPagesApp({ ...shared, claude: () => claude.current() });
  const contacts = createContactsApp({ db, sync, blobs, fetcher });
  const calendar = createCalendarApp({ db, sync, records, settings, usage, claude: () => claude.current(), fetcher, now, ...(deps.pushFetch ? { pushFetch: deps.pushFetch } : {}) });
  const clock = createClockApp({ db, fetcher, now });
  const radar = createRadarApp({ sync, records, usage, claude: () => claude.current(), now, ...(deps.radarTickMs ? { tickMs: deps.radarTickMs } : {}) });
  const tasks = createTasksApp({ sync, records, now });
  const sport = createSportApp({ sync, records, settings, now, ...(deps.stravaFetch ? { stravaFetch: deps.stravaFetch } : {}) });
  const seerrFetch = deps.seerrFetch;
  const places = new PlaceFinder({ photon: deps.placesUrl ?? null, registry: deps.placesUrl ? (deps.placesFrUrl ?? null) : null }, now, deps.placesFetch ?? fetch);
  return {
    apps: [notes, pages, calendar, contacts, clock, radar, tasks, sport],
    notes,
    pages,
    contacts,
    calendar,
    clock,
    radar,
    tasks,
    sport,
    usage,
    routes: app => {
      usageRoute(app, { usage, settings, now });
      placesRoute(app, { places });
      immichRoutes(app, { settings, blobs, now, ...(deps.immichFetch ? { fetcher: deps.immichFetch } : {}) });
    },
    checks: { checkSeerr: config => checkSeerrServer(config, seerrFetch), checkHolidays: calendar.holidays.check, checkImmich: config => checkImmichServer(config, deps.immichFetch), checkMeta: token => checkMetaToken(token, deps.metaFetch), checkStrava: app => checkStravaApp(app, deps.stravaFetch) },
  };
}
