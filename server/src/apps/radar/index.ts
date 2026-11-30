/**
 * Radar on the server: the subjects people follow are searched on the web by Claude, each on its
 * schedule or when a device asks (`searcher.ts`), and what is new is written as a briefing record the
 * devices sync. It has no routes of its own: a refresh is asked by writing the subject's
 * `refreshAsked`, so it works offline and reaches the server with the next sync. Hourly, its bin
 * empties and old briefings go (`bin.ts`); archives hold its subjects and their latest news
 * (`markdown.ts`).
 */
import '@unlease/radar/sync/types';
import type { SyncRecord } from '@unlease/core/sync/record';
import { SUBJECT_TYPE } from '@unlease/radar/sync/types';
import type { ClaudeContext } from '../../claude/provider';
import type { UsageStore } from '../../claude/usage';
import type { RecordStore } from '../../sync/records';
import type { SyncService } from '../../sync/service';
import type { ServerApp } from '../types';
import { tidyRadar } from './bin';
import { FOLDER, radarMarkdown } from './markdown';
import { RadarSearcher } from './searcher';

export interface RadarAppOptions {
  readonly sync: SyncService;
  readonly records: RecordStore;
  readonly usage: UsageStore;
  readonly claude: () => ClaudeContext;
  readonly now: () => number;
  readonly tickMs?: number;
}

export interface RadarApp extends ServerApp {
  readonly searcher: RadarSearcher;
}

export function createRadarApp(options: RadarAppOptions): RadarApp {
  const searcher = new RadarSearcher(options);
  return {
    id: 'radar',
    readme: `\`${FOLDER}/\` : les sujets que vous suivez et leurs dernières nouvelles (\`${FOLDER}.md\`).`,
    searcher,
    // A subject added or a refresh asked is searched without waiting for the next tick.
    stored: (records: readonly SyncRecord[]) => {
      if (records.some(record => record.type === SUBJECT_TYPE)) queueMicrotask(() => searcher.tick());
    },
    start: () => searcher.start(),
    stop: () => searcher.stop(),
    chores: now => tidyRadar(options.records, options.sync, now),
    markdown: all => radarMarkdown(all),
  };
}
