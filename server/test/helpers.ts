import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BetaMessage, MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import sharp from 'sharp';
import { formatHlc } from '@unlease/core/sync/hlc';
import type { Fields, SyncRecord } from '@unlease/core/sync/record';
import { type RecordType } from '@unlease/notes/sync/types';
import { type PagesRecordType } from '@unlease/pages/sync/types';
import { type ContactsRecordType } from '@unlease/contacts/sync/types';
import { type CalendarRecordType } from '@unlease/calendar/sync/types';
import { type ClockRecordType } from '@unlease/clock/sync/types';
import { LinkAnalyzer } from '../src/apps/notes/analysis/analyzer';
import type { Fetcher, FetchOptions, FetchResult } from '../src/reading/fetcher';
import type { SocialSource } from '../src/reading/social';
import type { MessagesApi } from '../src/claude/client';
import { pendingIn } from '../src/apps/notes/analysis/pending';
import { LinkModelProvider } from '../src/apps/notes/analysis/provider';
import { ClaudeProvider } from '../src/claude/provider';
import { AnalysisQueue } from '../src/apps/notes/analysis/queue';
import type { NotesApp } from '../src/apps/notes';
import { checkSeerrServer } from '../src/apps/notes/seerr';
import type { PagesApp } from '../src/apps/pages';
import type { ContactsApp } from '../src/apps/contacts';
import type { CalendarApp } from '../src/apps/calendar';
import type { ClockApp } from '../src/apps/clock';
import type { RadarApp } from '../src/apps/radar';
import type { TasksApp } from '../src/apps/tasks';
import type { SportApp } from '../src/apps/sport';
import { AppRunner } from '../src/apps/runner';
import type { ServerApp } from '../src/apps/types';
import { Administration } from '../src/admin';
import { createApp } from '../src/app';
import type { ProxyHeader } from '../src/config';
import { RestoreService } from '../src/backup/restore';
import { BackupService } from '../src/backup/service';
import { BlobStore } from '../src/blobs/store';
import { openDatabase, type Database } from '../src/db/database';
import { DriveSync } from '../src/drive/sync';
import { SettingsStore } from '../src/settings/store';
import { checkS3Bucket, checkSeafile, type ListModels } from '../src/settings/update';
import { serverNodeId } from '../src/sync/clock';
import type { ChangeNotifier } from '../src/sync/notifier';
import type { RecordStore } from '../src/sync/records';
import type { SyncService } from '../src/sync/service';
import { AccountStore } from '../src/accounts/store';
import { READ_TASK } from '../src/apps/notes/analysis/usage';
import { UsageStore } from '../src/claude/usage';
import { Worlds } from '../src/worlds/worlds';
import { CalendarSharing } from '../src/sharing/calendars';
import { Sharing } from '../src/sharing/service';
import { ShareStore } from '../src/sharing/store';
import { FakeS3, FakeSeafile } from './fakes';

export const TOKEN = 'test-token-4f1c2a9b7e';
/** The ANTHROPIC_API_KEY fallback test servers start with, unless told otherwise. */
export const ENV_KEY = 'sk-ant-env-key-0001';
export const AUTH = { Authorization: `Bearer ${TOKEN}` };
/** 18 October 2026, noon UTC. */
export const T0 = Date.UTC(2026, 9, 18, 12);

export function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
}

export interface TestServer {
  readonly dir: string;
  readonly db: Database;
  readonly records: RecordStore;
  readonly notifier: ChangeNotifier;
  readonly sync: SyncService;
  readonly blobs: BlobStore;
  readonly usage: UsageStore;
  readonly settings: SettingsStore;
  /** Carnet's, Pages' and Contacts' parts of the server, and every app (the registry's, as main.ts makes them). */
  readonly notes: NotesApp;
  readonly pages: PagesApp;
  readonly contacts: ContactsApp;
  readonly calendar: CalendarApp;
  readonly clock: ClockApp;
  readonly radar: RadarApp;
  readonly tasks: TasksApp;
  readonly sport: SportApp;
  readonly apps: readonly ServerApp[];
  /** Which apps run: not started (tests drive the link reading through `analysisOf`) unless a test starts it. */
  readonly runner: AppRunner;
  /** What `POST /api/sort` and the link modules ask. */
  readonly claude: FakeClaude;
  /** The pages the recipe and copy modules read. */
  readonly fetcher: Fetcher;
  /** The bucket backups go to, and the Seafile library files go to. */
  readonly s3: FakeS3;
  readonly seafile: FakeSeafile;
  readonly drive: DriveSync;
  readonly backups: BackupService;
  readonly restore: RestoreService;
  readonly admin: Administration;
  readonly app: ReturnType<typeof createApp>;
  /** The people, and each one's world (the founding account's is this server's `db`). */
  readonly accounts: AccountStore;
  readonly worlds: Worlds;
  readonly sharing: Sharing;
  readonly calendars: CalendarSharing;
  readonly time: { value: number };
  readonly now: () => number;
  close(): void;
}

export interface TestServerOptions {
  readonly corsOrigins?: string[];
  /** ANTHROPIC_API_KEY; null for a server started without one. */
  readonly envApiKey?: string | null;
  readonly listModels?: ListModels;
  /** A web app build to serve beside the API. */
  readonly webDir?: string;
  /** The pages the recipe and copy modules read (none by default). */
  readonly fetcher?: Fetcher;
  /** Seerr as the server reaches it (unreachable by default). */
  readonly seerrFetch?: typeof fetch;
  /** Push services as the server reaches them, for the web's reminders. */
  readonly pushFetch?: typeof fetch;
  /** The places' geocoder (Photon) stood in for; without it the search is off. */
  readonly placesFetch?: typeof fetch;
  /** Immich as the server reaches it (unreachable by default). */
  readonly immichFetch?: typeof fetch;
  /** Meta's Graph API as the server reaches it (unreachable by default). */
  readonly metaFetch?: typeof fetch;
  /** How Strava is reached; by default it cannot be. */
  readonly stravaFetch?: typeof fetch;
  /** `UNLEASE_TRUSTED_PROXY_HEADER`: none by default, the connection's address. */
  readonly trustedProxyHeader?: ProxyHeader;
}

export function createTestServer(options: TestServerOptions = {}): TestServer {
  const dir = mkdtempSync(join(tmpdir(), 'unlease-test-'));
  const time = { value: T0 };
  const now = () => time.value;
  const db = openDatabase(join(dir, 'carnet.sqlite'));
  const blobs = new BlobStore(db, join(dir, 'blobs'), now);
  const settings = new SettingsStore(db, {
    apiKey: options.envApiKey === undefined ? ENV_KEY : options.envApiKey,
    model: 'claude-opus-5-5',
    budgetUsd: 15,
  });
  const claude = new FakeClaude();
  const fetcher = options.fetcher ?? new FakeFetcher({});
  const seerrFetch: typeof fetch = options.seerrFetch ?? (() => Promise.reject(new TypeError('fetch failed')));
  const immichFetch: typeof fetch = options.immichFetch ?? (() => Promise.reject(new TypeError('fetch failed')));
  const metaFetch: typeof fetch = options.metaFetch ?? (() => Promise.reject(new TypeError('fetch failed')));
  const stravaFetch: typeof fetch = options.stravaFetch ?? (() => Promise.reject(new TypeError('fetch failed')));
  const provider = new ClaudeProvider(settings, { effort: 'low', createApi: () => claude, sleep: async () => {} });
  const s3 = new FakeS3('carnet-test', now);
  const seafile = new FakeSeafile();
  const tmpDir = join(dir, 'tmp');
  mkdirSync(tmpDir, { recursive: true });
  const usage = new UsageStore(db, now, { counted: [READ_TASK] });
  // The people: the founding account's world is this file, as main.ts makes it; the others' are made as they come.
  const accounts = new AccountStore(db, now);
  accounts.ensureFounding();
  // The apps, as main.ts makes them, with Claude, the pages they read and Seerr stood in for; Carnet's link reading is `analysisOf`'s.
  const worlds = new Worlds(accounts, {
    dataDir: dir,
    db,
    settings,
    blobs,
    usage,
    apps: { claudeEffort: 'low', analysisConcurrency: 2, claude: provider, fetcher, seerrFetch, immichFetch, metaFetch, stravaFetch, now, ...(options.pushFetch ? { pushFetch: options.pushFetch } : {}), ...(options.placesFetch ? { placesFetch: options.placesFetch, placesUrl: 'https://photon.example.org' } : {}) },
    nodeId: world => (world === db ? 'srvtest01' : serverNodeId(world)),
    now,
    chores: false,
  });
  const founding = worlds.founding();
  const { records, notifier, sync, suite, runner } = founding;
  settings.settleSetup(!records.holdsNothing());
  const { apps, notes, pages, contacts, calendar, clock, radar, tasks, sport } = suite;
  const shareStore = new ShareStore(db, now);
  const drive = new DriveSync({ db, records, blobs, settings, apps, holdings: () => worlds.holdings(), fetcher: seafile.fetch, now });
  blobs.useRemote(drive);
  const backups = new BackupService({ db, records, blobs, settings, sync, tmpDir, version: 'test', fetcher: s3.fetch, s3RetryDelaysMs: [], drive, apps, holdings: () => worlds.holdings(), shares: () => shareStore.exportAll(), now });
  const restore = new RestoreService({ sync, records, blobs, settings, tmpDir, fetcher: s3.fetch, s3RetryDelaysMs: [], drive, now, onFiles: () => drive.kick(), exclusive: work => backups.exclusive(work), accounts, worlds, shares: shareStore });
  const admin = new Administration({ db, apps, blobs, backups, drive, restore, tmpDir, version: 'test', holdings: () => worlds.holdings(), now });
  const sharing = new Sharing({ accounts, worlds, store: shareStore, now });
  const calendars = new CalendarSharing({ accounts, worlds, shares: shareStore, now, copyDelayMs: 0 });
  calendars.start();
  const app = createApp({
    config: { token: TOKEN, corsOrigins: options.corsOrigins ?? ['https://carnet.example.fr'], webDir: options.webDir ?? null, trustedProxyHeader: options.trustedProxyHeader ?? null },
    accounts,
    worlds,
    sharing,
    blobs,
    settings,
    listModels: options.listModels ?? (async () => ({ data: [] })),
    checks: { checkS3: config => checkS3Bucket(config, s3.fetch), checkDrive: target => checkSeafile(target, seafile.fetch), checkSeerr: config => checkSeerrServer(config, seerrFetch), checkHolidays: suite.checks.checkHolidays!, checkImmich: suite.checks.checkImmich!, checkMeta: suite.checks.checkMeta!, checkStrava: suite.checks.checkStrava! },
    admin,
    now,
  });
  return {
    dir,
    db,
    records,
    notifier,
    sync,
    blobs,
    usage,
    settings,
    notes,
    pages,
    contacts,
    calendar,
    clock,
    radar,
    tasks,
    sport,
    apps,
    runner,
    claude,
    fetcher,
    s3,
    seafile,
    drive,
    backups,
    restore,
    admin,
    app,
    accounts,
    worlds,
    sharing,
    calendars,
    time,
    now,
    close() {
      void worlds.stop();
      void runner.stop();
      drive.stop();
      backups.stop();
      notifier.close();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** A record as a device would push it: every field written at one clock. */
export function rec(type: RecordType | PagesRecordType | ContactsRecordType | CalendarRecordType | ClockRecordType | 'taskList' | 'task' | 'calendarShare', id: string, fields: Fields, wall: number, node = 'phone1', counter = 0): SyncRecord {
  const clock = formatHlc(wall, counter, node);
  return { type, id, fields, clocks: Object.fromEntries(Object.keys(fields).map(field => [field, clock])) };
}

export async function postSync(server: TestServer, body: unknown, headers: Record<string, string> = {}) {
  const response = await server.app.request('/api/sync', {
    method: 'POST',
    headers: { ...AUTH, 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, any> };
}

export function listNote(id: string, title: string, wall: number, extra: Fields = {}): SyncRecord {
  return rec('note', id, { kind: 'links', title, hint: '', position: 'a0', trashedAt: null, deletedAt: null, createdAt: wall, ...extra }, wall);
}

export function pendingLink(id: string, url: string, wall: number, extra: Fields = {}): SyncRecord {
  return rec(
    'link',
    id,
    { noteId: 'inbox', url, status: 'pending', autoFile: false, title: '', kind: 'other', analyzedAt: null, createdAt: wall, deletedAt: null, ...extra },
    wall,
  );
}

export async function jpeg(width: number, height: number, color = { r: 180, g: 60, b: 40 }): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: color } }).jpeg().toBuffer();
}

export interface FakeRoute {
  readonly status?: number;
  readonly headers?: Record<string, string>;
  readonly body?: string | Buffer;
  /** Where redirects ended. */
  readonly url?: string;
  readonly error?: Error;
}

/** Answers from a table of URLs, recording who asked with which user agent. */
export class FakeFetcher implements Fetcher {
  readonly calls: { url: string; userAgent: string | undefined; referer: string | undefined }[] = [];

  constructor(private readonly routes: Record<string, FakeRoute | ((userAgent: string | undefined) => FakeRoute)>) {}

  async fetch(url: string, options: FetchOptions): Promise<FetchResult> {
    const userAgent = options.headers?.['user-agent'];
    this.calls.push({ url, userAgent, referer: options.headers?.referer });
    const entry = this.routes[url];
    const route = typeof entry === 'function' ? entry(userAgent) : (entry ?? { status: 404, headers: { 'content-type': 'text/html' }, body: '<title>Not found</title>' });
    if (route.error) throw route.error;
    const body = typeof route.body === 'string' ? Buffer.from(route.body) : (route.body ?? Buffer.alloc(0));
    const type = route.headers?.['content-type'] ?? '';
    const limit = typeof options.maxBytes === 'function' ? options.maxBytes(type) : options.maxBytes;
    return { url: route.url ?? url, status: route.status ?? 200, headers: route.headers ?? {}, body: body.subarray(0, limit), truncated: body.length > limit };
  }

  urls(): string[] {
    return this.calls.map(call => call.url);
  }
}

type Reply = BetaMessage | Error | ((params: MessageCreateParamsNonStreaming) => BetaMessage);

/** Stands in for `client.beta.messages`: replies in order, keeps every request. */
export class FakeClaude implements MessagesApi {
  readonly requests: MessageCreateParamsNonStreaming[] = [];
  private readonly replies: Reply[] = [];

  reply(...replies: Reply[]): this {
    this.replies.push(...replies);
    return this;
  }

  async create(params: MessageCreateParamsNonStreaming): Promise<BetaMessage> {
    this.requests.push(params);
    const next = this.replies.shift();
    if (!next) throw new Error('FakeClaude: no reply queued');
    if (next instanceof Error) throw next;
    return typeof next === 'function' ? next(params) : next;
  }

  /** The user message text of request `index`. */
  userText(index = 0): string {
    const content = this.requests[index]!.messages[0]!.content;
    if (typeof content === 'string') return content;
    return content.map(block => (block.type === 'text' ? block.text : '')).join('');
  }
}

export function claudeMessage(output: unknown, overrides: Record<string, unknown> = {}): BetaMessage {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [
      { type: 'thinking', thinking: '', signature: 'sig' },
      { type: 'text', text: typeof output === 'string' ? output : JSON.stringify(output), citations: null },
    ],
    stop_reason: 'end_turn',
    stop_sequence: null,
    stop_details: null,
    container: null,
    context_management: null,
    diagnostics: null,
    usage: {
      input_tokens: 3000,
      output_tokens: 500,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 1500,
      cache_creation: null,
      fallback_credit: null,
      inference_geo: null,
      iterations: null,
      output_tokens_details: null,
      server_tool_use: null,
      service_tier: 'standard',
      speed: null,
    },
    ...overrides,
  } as unknown as BetaMessage;
}

const wired = new WeakMap<TestServer, () => void>();

/** The analysis queue wired as in main.ts, with Claude replaced by `claude`; the budget is set as the apps would. */
export function analysisOf(server: TestServer, options: { fetcher: Fetcher; claude?: FakeClaude; budget?: number; social?: SocialSource }) {
  if (options.budget !== undefined) server.settings.update({ budgetUsd: options.budget });
  const claude = options.claude ?? new FakeClaude();
  const provider = new LinkModelProvider(new ClaudeProvider(server.settings, { effort: 'low', createApi: () => claude, sleep: async () => {} }));
  let queue: AnalysisQueue | null = null;
  const analyzer = new LinkAnalyzer({
    sync: server.sync,
    records: server.records,
    blobs: server.blobs,
    usage: server.usage,
    fetcher: options.fetcher,
    ...(options.social ? { social: options.social } : {}),
    analysis: () => provider.current(),
    now: server.now,
    requeue: id => queue?.enqueue([id]),
  });
  queue = new AnalysisQueue((id, signal) => analyzer.analyze(id, signal), 2);
  // The latest wiring replaces the one before, as main.ts makes only one.
  wired.get(server)?.();
  wired.set(
    server,
    server.sync.onStored(stored => {
      const ids = pendingIn(stored);
      if (ids.length > 0) queue?.enqueue(ids);
    }),
  );
  return { analyzer, queue };
}

export function linkFields(server: TestServer, id: string): Fields {
  return server.records.get('link', id)!.fields;
}
