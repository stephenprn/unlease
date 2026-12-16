/**
 * Settings set from the apps' Administration, one row per key: the apps the server runs and
 * whether its first run is over, link reading
 * (the Claude key, the model, the monthly budget, with the environment as a
 * fallback: an app value wins, then the environment, then the default), the
 * questions about the pages, the S3 backup, the drive that holds the files, Seerr, Immich, Meta's token and Strava's application (with each person's link through it). They are read on every use,
 * so a change applies without a restart. Secrets are stored as they are and
 * only their last characters leave the server.
 */
import { randomBytes } from 'node:crypto';
import type { StatementSync } from 'node:sqlite';
import { READY_APPS, type AppId } from '@unlease/core/apps';
import {
  BACKUP_KEEP_DEFAULT,
  COUNTRY_PATTERN,
  DEFAULT_WORK_DAYS,
  parseWorkDays,
  REGION_PATTERN,
  DRIVE_FOLDER_DEFAULT,
  isBackupRecurrence,
  isClaudeModel,
  isPagesReach,
  isStorageClass,
  NO_META,
  NO_STRAVA,
  PAGES_ASK_DEFAULTS,
  parseEnabledApps,
  type BackupRecurrence,
  type CalendarSettings,
  type ClaudeModel,
  type DriveProvider,
  type PagesAskSettings,
  type ServerSettings,
  type StorageClass,
  type StravaSettings,
} from '@unlease/core/sync/settings';
import { transaction, type Database } from '../db/database';

/** What the environment provides, defaults already applied to the model and budget. */
export interface SettingsFallbacks {
  readonly apiKey: string | null;
  readonly model: ClaudeModel;
  readonly budgetUsd: number;
}

export interface EffectiveSettings {
  readonly apiKey: string | null;
  readonly keySource: 'app' | 'env' | null;
  readonly model: ClaudeModel;
  readonly budgetUsd: number;
}

export interface SettingsChanges {
  /** A new app key, or null to remove it (the environment's key, if any, applies again). */
  apiKey?: string | null;
  model?: ClaudeModel;
  budgetUsd?: number;
}

/** Where backups go; complete or absent. */
export interface BackupConfig {
  readonly endpoint: string;
  readonly region: string;
  readonly bucket: string;
  readonly prefix: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly recurrence: BackupRecurrence;
  /** Days a snapshot stays on S3 (the newest one always does). */
  readonly keep: number;
  /** The class files and snapshots are sent in from now on. */
  readonly storageClass: StorageClass;
}

/** Seerr, for the films and series modules: its address, and its API key when one was given. */
export interface SeerrConfig {
  readonly url: string;
  readonly apiKey: string;
}

/** Immich, for the photos shown in pages and a contact's face: its address and its API key. */
export interface ImmichConfig {
  readonly url: string;
  readonly apiKey: string;
}

/** Which Graph API a Meta token opens: Facebook Login's (`graph.facebook.com`) or Instagram Login's (`graph.instagram.com`). */
export type MetaHost = 'facebook' | 'instagram';

/** Meta's token, for Instagram and Facebook links, and what trying it found. */
export interface MetaConfig {
  readonly token: string;
  readonly host: MetaHost;
  /** The Instagram professional account it reads through. */
  readonly igId: string;
  readonly igUsername: string;
  /** When it stops working (ms), as Meta said; null: never, or not said. */
  readonly expiresAt: number | null;
  /** When Meta refused it while reading a link; null: it works. */
  readonly refusedAt: number | null;
}

/** The drive that holds the files; complete or absent. */
export interface DriveConfig {
  readonly provider: DriveProvider;
  readonly url: string;
  readonly token: string;
  readonly folder: string;
  /** The library the token opens, as found when it was checked. */
  readonly repoId: string;
  readonly library: string;
  /** Being turned off: its files come back first. */
  readonly leaving: boolean;
}

/** Strava's API application, for Sport: the server's. */
export interface StravaApp {
  readonly clientId: string;
  readonly clientSecret: string;
}

/** A person's Strava account linked through the application: their own, in their world's settings. */
export interface StravaLink {
  /** The application it was made through: another one set since, and the link is gone. */
  readonly clientId: string;
  readonly athleteId: string;
  /** Their name on Strava, as it said when linked. */
  readonly athlete: string;
  readonly accessToken: string;
  /** Strava hands a new one now and then, and the old one stops working at once: always the latest. */
  readonly refreshToken: string;
  /** When the access token stops working, ms. */
  readonly expiresAt: number;
  readonly connectedAt: number;
}

/** A link asked for and not yet answered: its secret, the address Strava sends back to, where the browser goes next, when it was asked. */
export interface StravaPending {
  readonly state: string;
  readonly redirect: string;
  readonly back: string;
  readonly at: number;
}

const STRAVA_LINK = 'strava.link';
const STRAVA_PENDING = 'strava.pending';
const STRAVA_IMPORTED = 'strava.importedAt';
const STRAVA_REFUSED = 'strava.refusedAt';
/** The start (s since 1970) the next reading of activities begins at. */
const STRAVA_AFTER = 'strava.after';

const APPS_KEY = 'apps.enabled';
const SETUP_KEY = 'setup.done';
const KEY = 'anthropicApiKey';
const MODEL = 'model';
const BUDGET = 'budgetUsd';
const BACKUP_KEYS = ['endpoint', 'region', 'bucket', 'prefix', 'accessKeyId', 'secretAccessKey', 'recurrence', 'keep', 'storageClass'] as const;
const DRIVE_KEYS = ['provider', 'url', 'token', 'folder', 'repoId', 'library', 'leaving'] as const;
const SEERR_KEYS = ['url', 'apiKey'] as const;
const IMMICH_KEYS = ['url', 'apiKey'] as const;
const META_KEYS = ['token', 'host', 'igId', 'igUsername', 'expiresAt', 'refusedAt'] as const;

const CALENDAR_COUNTRY = 'calendar.country';
const CALENDAR_REGION = 'calendar.region';
const CALENDAR_PUBLISH = 'calendar.publish';
const CALENDAR_ASK = 'calendar.ask';
/** The days worked, as `1,2,3,4,5` ('' none); absent: Monday to Friday. */
const CALENDAR_WORK_DAYS = 'calendar.workDays';

/** Agenda's public holidays: a country, and maybe one of its regions. */
export interface HolidaysConfig {
  readonly country: string | null;
  readonly region: string | null;
}

/** What changes of Agenda's settings, checked by `applySettingsPatch`. */
export interface CalendarChanges {
  readonly holidays?: HolidaysConfig;
  readonly publish?: boolean | 'renew';
  readonly ask?: boolean;
  readonly workDays?: readonly number[];
}

const hintOf = (secret: string): string => `…${secret.slice(-4)}`;
const storageClassOf = (value: unknown): StorageClass => (isStorageClass(value) ? value : 'STANDARD');

export class SettingsStore {
  private readonly all: StatementSync;
  private readonly put: StatementSync;
  private readonly remove: StatementSync;
  private readonly driveFiles: StatementSync;
  /** A person's own settings (`forPerson`): their database's; the platform's own for the first account. */
  private readonly ownDb: Database;
  private readonly ownAll: StatementSync;
  private readonly ownPut: StatementSync;
  private readonly ownRemove: StatementSync;
  private readonly appsListeners: Set<(enabled: readonly AppId[]) => void>;
  private readonly holidaysListeners = new Set<(holidays: HolidaysConfig) => void>();

  constructor(
    private readonly db: Database,
    private readonly fallbacks: SettingsFallbacks,
    person?: { readonly db: Database; readonly of: SettingsStore },
  ) {
    this.all = db.prepare('SELECT key, value FROM settings');
    this.put = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value');
    this.remove = db.prepare('DELETE FROM settings WHERE key = ?');
    this.driveFiles = db.prepare('SELECT COUNT(*) AS count FROM drive_files');
    this.ownDb = person?.db ?? db;
    this.ownAll = person ? person.db.prepare('SELECT key, value FROM settings') : this.all;
    this.ownPut = person ? person.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value') : this.put;
    this.ownRemove = person ? person.db.prepare('DELETE FROM settings WHERE key = ?') : this.remove;
    // Which apps run is the server's: every person's store tells the same listeners.
    this.appsListeners = person ? person.of.appsListeners : new Set();
  }

  /**
   * The settings as one person has them: the server's (the apps, Claude, S3, the drive, Seerr), and
   * their own, kept in their world's database: the holidays' country, the days they work, their
   * published calendar, their Immich. The first account's are the platform's file's, where the
   * server before accounts kept them.
   */
  forPerson(db: Database): SettingsStore {
    return db === this.db ? this : new SettingsStore(this.db, this.fallbacks, { db, of: this });
  }

  private ownStored(): Map<string, unknown> {
    return new Map((this.ownAll.all() as unknown as { key: string; value: unknown }[]).map(row => [row.key, row.value]));
  }

  /** The apps the server runs: every ready one until the Administration (or the first run) chose. */
  enabledApps(): AppId[] {
    const stored = this.stored().get(APPS_KEY);
    let parsed: unknown = null;
    try {
      parsed = typeof stored === 'string' ? JSON.parse(stored) : null;
    } catch {
      parsed = null;
    }
    return parseEnabledApps(parsed) ?? [...READY_APPS];
  }

  /** Ready apps only, at least one (`parseEnabledApps`): checked by `applySettingsPatch`. Tells the listeners when the list changes. */
  updateApps(enabled: readonly AppId[]): void {
    const next = parseEnabledApps(enabled);
    if (!next) return;
    const before = this.enabledApps();
    this.put.run(APPS_KEY, JSON.stringify(next));
    if (before.join() !== next.join()) for (const listener of this.appsListeners) listener(next);
  }

  /** Hears every change of the apps the server runs (their background work starts and stops). */
  onApps(listener: (enabled: readonly AppId[]) => void): () => void {
    this.appsListeners.add(listener);
    return () => this.appsListeners.delete(listener);
  }

  /** The server's own first run is over: the next device skips it. False until it is said so. */
  setupDone(): boolean {
    return this.stored().get(SETUP_KEY) === 1;
  }

  /** Once over, for good: nothing sets it back (a restore leaves settings alone). */
  markSetupDone(): void {
    this.put.run(SETUP_KEY, 1);
  }

  /**
   * At start, once: a server that never stored the flag (one from before it existed) is set up when
   * it already holds data, and a new one is not. Stored either way, so data that comes later (a
   * device syncing before the first run ends) never passes for an old server.
   */
  settleSetup(holdsData: boolean): void {
    if (this.stored().has(SETUP_KEY)) return;
    this.put.run(SETUP_KEY, holdsData ? 1 : 0);
  }

  /** Files the drive holds for the server, or still has to delete. */
  driveFileCount(): number {
    return Number((this.driveFiles.get() as { count: number }).count);
  }

  private stored(): Map<string, unknown> {
    return new Map((this.all.all() as unknown as { key: string; value: unknown }[]).map(row => [row.key, row.value]));
  }

  effective(): EffectiveSettings {
    const stored = this.stored();
    const appKey = stored.get(KEY);
    const model = stored.get(MODEL);
    const budget = stored.get(BUDGET);
    const fromApp = typeof appKey === 'string' && appKey.length > 0 ? appKey : null;
    return {
      apiKey: fromApp ?? this.fallbacks.apiKey,
      keySource: fromApp ? 'app' : this.fallbacks.apiKey ? 'env' : null,
      model: isClaudeModel(model) ? model : this.fallbacks.model,
      budgetUsd: typeof budget === 'number' && Number.isFinite(budget) && budget >= 0 ? budget : this.fallbacks.budgetUsd,
    };
  }

  /** The S3 settings, or null until an endpoint, a bucket and both keys are set. */
  backup(): BackupConfig | null {
    const stored = this.stored();
    const text = (name: string): string => {
      const value = stored.get(`backup.${name}`);
      return typeof value === 'string' ? value : '';
    };
    const recurrence = text('recurrence');
    const keep = stored.get('backup.keep');
    const config: BackupConfig = {
      endpoint: text('endpoint'),
      region: text('region'),
      bucket: text('bucket'),
      prefix: text('prefix'),
      accessKeyId: text('accessKeyId'),
      secretAccessKey: text('secretAccessKey'),
      recurrence: isBackupRecurrence(recurrence) ? recurrence : 'off',
      keep: typeof keep === 'number' && Number.isInteger(keep) && keep >= 1 ? keep : BACKUP_KEEP_DEFAULT,
      storageClass: storageClassOf(stored.get('backup.storageClass')),
    };
    return config.endpoint && config.region && config.bucket && config.accessKeyId && config.secretAccessKey ? config : null;
  }

  /** The drive, or null when the server keeps its files itself. */
  drive(): DriveConfig | null {
    const stored = this.stored();
    const text = (name: string): string => {
      const value = stored.get(`drive.${name}`);
      return typeof value === 'string' ? value : '';
    };
    if (text('provider') !== 'seafile' || !text('url') || !text('token') || !text('repoId')) return null;
    return {
      provider: 'seafile',
      url: text('url'),
      token: text('token'),
      folder: text('folder') || DRIVE_FOLDER_DEFAULT,
      repoId: text('repoId'),
      library: text('library'),
      leaving: stored.get('drive.leaving') === 1,
    };
  }

  /** Questions about the pages: off until the Administration turns them on. */
  pages(): PagesAskSettings {
    const stored = this.stored();
    const flag = (name: 'enabled' | 'everywhere' | 'web'): boolean => {
      const value = stored.get(`pages.${name}`);
      return value === 1 ? true : value === 0 ? false : PAGES_ASK_DEFAULTS[name];
    };
    const reach = stored.get('pages.reach');
    return { enabled: flag('enabled'), everywhere: flag('everywhere'), web: flag('web'), reach: isPagesReach(reach) ? reach : PAGES_ASK_DEFAULTS.reach };
  }

  updatePages(changes: Partial<PagesAskSettings>): void {
    transaction(this.db, () => {
      for (const name of ['enabled', 'everywhere', 'web'] as const) {
        const value = changes[name];
        if (value !== undefined) this.put.run(`pages.${name}`, value ? 1 : 0);
      }
      if (changes.reach !== undefined) this.put.run('pages.reach', changes.reach);
    });
  }

  /** Agenda's public holidays: none until the setup or the Administration picks a country. */
  holidays(): HolidaysConfig {
    const stored = this.ownStored();
    const country = stored.get(CALENDAR_COUNTRY);
    const region = stored.get(CALENDAR_REGION);
    const code = typeof country === 'string' && COUNTRY_PATTERN.test(country) ? country : null;
    return { country: code, region: code && typeof region === 'string' && REGION_PATTERN.test(region) && region.startsWith(`${code}-`) ? region : null };
  }

  /** The published calendar's secret, or null while it is not published. */
  publishSecret(): string | null {
    const value = this.ownStored().get(CALENDAR_PUBLISH);
    return typeof value === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(value) ? value : null;
  }

  calendar(): CalendarSettings {
    const secret = this.publishSecret();
    return { holidays: this.holidays(), publishPath: secret ? `/ical/${secret}.ics` : null, ask: this.stored().get(CALENDAR_ASK) === 1, workDays: this.workDays() };
  }

  /** The days worked: Monday to Friday until set. */
  workDays(): readonly number[] {
    const value = this.ownStored().get(CALENDAR_WORK_DAYS);
    if (typeof value !== 'string') return DEFAULT_WORK_DAYS;
    return value === '' ? [] : (parseWorkDays(value.split(',').map(Number)) ?? DEFAULT_WORK_DAYS);
  }

  /** Hears every change of the holidays' country or region (the server fetches them again). */
  onHolidays(listener: (holidays: HolidaysConfig) => void): () => void {
    this.holidaysListeners.add(listener);
    return () => this.holidaysListeners.delete(listener);
  }

  updateCalendar(changes: CalendarChanges): void {
    const before = this.holidays();
    // The person's own: their holidays, their published calendar, the days they work.
    transaction(this.ownDb, () => {
      if (changes.holidays) {
        if (changes.holidays.country) this.ownPut.run(CALENDAR_COUNTRY, changes.holidays.country);
        else this.ownRemove.run(CALENDAR_COUNTRY);
        if (changes.holidays.country && changes.holidays.region) this.ownPut.run(CALENDAR_REGION, changes.holidays.region);
        else this.ownRemove.run(CALENDAR_REGION);
      }
      if (changes.publish === false) this.ownRemove.run(CALENDAR_PUBLISH);
      // Published again, it keeps the address it had; renewed, the old one stops answering.
      else if (changes.publish === 'renew' || (changes.publish === true && !this.publishSecret())) this.ownPut.run(CALENDAR_PUBLISH, randomBytes(24).toString('base64url'));
      if (changes.workDays !== undefined) this.ownPut.run(CALENDAR_WORK_DAYS, changes.workDays.join(','));
    });
    // The server's: whether Agenda asks Claude.
    if (changes.ask !== undefined) this.put.run(CALENDAR_ASK, changes.ask ? 1 : 0);
    const after = this.holidays();
    if (before.country !== after.country || before.region !== after.region) for (const listener of this.holidaysListeners) listener(after);
  }

  /** Seerr, or null when it is not linked. */
  seerr(): SeerrConfig | null {
    const stored = this.stored();
    const url = stored.get('seerr.url');
    const apiKey = stored.get('seerr.apiKey');
    return typeof url === 'string' && url ? { url, apiKey: typeof apiKey === 'string' ? apiKey : '' } : null;
  }

  /** Meta's token and what trying it found, or null when none is set. */
  meta(): MetaConfig | null {
    const stored = this.stored();
    const token = stored.get('meta.token');
    const igId = stored.get('meta.igId');
    const igUsername = stored.get('meta.igUsername');
    if (typeof token !== 'string' || !token || typeof igId !== 'string' || typeof igUsername !== 'string') return null;
    const time = (key: string): number | null => {
      const value = stored.get(key);
      return typeof value === 'number' && value > 0 ? value : null;
    };
    return { token, host: stored.get('meta.host') === 'instagram' ? 'instagram' : 'facebook', igId, igUsername, expiresAt: time('meta.expiresAt'), refusedAt: time('meta.refusedAt') };
  }

  /** Meta's token, whole (a new one starts unrefused); null forgets it. */
  updateMeta(config: MetaConfig | null): void {
    transaction(this.db, () => {
      for (const name of META_KEYS) {
        const value = config?.[name];
        if (value !== null && value !== undefined && value !== '') this.put.run(`meta.${name}`, value);
        else this.remove.run(`meta.${name}`);
      }
    });
  }

  /** Meta refused the token while reading a link: the Administration says so, and links are read from their pages until a new one comes. */
  markMetaRefused(at: number): void {
    if (this.meta()) this.put.run('meta.refusedAt', at);
  }

  /** Immich, or null when it is not linked (address and key both set). */
  immich(): ImmichConfig | null {
    // Each person's own library: their Immich, their key.
    const stored = this.ownStored();
    const url = stored.get('immich.url');
    const apiKey = stored.get('immich.apiKey');
    return typeof url === 'string' && url && typeof apiKey === 'string' && apiKey ? { url, apiKey } : null;
  }

  /** Strava's application, or null while none is set. */
  stravaApp(): StravaApp | null {
    const stored = this.stored();
    const clientId = stored.get('strava.clientId');
    const clientSecret = stored.get('strava.clientSecret');
    return typeof clientId === 'string' && clientId && typeof clientSecret === 'string' && clientSecret ? { clientId, clientSecret } : null;
  }

  /** Strava's application, whole; null forgets it (and with it every person's link, which goes through it). */
  updateStravaApp(app: StravaApp | null): void {
    transaction(this.db, () => {
      for (const name of ['clientId', 'clientSecret'] as const) {
        const value = app?.[name];
        if (value) this.put.run(`strava.${name}`, value);
        else this.remove.run(`strava.${name}`);
      }
    });
  }

  private ownJson(key: string): Record<string, unknown> | null {
    const value = this.ownStored().get(key);
    if (typeof value !== 'string') return null;
    try {
      const parsed = JSON.parse(value) as unknown;
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  private ownTime(key: string): number | null {
    const value = this.ownStored().get(key);
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
  }

  /** The person's Strava account, while it is linked through the application set now. */
  stravaLink(): StravaLink | null {
    const raw = this.ownJson(STRAVA_LINK);
    const app = this.stravaApp();
    if (!raw || !app || raw.clientId !== app.clientId) return null;
    const text = (name: string): string => (typeof raw[name] === 'string' ? (raw[name] as string) : '');
    const number = (name: string): number => (typeof raw[name] === 'number' ? (raw[name] as number) : 0);
    if (!text('accessToken') || !text('refreshToken') || !text('athleteId')) return null;
    return { clientId: app.clientId, athleteId: text('athleteId'), athlete: text('athlete'), accessToken: text('accessToken'), refreshToken: text('refreshToken'), expiresAt: number('expiresAt'), connectedAt: number('connectedAt') };
  }

  /** Keeps the person's link (new tokens included); null forgets it, with what its import remembered. */
  setStravaLink(link: StravaLink | null): void {
    transaction(this.ownDb, () => {
      if (link) {
        this.ownPut.run(STRAVA_LINK, JSON.stringify(link));
        return;
      }
      for (const key of [STRAVA_LINK, STRAVA_IMPORTED, STRAVA_REFUSED, STRAVA_AFTER, STRAVA_PENDING]) this.ownRemove.run(key);
    });
  }

  /** The link asked for and not yet answered, if any. */
  stravaPending(): StravaPending | null {
    const raw = this.ownJson(STRAVA_PENDING);
    if (!raw || typeof raw.state !== 'string' || typeof raw.redirect !== 'string' || typeof raw.back !== 'string' || typeof raw.at !== 'number') return null;
    return { state: raw.state, redirect: raw.redirect, back: raw.back, at: raw.at };
  }

  setStravaPending(pending: StravaPending | null): void {
    if (pending) this.ownPut.run(STRAVA_PENDING, JSON.stringify(pending));
    else this.ownRemove.run(STRAVA_PENDING);
  }

  /** Where the next reading of activities starts (s since 1970); null: from the start. */
  stravaAfter(): number | null {
    return this.ownTime(STRAVA_AFTER);
  }

  /** What a reading of activities leaves: where the next one starts, when it ran; when Strava refused the link (null: it works again). */
  markStrava(changes: { readonly after?: number; readonly importedAt?: number; readonly refusedAt?: number | null }): void {
    transaction(this.ownDb, () => {
      if (changes.after !== undefined) this.ownPut.run(STRAVA_AFTER, changes.after);
      if (changes.importedAt !== undefined) this.ownPut.run(STRAVA_IMPORTED, changes.importedAt);
      if (changes.refusedAt === null) this.ownRemove.run(STRAVA_REFUSED);
      else if (changes.refusedAt !== undefined) this.ownPut.run(STRAVA_REFUSED, changes.refusedAt);
    });
  }

  /** Strava as the person sees it: the application's Client ID and secret's hint, their own link. */
  strava(): StravaSettings {
    const app = this.stravaApp();
    if (!app) return NO_STRAVA;
    const link = this.stravaLink();
    return {
      clientId: app.clientId,
      secretHint: hintOf(app.clientSecret),
      athlete: link ? link.athlete : null,
      connectedAt: link ? link.connectedAt || null : null,
      importedAt: link ? this.ownTime(STRAVA_IMPORTED) : null,
      refusedAt: link ? this.ownTime(STRAVA_REFUSED) : null,
    };
  }

  /**
   * What a member's apps see: what is set up and what is theirs (their calendar's settings, their
   * Immich), never where the server's backups and files go nor any hint of its keys.
   */
  memberView(): ServerSettings {
    const view = this.view();
    return {
      ...view,
      analysis: { ...view.analysis, keySource: null, keyHint: null },
      backup: { ...view.backup, endpoint: '', region: '', bucket: '', prefix: '', accessKeyId: '', secretHint: null },
      drive: { ...view.drive, url: '', folder: DRIVE_FOLDER_DEFAULT, library: null, tokenHint: null },
      seerr: { url: view.seerr.url, keyHint: view.seerr.keyHint ? '…' : null },
      meta: { ...view.meta, tokenHint: view.meta.tokenHint ? '…' : null },
      strava: { ...view.strava, secretHint: view.strava.secretHint ? '…' : null },
    };
  }

  /** What the apps see: never a key, a secret or a token, only their last four characters. */
  view(): ServerSettings {
    const { apiKey, keySource, model, budgetUsd } = this.effective();
    const stored = this.stored();
    const text = (key: string): string => {
      const value = stored.get(key);
      return typeof value === 'string' ? value : '';
    };
    const backup = this.backup();
    const drive = this.drive();
    const seerr = this.seerr();
    const immich = this.immich();
    const meta = this.meta();
    const recurrence = text('backup.recurrence');
    const keep = stored.get('backup.keep');
    return {
      apps: { enabled: this.enabledApps() },
      setup: { done: this.setupDone() },
      analysis: { enabled: apiKey !== null, keySource, keyHint: apiKey ? hintOf(apiKey) : null, model, budgetUsd },
      pages: this.pages(),
      calendar: this.calendar(),
      backup: {
        configured: backup !== null,
        endpoint: text('backup.endpoint'),
        region: text('backup.region'),
        bucket: text('backup.bucket'),
        prefix: text('backup.prefix'),
        accessKeyId: text('backup.accessKeyId'),
        secretHint: text('backup.secretAccessKey') ? hintOf(text('backup.secretAccessKey')) : null,
        recurrence: isBackupRecurrence(recurrence) ? recurrence : 'off',
        keep: typeof keep === 'number' && Number.isInteger(keep) && keep >= 1 ? keep : BACKUP_KEEP_DEFAULT,
        storageClass: storageClassOf(stored.get('backup.storageClass')),
      },
      drive: {
        provider: drive ? drive.provider : null,
        url: drive?.url ?? '',
        folder: drive?.folder ?? DRIVE_FOLDER_DEFAULT,
        library: drive?.library || null,
        tokenHint: drive ? hintOf(drive.token) : null,
        leaving: drive?.leaving ?? false,
      },
      seerr: { url: seerr?.url ?? '', keyHint: seerr?.apiKey ? hintOf(seerr.apiKey) : null },
      immich: { url: immich?.url ?? '', keyHint: immich ? hintOf(immich.apiKey) : null },
      meta: meta ? { tokenHint: hintOf(meta.token), instagram: meta.igUsername, expiresAt: meta.expiresAt, refusedAt: meta.refusedAt } : NO_META,
      strava: this.strava(),
    };
  }

  update(changes: SettingsChanges): void {
    transaction(this.db, () => {
      if (changes.apiKey === null) this.remove.run(KEY);
      else if (changes.apiKey !== undefined) this.put.run(KEY, changes.apiKey);
      if (changes.model !== undefined) this.put.run(MODEL, changes.model);
      if (changes.budgetUsd !== undefined) this.put.run(BUDGET, changes.budgetUsd);
    });
  }

  /** Merges `changes` onto the S3 settings; null forgets them. Moving to another place forgets which files are already there. */
  updateBackup(changes: Partial<BackupConfig> | null): void {
    transaction(this.db, () => {
      if (changes === null) {
        for (const name of BACKUP_KEYS) this.remove.run(`backup.${name}`);
        this.db.exec('DELETE FROM backup_files');
        return;
      }
      const before = this.backup();
      for (const name of BACKUP_KEYS) {
        const value = changes[name];
        if (value !== undefined) this.put.run(`backup.${name}`, value);
      }
      const after = this.backup();
      if (before && (!after || before.endpoint !== after.endpoint || before.bucket !== after.bucket || before.prefix !== after.prefix)) this.db.exec('DELETE FROM backup_files');
    });
  }

  /** Merges `changes` onto Seerr's settings; null unlinks it. */
  updateSeerr(changes: Partial<SeerrConfig> | null): void {
    transaction(this.db, () => {
      for (const name of SEERR_KEYS) {
        const value = changes === null ? '' : changes[name];
        if (value === undefined) continue;
        if (value) this.put.run(`seerr.${name}`, value);
        else this.remove.run(`seerr.${name}`);
      }
    });
  }

  /** Immich's settings, whole; null unlinks it. */
  updateImmich(config: ImmichConfig | null): void {
    transaction(this.ownDb, () => {
      for (const name of IMMICH_KEYS) {
        const value = config?.[name];
        if (value) this.ownPut.run(`immich.${name}`, value);
        else this.ownRemove.run(`immich.${name}`);
      }
    });
  }

  /** Merges `changes` onto the drive's settings; null forgets them (once its files are back). */
  updateDrive(changes: Partial<DriveConfig> | null): void {
    transaction(this.db, () => {
      if (changes === null) {
        for (const name of DRIVE_KEYS) this.remove.run(`drive.${name}`);
        return;
      }
      for (const name of DRIVE_KEYS) {
        const value = changes[name];
        if (value === undefined) continue;
        this.put.run(`drive.${name}`, typeof value === 'boolean' ? (value ? 1 : 0) : value);
      }
    });
  }
}
