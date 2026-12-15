/**
 * Sport on the server: its records sync like every app's; it has no routes of its own (a session is
 * timed and its rests rung on the device). Hourly, its bin empties (`bin.ts`); archives hold its
 * sessions and routines (`markdown.ts`).
 */
import '@unlease/sport/sync/types';
import type { SyncService } from '../../sync/service';
import type { RecordStore } from '../../sync/records';
import type { ServerApp } from '../types';
import { tidySport } from './bin';
import { FOLDER, sportMarkdown } from './markdown';

export interface SportAppOptions {
  readonly sync: SyncService;
  readonly records: RecordStore;
  readonly now: () => number;
}

export type SportApp = ServerApp;

export function createSportApp(options: SportAppOptions): SportApp {
  return {
    id: 'sport',
    readme: `\`${FOLDER}/\` : vos séances, leurs exercices et leurs séries, et vos séances types (\`${FOLDER}.md\`).`,
    chores: now => tidySport(options.records, options.sync, now),
    markdown: all => sportMarkdown(all),
  };
}
