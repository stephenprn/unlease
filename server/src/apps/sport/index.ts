/**
 * Sport on the server: its records sync like every app's (a session is timed and its rests rung on
 * the device). Hourly, its bin empties (`bin.ts`); archives hold its sessions and routines
 * (`markdown.ts`). Each person may link their Strava account: their activities come in as sessions
 * (`strava/`, its routes in `routes.ts`), read every quarter of an hour while Sport runs.
 */
import '@unlease/sport/sync/types';
import type { SettingsStore } from '../../settings/store';
import type { SyncService } from '../../sync/service';
import type { RecordStore } from '../../sync/records';
import type { ServerApp } from '../types';
import { tidySport } from './bin';
import { FOLDER, sportMarkdown } from './markdown';
import { sportPublicRoutes, sportRoutes } from './routes';
import { StravaImporter } from './strava/importer';

export interface SportAppOptions {
  readonly sync: SyncService;
  readonly records: RecordStore;
  readonly settings: SettingsStore;
  /** How Strava is reached; tests stand in for it. */
  readonly stravaFetch?: typeof fetch;
  readonly now: () => number;
}

export type SportApp = ServerApp & { readonly strava: StravaImporter };

export function createSportApp(options: SportAppOptions): SportApp {
  const strava = new StravaImporter({ settings: options.settings, records: options.records, sync: options.sync, now: options.now, ...(options.stravaFetch ? { fetcher: options.stravaFetch } : {}) });
  return {
    id: 'sport',
    strava,
    readme: `\`${FOLDER}/\` : vos séances, leurs exercices et leurs séries, et vos séances types (\`${FOLDER}.md\`).`,
    routes: app => sportRoutes(app, { settings: options.settings, strava }),
    publicRoutes: app => sportPublicRoutes(app, { strava }),
    start: () => strava.start(),
    stop: () => strava.stop(),
    chores: now => tidySport(options.records, options.sync, now),
    markdown: all => sportMarkdown(all),
  };
}
