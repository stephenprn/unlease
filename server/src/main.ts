/**
 * Boot: configuration, the database, the platform's services (sync, files, settings), the apps
 * this server can run (`apps/registry.ts`: Carnet, Pages; those the Administration turned on run),
 * the hourly chores, the drive, backups and restores, and the HTTP server; and a clean stop on
 * SIGTERM, which releases long polls at once and lets each app stop its work (Carnet's interrupted
 * link readings stay pending for the next start).
 */
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { SUITE_SLUG } from '@unlease/core/apps';
import { Administration } from './admin';
import { createApp, VERSION } from './app';
import { AccountStore } from './accounts/store';
import { READ_TASK } from './apps/notes/analysis/usage';
import { ClaudeProvider } from './claude/provider';
import { UsageStore } from './claude/usage';
import { RestoreService } from './backup/restore';
import { BackupService } from './backup/service';
import { BlobStore } from './blobs/store';
import { ConfigError, loadConfig, weakTokenWarning, type Config } from './config';
import { openDatabase } from './db/database';
import { DriveSync } from './drive/sync';
import { collectFiles } from './jobs/housekeeping';
import { log } from './log';
import { createFetcher } from './reading/fetcher';
import { SettingsStore } from './settings/store';
import { CalendarSharing } from './sharing/calendars';
import { Sharing } from './sharing/service';
import { ShareStore } from './sharing/store';
import { Worlds } from './worlds/worlds';

const NAME = `${SUITE_SLUG}-server`;

function configOrExit(): Config {
  try {
    return loadConfig(process.env);
  } catch (error) {
    if (error instanceof ConfigError) {
      process.stderr.write(`${NAME}: ${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

const config = configOrExit();
// Warned, never refused: a server that ran with a short token keeps starting.
const weakToken = weakTokenWarning(config.token);
if (weakToken) log.warn(weakToken);
mkdirSync(join(config.dataDir, 'blobs'), { recursive: true });
// Archives being written or restored: what a stop left there is of no use.
const tmpDir = join(config.dataDir, 'tmp');
rmSync(tmpDir, { recursive: true, force: true });
mkdirSync(tmpDir, { recursive: true });
const db = openDatabase(join(config.dataDir, `${SUITE_SLUG}.sqlite`));

// The platform's parts, every person's: settings, files, Claude's spending.
const blobs = new BlobStore(db, join(config.dataDir, 'blobs'));
const settings = new SettingsStore(db, {
  apiKey: config.anthropicApiKey,
  model: config.claudeModel,
  budgetUsd: config.monthlyBudgetUsd,
});
const usage = new UsageStore(db, Date.now, { counted: [READ_TASK] });
const claude = new ClaudeProvider(settings, { effort: config.claudeEffort });
const fetcher = createFetcher();

// The people: a server from before accounts gets its founding account, whose world is this file.
const accounts = new AccountStore(db);
accounts.ensureFounding();
const worlds = new Worlds(accounts, {
  dataDir: config.dataDir,
  db,
  settings,
  blobs,
  usage,
  apps: { claudeEffort: config.claudeEffort, analysisConcurrency: config.analysisConcurrency, placesUrl: config.placesUrl, placesFrUrl: config.placesFrUrl, claude, fetcher },
});
const founding = worlds.founding();
// The files from before accounts are the first account's.
blobs.reassign(null, founding.userId);
const { clock } = founding;

// A server from before the first run existed, holding data, was set up; a new one waits for its first run.
settings.settleSetup(!founding.records.holdsNothing());

const { apps } = founding.suite;
// The files are every person's: collected once no world names them, hourly.
const collector = setInterval(() => {
  void collectFiles(blobs, worlds.all().map(world => ({ apps: world.suite.apps, records: world.records, sync: world.sync })), Date.now)
    .then(removed => {
      if (removed > 0) log.info('files collected', { removed });
    })
    .catch(error => log.error('collecting files failed', { error }));
}, 3_600_000);
collector.unref();
// Sharing between people: every sync goes through it; shares whose record is gone end hourly.
const shareStore = new ShareStore(db);
const sharing = new Sharing({ accounts, worlds, store: shareStore });
// Calendars shared between people: invitations, and each accepted calendar kept as its owner's is.
const calendars = new CalendarSharing({ accounts, worlds, shares: shareStore });
const shareTidy = setInterval(() => {
  try {
    sharing.tidy();
    calendars.reconcileAll();
  } catch (error) {
    log.error('tidying shares failed', { error });
  }
}, 3_600_000);
shareTidy.unref();
const sessions = setInterval(() => accounts.endIdleSessions(), 6 * 3_600_000);
sessions.unref();

const drive = new DriveSync({ db, records: founding.records, blobs, settings, apps, holdings: () => worlds.holdings() });
blobs.useRemote(drive);
drive.start();
const backups = new BackupService({ db, records: founding.records, blobs, settings, sync: founding.sync, tmpDir, version: VERSION, drive, apps, holdings: () => worlds.holdings(), shares: () => shareStore.exportAll() });
backups.start();
const restore = new RestoreService({ sync: founding.sync, records: founding.records, blobs, settings, tmpDir, drive, onFiles: () => drive.kick(), exclusive: work => backups.exclusive(work), accounts, worlds, shares: shareStore });
const admin = new Administration({ db, apps, blobs, backups, drive, restore, tmpDir, version: VERSION, holdings: () => worlds.holdings() });

let stopping = false;
const app = createApp({ config, accounts, worlds, sharing, onPersonRemoved: () => calendars.reconcileAll(), blobs, settings, checks: founding.suite.checks, admin, stopping: () => stopping });
const server = serve({ fetch: app.fetch, port: config.port }, info => {
  const live = settings.effective();
  log.info(`${NAME} listening`, {
    version: VERSION,
    port: info.port,
    dataDir: config.dataDir,
    apps: founding.runner.on().map(one => one.id),
    people: accounts.all().length,
    setup: settings.setupDone() ? 'done' : 'waiting for its first run',
    web: config.webDir ? `the app from ${config.webDir}` : 'API only',
    node: clock.node,
    analysis: live.apiKey ? `${live.model}, key from ${live.keySource}, effort ${config.claudeEffort}` : 'off until a Claude key is set in the apps',
    monthlyBudgetUsd: live.budgetUsd,
    backup: settings.backup()?.recurrence ?? 'off',
    drive: settings.drive() ? `seafile${settings.drive()?.leaving ? ' (bringing files back)' : ''}` : 'off',
    places: config.placesUrl ? [config.placesUrl, config.placesFrUrl].filter(Boolean).join(' + ') : 'off',
    clientAddress: config.trustedProxyHeader ? `from ${config.trustedProxyHeader}` : 'the connection',
  });
});

worlds.start();
calendars.start();

async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log.info('stopping', { signal });
  setTimeout(() => process.exit(1), 10_000).unref();
  backups.stop();
  drive.stop();
  // Answer the long polls now; then wait for requests in flight before closing the database.
  const closed = new Promise<void>(resolve => server.close(() => resolve()));
  if ('closeIdleConnections' in server) server.closeIdleConnections();
  calendars.stop();
  sharing.changes.close();
  await worlds.stop();
  await closed;
  db.close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', error => {
  log.error('unhandled rejection', { error });
});
