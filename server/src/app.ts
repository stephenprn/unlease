/**
 * The HTTP API, in two layers. The platform's: the health check, signing in and the people
 * (`accounts/`), the settings and the Administration (admins only), downloads by ticket, and the web
 * apps. Then a person's own (`worldRoutes`): the sync, files, and each app's routes (`apps/`),
 * answered only while that app is on (`ServerSettings.apps`: 404 otherwise), all of it working on
 * the world of whoever the bearer token names (a session's person, or the founding account for the
 * server key a device from before accounts holds). Everything is JSON except blob bytes, archives
 * and calendars; everything needs the token except the health check, the sign-in routes, a download
 * by ticket (the ticket is the key), an app's public routes (Agenda's published calendar, its secret
 * in its address) and CORS preflights, which browsers send without it. With a web app's build at hand
 * (`UNLEASE_WEB_DIR`), it also serves the apps outside `/api` (`http/web.ts`).
 */
import { randomBytes } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { PassThrough, Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { getConnInfo } from '@hono/node-server/conninfo';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { APPS } from '@unlease/core/apps';
import type { Holdings } from '@unlease/core/sync/accounts';
import { isRestoreMode } from '@unlease/core/sync/admin';
import { API_VERSION, parseSyncRequest } from '@unlease/core/sync/protocol';
import { isValidId } from '@unlease/core/sync/schema';
import pkg from '../package.json' with { type: 'json' };
import { accountRoutes, LoginBrake, publicAccountRoutes, type Who } from './accounts/routes';
import type { AccountStore } from './accounts/store';
import type { Administration } from './admin';
import { countsOf } from './apps/hooks';
import type { Env } from './apps/types';
import { archiveName, SNAPSHOT_NAME } from './backup/archive';
import { GLACIER_WAIT, isFrozen, s3Problem } from './backup/s3';
import { processUpload, UnsupportedImageError } from './blobs/images';
import type { BlobInfo, BlobStore } from './blobs/store';
import type { Config, ProxyHeader } from './config';
import { AuthGuard } from './http/auth';
import { webApp } from './http/web';
import { log } from './log';
import type { SettingsStore } from './settings/store';
import { applySettingsPatch, defaultChecks, type ListModels, type SettingsChecks } from './settings/update';
import type { Sharing } from './sharing/service';
import { sharingRoutes } from './sharing/routes';
import type { World } from './worlds/world';
import type { Worlds } from './worlds/worlds';

const MB = 1024 * 1024;
const JSON_LIMIT = 1 * MB;
/** Room for any one valid record with the bases of its typed text, however escaped: a device sends at least one per push. */
const SYNC_LIMIT = 4 * MB;
const UPLOAD_LIMIT = 25 * MB;
/** A page's video, PDF or file: Cloudflare refuses a larger request anyway (`MAX_FILE_BYTES` in core). */
const FILE_LIMIT = 100 * MB;
/** Types served as they were sent; anything else (HTML, SVG, scripts) goes out as bytes to save, never to render on the API's origin. */
const SERVED_AS_IS = /^(?:image\/(?:jpeg|png|webp|gif|avif|heic)|video\/[a-z0-9.+-]+|audio\/[a-z0-9.+-]+|application\/pdf|text\/plain)$/;
/** An archive to restore. Cloudflare's tunnel refuses a request over 100 MB anyway: a big one goes through the LAN or S3. */
const RESTORE_LIMIT = 2048 * MB;
/** A multipart archive (the phone's) is parsed in memory. */
const MULTIPART_RESTORE_LIMIT = 200 * MB;

export const VERSION: string = pkg.version;

export interface AppOptions {
  readonly config: Pick<Config, 'token' | 'corsOrigins'> & Partial<Pick<Config, 'webDir' | 'trustedProxyHeader'>>;
  /** The people, and the devices they signed in on. */
  readonly accounts: AccountStore;
  /** Each person's world: their records, and the apps working on them. */
  readonly worlds: Worlds;
  readonly blobs: BlobStore;
  readonly settings: SettingsStore;
  /** Sharing between people (`sharing/`): every sync goes through it; without it, each person's world alone. */
  readonly sharing?: Sharing;
  /** Told when a person's account is deleted (calendars shared with them end). */
  readonly onPersonRemoved?: (userId: string) => void;
  /** How a new Claude key is checked before it is stored. */
  readonly listModels?: ListModels;
  /** How new keys, buckets and drives are tried before they are stored. */
  readonly checks?: Partial<SettingsChecks>;
  /** Backups, the drive, restores; without it the admin routes answer 501. */
  readonly admin?: Administration;
  readonly now?: () => number;
  /** True once the server is shutting down: requests are refused, and their connections closed. */
  readonly stopping?: () => boolean;
}

/** Longer than any address: a header's value is cut to this before it keys the brake. */
const MAX_ADDRESS = 64;

/**
 * The client's address, for the brake on wrong tokens: the connection's own, which nobody can forge,
 * unless `UNLEASE_TRUSTED_PROXY_HEADER` names the header the proxy in front sets to it (behind a
 * proxy the connection is the proxy's). Of `X-Forwarded-For`, the last entry: the one the nearest
 * proxy, the trusted one, appended; what comes before it is the client's to write.
 */
export function clientAddress(c: Context<Env>, trusted: ProxyHeader | null): string {
  if (trusted) {
    const raw = c.req.header(trusted);
    const value = (trusted === 'x-forwarded-for' ? raw?.split(',').at(-1) : raw)?.trim();
    if (value) return value.slice(0, MAX_ADDRESS);
  }
  try {
    return getConnInfo(c).remote.address ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

const blobJson = (info: BlobInfo) => ({ id: info.id, mime: info.mime, width: info.width, height: info.height, bytes: info.bytes });

const tooLarge = (c: Context) => c.json({ error: 'body too large' }, 413);

export function createApp(options: AppOptions): Hono<Env> {
  const { config, accounts, worlds, settings } = options;
  const checks: SettingsChecks = { ...defaultChecks, ...(options.listModels ? { listModels: options.listModels } : {}), ...options.checks };
  const admin = options.admin;
  const now = options.now ?? Date.now;
  const guard = new AuthGuard(config.token, { now, warn: log.warn });
  const clientIp = (c: Context<Env>) => clientAddress(c, config.trustedProxyHeader ?? null);
  const braked = (c: Context<Env>, ip: string) => {
    guard.recordLimited();
    return c.json({ error: 'too many failed attempts, try again later' }, 429, { 'Retry-After': String(guard.retryAfter(ip)) });
  };
  const app = new Hono<Env>();

  app.onError((error, c) => {
    log.error('request failed', { method: c.req.method, path: c.req.path, error });
    return c.json({ error: 'internal error' }, 500);
  });
  app.notFound(c => c.json({ error: 'not found' }, 404));

  app.use(
    '*',
    cors({
      origin: origin => (config.corsOrigins.includes(origin) ? origin : null),
      allowHeaders: ['Authorization', 'Content-Type'],
      allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      maxAge: 86_400,
    }),
  );

  // Shutting down: a quick refusal that closes the connection, so devices back off instead of asking again at once.
  app.use('*', async (c, next) => {
    if (options.stopping?.()) return c.json({ error: 'server stopping' }, 503, { Connection: 'close', 'Retry-After': '5' });
    return next();
  });

  // What a device learns before it has the token, and needs then: the protocol (a web app finds the
  // server serving it by it), the apps that are on, whether the server's first run is over (the
  // setup's steps) and whether Claude reads links. Not the release: the Administration says it.
  const founding = () => worlds.founding();
  const enabledApps = () => {
    const enabled = settings.enabledApps();
    return founding().suite.apps.map(one => one.id).filter(id => enabled.includes(id));
  };
  // `accounts`: a server that speaks of people; `claim` while its first account waits for the server key.
  app.get('/api/health', c =>
    c.json({ ok: true, apiVersion: API_VERSION, apps: enabledApps(), setup: settings.setupDone(), analysis: settings.effective().apiKey !== null, accounts: { claim: accounts.claimable() } }),
  );

  // An archive by ticket: a plain link the browser downloads, so no bearer token. A live ticket always
  // opens; an unknown one counts as a wrong guess, and a braked address's guesses are answered 429.
  app.get('/api/downloads/:ticket', async c => {
    const target = admin?.ticket(c.req.param('ticket')) ?? null;
    if (!admin || !target) {
      const ip = clientIp(c);
      if (guard.isLimited(ip)) return braked(c, ip);
      guard.recordFailure({ ip, path: c.req.path.replace(/[^/]+$/, ':ticket') });
      return c.json({ error: 'Download link expired' }, 404);
    }
    const headers = {
      'Content-Type': 'application/gzip',
      'Content-Disposition': `attachment; filename="${target.name}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    if (target.kind === 'snapshot') {
      try {
        const { body, size } = await admin.backups.download(target.name, c.req.raw.signal);
        return c.body(body, 200, { ...headers, ...(size > 0 ? { 'Content-Length': String(size) } : {}) });
      } catch (error) {
        if (isFrozen(error)) return c.json({ error: GLACIER_WAIT }, 409);
        return c.json({ error: s3Problem(error) }, 502);
      }
    }
    const stream = new PassThrough();
    admin.backups.full(stream).catch(error => {
      log.error('full archive failed', { error });
      stream.destroy(error instanceof Error ? error : new Error(String(error)));
    });
    return c.body(Readable.toWeb(stream) as ReadableStream<Uint8Array>, 200, headers);
  });

  // What an app serves without the token, its own secret in the address (Agenda's published calendar), while
  // it is on: each person's world is asked in turn, and the first that knows the secret answers.
  const publicApps = new WeakMap<World, Hono<Env>>();
  const publicOf = (world: World): Hono<Env> => {
    let own = publicApps.get(world);
    if (!own) {
      own = new Hono<Env>();
      for (const one of world.suite.apps) one.publicRoutes?.(own);
      publicApps.set(world, own);
    }
    return own;
  };
  {
    const paths = new Set<string>();
    for (const one of founding().suite.apps) {
      if (!one.publicRoutes) continue;
      const probe = new Hono<Env>();
      one.publicRoutes(probe);
      for (const { method, path } of probe.routes) {
        if (paths.has(`${method} ${path}`)) continue;
        paths.add(`${method} ${path}`);
        app.on(method, path, async c => {
          if (!settings.enabledApps().includes(one.id)) return c.json({ error: 'not found' }, 404);
          for (const world of worlds.all()) {
            // A disabled account publishes nothing.
            if (accounts.get(world.userId)?.disabled) continue;
            const answer = await publicOf(world).fetch(c.req.raw.clone(), c.env);
            if (answer.status !== 404) return answer;
          }
          return c.json({ error: 'not found' }, 404);
        });
      }
    }
  }

  // The web apps, before the token is asked for: their pages and files are public, their data is not.
  const web = webApp(config.webDir ?? null, () => settings.enabledApps());
  if (web) app.use('*', web);

  const accountOptions = { accounts, worlds, serverKey: config.token, guard, brake: new LoginBrake(now), clientIp, now, sharing: { removePerson: (id: string) => (options.sharing?.removePerson(id), options.onPersonRemoved?.(id)) } };
  publicAccountRoutes(app, accountOptions);

  // A session's token names its person; the server key, the founding account (a device from before
  // accounts). Wrong ones are counted per client address, and a braked address's are answered 429.
  app.use('*', async (c, next) => {
    if (c.req.method === 'OPTIONS') return next();
    const header = c.req.header('authorization') ?? '';
    const bearer = /^Bearer\s+(.+?)\s*$/i.exec(header)?.[1] ?? '';
    let who: Who | null = null;
    if (bearer && guard.verify(header)) {
      const user = accounts.founding() ?? accounts.ensureFounding();
      if (!user.disabled) who = { user, sessionId: null, temporary: false };
    } else if (bearer) {
      const found = accounts.sessionOf(bearer);
      if (found) who = { user: found.user, sessionId: found.session.id, temporary: found.session.temporary };
    }
    if (!who) {
      const ip = clientIp(c);
      if (guard.isLimited(ip)) return braked(c, ip);
      guard.recordFailure({ ip, path: c.req.path });
      return c.json({ error: 'unauthorized' }, 401, { 'WWW-Authenticate': 'Bearer' });
    }
    // A password someone else chose is changed before anything else.
    if (who.user.mustChange && who.sessionId !== null && !c.req.path.startsWith('/api/auth/')) {
      return c.json({ error: 'Choose your own password first', mustChangePassword: true }, 403);
    }
    c.set('who', who);
    c.header('X-Content-Type-Options', 'nosniff');
    return next();
  });

  accountRoutes(app, accountOptions);
  if (options.sharing) sharingRoutes(app, options.sharing);

  // The server's settings and the Administration: everyone reads the settings (the apps follow what is
  // set up), only an admin changes them or runs backups, restores and the drive.
  const adminOnly: MiddlewareHandler<Env> = async (c, next) => (c.get('who').user.role === 'admin' ? next() : c.json({ error: 'Only an admin can do this' }, 403));
  app.use('/api/admin/*', adminOnly);
  app.use('/api/admin', adminOnly);

  const noStore = { 'Cache-Control': 'no-store' };
  // Each person's settings: the server's, and their own (their holidays, the days they work, their
  // published calendar, their Immich), which they set themselves; the rest is an admin's.
  const settingsOf = (c: Context<Env>) => {
    const { user } = c.get('who');
    const own = worlds.of(user).settings;
    return { own, admin: user.role === 'admin', view: () => (user.role === 'admin' ? own.view() : own.memberView()) };
  };
  app.get('/api/settings', c => c.json(settingsOf(c).view(), 200, noStore));

  // What the person's own data holds: a first run offers an app's import while it holds none (`setupImportShown`).
  app.get('/api/holdings', c => {
    const counts = countsOf(worlds.of(c.get('who').user).suite.apps);
    const holdings: Holdings = { notes: counts.notes, pages: counts.pages, contacts: counts.contacts, events: counts.events };
    return c.json(holdings, 200, noStore);
  });

  app.put('/api/settings', bodyLimit({ maxSize: JSON_LIMIT, onError: tooLarge }), async c => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid request' }, 400);
    }
    const mine = settingsOf(c);
    const outcome = await applySettingsPatch(mine.own, body, checks, mine.admin ? 'admin' : 'member');
    if (!outcome.ok) return c.json({ error: outcome.error }, outcome.status);
    // Field names only: keys and secrets are never logged.
    log.info('settings changed', { fields: Object.keys(body as object).filter(name => ['apps', 'setupDone', 'anthropicApiKey', 'model', 'budgetUsd', 'pages', 'calendar', 'backup', 'drive', 'seerr', 'immich', 'meta'].includes(name)) });
    // A drive just set, or being turned off: its first pass now.
    if ('drive' in (body as object)) void admin?.drive.run();
    return c.json(mine.view(), 200, noStore);
  });

  const noAdmin = (c: Context) => c.json({ error: 'The Administration is not available on this server' }, 501);

  app.get('/api/admin', c => (admin ? c.json(admin.status(), 200, noStore) : noAdmin(c)));

  app.get('/api/admin/backups', async c => {
    if (!admin) return noAdmin(c);
    if (!settings.backup()) return c.json({ error: 'S3 backup not set up' }, 409);
    try {
      return c.json({ snapshots: await admin.backups.list() }, 200, noStore);
    } catch (error) {
      return c.json({ error: s3Problem(error) }, 502);
    }
  });

  app.post('/api/admin/backups', c => {
    if (!admin) return noAdmin(c);
    if (!settings.backup()) return c.json({ error: 'S3 backup not set up' }, 409);
    if (!admin.backups.hasData()) return c.json({ error: 'The server is empty: nothing to back up yet' }, 409);
    if (admin.restore.running) return c.json({ error: 'A restore is under way: the backup will wait' }, 409);
    void admin.backups.run('manual');
    return c.json(admin.status(), 202, noStore);
  });

  app.post('/api/admin/drive/sync', c => {
    if (!admin) return noAdmin(c);
    if (!settings.drive()) return c.json({ error: 'Seafile is not connected' }, 409);
    void admin.drive.run();
    return c.json(admin.status(), 202, noStore);
  });

  // A snapshot from S3 (JSON `{ snapshot }`), or an archive: its bytes as the body (web) or a multipart `file` (phone).
  app.post('/api/admin/restore', bodyLimit({ maxSize: RESTORE_LIMIT, onError: tooLarge }), async c => {
    if (!admin) return noAdmin(c);
    const busy = () => c.json({ error: 'A restore is already under way' }, 409);
    if (admin.restore.running) return busy();
    const mode = c.req.query('mode') ?? 'merge';
    if (!isRestoreMode(mode)) return c.json({ error: 'Unknown restore mode' }, 400);
    const type = (c.req.header('content-type') ?? '').toLowerCase();
    if (type.startsWith('application/json')) {
      let body: unknown;
      try {
        body = await c.req.json();
      } catch {
        return c.json({ error: 'Invalid request' }, 400);
      }
      const name = (body as { snapshot?: unknown } | null)?.snapshot;
      if (typeof name !== 'string' || !SNAPSHOT_NAME.test(name)) return c.json({ error: 'Unknown backup' }, 400);
      if (!settings.backup()) return c.json({ error: 'S3 backup not set up' }, 409);
      if (!admin.restore.start({ kind: 's3', name }, mode)) return busy();
      return c.json(admin.status(), 202, noStore);
    }
    const path = join(admin.tmpDir, `upload-${randomBytes(6).toString('hex')}.tar.gz`);
    let name = 'archive.tar.gz';
    try {
      if (type.startsWith('multipart/form-data')) {
        // Parsed in memory: a big archive goes as the raw body (the web) or through S3.
        if (Number(c.req.header('content-length') ?? 0) > MULTIPART_RESTORE_LIMIT) return c.json({ error: 'Archive too big to send from here: restore it from the web or from S3' }, 413);
        const form = await c.req.parseBody();
        const file = form.file;
        if (!(file instanceof File)) return c.json({ error: 'multipart body needs a "file" field' }, 400);
        name = file.name || name;
        await pipeline(Readable.fromWeb(file.stream()), createWriteStream(path));
      } else if (c.req.raw.body) {
        await pipeline(Readable.fromWeb(c.req.raw.body), createWriteStream(path));
      }
      const size = (await stat(path).catch(() => null))?.size ?? 0;
      if (size === 0) {
        await rm(path, { force: true });
        return c.json({ error: 'Empty archive' }, 400);
      }
    } catch (error) {
      await rm(path, { force: true });
      throw error;
    }
    if (!admin.restore.start({ kind: 'file', path, name }, mode)) {
      await rm(path, { force: true });
      return busy();
    }
    return c.json(admin.status(), 202, noStore);
  });

  app.post('/api/admin/downloads', bodyLimit({ maxSize: JSON_LIMIT, onError: tooLarge }), async c => {
    if (!admin) return noAdmin(c);
    let body: { full?: unknown; snapshot?: unknown } | null;
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      return c.json({ error: 'Invalid request' }, 400);
    }
    if (body?.full === true) {
      const name = archiveName(now(), true);
      return c.json({ url: `/api/downloads/${admin.issueTicket({ kind: 'full', name })}`, name }, 200, noStore);
    }
    const snapshot = body?.snapshot;
    if (typeof snapshot !== 'string' || !SNAPSHOT_NAME.test(snapshot)) return c.json({ error: 'Unknown backup' }, 400);
    if (!settings.backup()) return c.json({ error: 'S3 backup not set up' }, 409);
    // One asleep in cold storage (Glacier) is asked out, and downloaded hours later.
    try {
      if (!(await admin.backups.readyToDownload(snapshot))) return c.json({ error: GLACIER_WAIT }, 409, noStore);
    } catch (error) {
      return c.json({ error: s3Problem(error) }, 502);
    }
    return c.json({ url: `/api/downloads/${admin.issueTicket({ kind: 'snapshot', name: snapshot })}`, name: snapshot }, 200, noStore);
  });

  // Everything else under /api is the person's own: their world's routes, with who they are as a binding.
  const worldApps = new WeakMap<World, Hono<Env>>();
  app.all('/api/*', c => {
    const who = c.get('who');
    const world = worlds.of(who.user);
    let own = worldApps.get(world);
    if (!own) {
      own = worldRoutes(world, { blobs: world.blobs, settings: world.settings, admin, ...(options.sharing ? { sharing: options.sharing } : {}) });
      worldApps.set(world, own);
    }
    return own.fetch(c.req.raw, { ...c.env, who });
  });

  return app;
}

/** A person's own routes: the sync, files, and each app's routes while it is on, all on their world. */
export function worldRoutes(world: World, platform: { readonly blobs: BlobStore; readonly settings: SettingsStore; readonly admin?: Administration | undefined; readonly sharing?: Sharing }): Hono<Env> {
  const { blobs, settings, admin, sharing } = platform;
  const app = new Hono<Env>();
  app.onError((error, c) => {
    log.error('request failed', { method: c.req.method, path: c.req.path, error });
    return c.json({ error: 'internal error' }, 500);
  });
  app.notFound(c => c.json({ error: 'not found' }, 404));
  // Whatever these routes answer is taken as the type it says, never guessed (a file's bytes above all).
  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
  });

  /** Whether a file the store holds is another person's (one from before accounts is the first account's). */
  const foreign = (c: Context<Env>, id: string): boolean => {
    const who = c.env?.who;
    if (!who) return false;
    const owner = blobs.ownerOf(id);
    return owner === null ? who.user.world !== '' : owner !== who.user.id;
  };

  app.post('/api/sync', bodyLimit({ maxSize: SYNC_LIMIT, onError: tooLarge }), async c => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'body must be JSON' }, 400);
    }
    let parsed: ReturnType<typeof parseSyncRequest>;
    try {
      parsed = parseSyncRequest(body);
    } catch {
      return c.json({ error: 'malformed records' }, 400);
    }
    if (!parsed.request) return c.json({ error: parsed.error ?? 'invalid request' }, 400);
    if (parsed.rejectedFields > 0) {
      log.warn('sync: fields refused by the schema', { node: parsed.request.node, fields: parsed.rejectedFields });
    }
    const who = c.env?.who;
    return c.json(sharing && who ? await sharing.exchange(who.user, parsed.request, c.req.raw.signal) : await world.sync.exchange(parsed.request, c.req.raw.signal));
  });

  app.put('/api/blobs/:id', bodyLimit({ maxSize: UPLOAD_LIMIT, onError: tooLarge }), async c => {
    const id = c.req.param('id');
    if (!isValidId(id)) return c.json({ error: 'invalid blob id' }, 400);
    const existing = blobs.get(id);
    // Someone else's file is never replaced, whatever its id.
    if (existing && foreign(c, id)) return c.json({ error: 'not found' }, 404);
    // Nor is the id of a file a record shared to view already names taken before its owner sends it.
    if (!existing && c.env?.who && sharing && !sharing.mayUpload(c.env.who.user, id)) return c.json({ error: 'not found' }, 404);
    // Already here; one whose original was lost (a power cut, the drive) is taken again.
    if (existing && (await blobs.holdsKept(id))) return c.json(blobJson(existing));

    const type = (c.req.header('content-type') ?? '').toLowerCase();
    let data: Buffer;
    if (type.startsWith('multipart/form-data')) {
      let form: Awaited<ReturnType<typeof c.req.parseBody>>;
      try {
        form = await c.req.parseBody();
      } catch {
        return c.json({ error: 'malformed multipart body' }, 400);
      }
      const file = form.file;
      if (!(file instanceof File)) return c.json({ error: 'multipart body needs a "file" field' }, 400);
      data = Buffer.from(await file.arrayBuffer());
    } else if (type.startsWith('image/') || type.startsWith('application/octet-stream')) {
      data = Buffer.from(await c.req.arrayBuffer());
    } else {
      return c.json({ error: 'send the image bytes (Content-Type: image/*) or multipart/form-data with a "file" field' }, 415);
    }
    if (data.length === 0) return c.json({ error: 'empty body' }, 400);
    if (existing) await blobs.remove(id);

    let processed;
    try {
      processed = await processUpload(data);
    } catch (error) {
      if (error instanceof UnsupportedImageError) return c.json({ error: error.message }, 415);
      throw error;
    }
    const info = await blobs.save(
      {
        id,
        mime: processed.mime,
        width: processed.width,
        height: processed.height,
        bytes: data.length,
        displayMime: processed.display ? 'image/webp' : processed.mime,
        displayBytes: processed.display?.length ?? data.length,
        source: 'upload',
      },
      { display: processed.display, original: data },
    );
    admin?.drive.kick();
    return c.json(blobJson(info));
  });

  // A page's video, PDF or any file: kept as sent, nothing decoded or resized.
  app.put('/api/files/:id', bodyLimit({ maxSize: FILE_LIMIT, onError: tooLarge }), async c => {
    const id = c.req.param('id');
    if (!isValidId(id)) return c.json({ error: 'invalid blob id' }, 400);
    const existing = blobs.get(id);
    if (existing && foreign(c, id)) return c.json({ error: 'not found' }, 404);
    if (!existing && c.env?.who && sharing && !sharing.mayUpload(c.env.who.user, id)) return c.json({ error: 'not found' }, 404);
    if (existing && (await blobs.holdsKept(id))) return c.json(blobJson(existing));
    const type = (c.req.header('content-type') ?? '').toLowerCase();
    let data: Buffer;
    let declared: string;
    if (type.startsWith('multipart/form-data')) {
      let form: Awaited<ReturnType<typeof c.req.parseBody>>;
      try {
        form = await c.req.parseBody();
      } catch {
        return c.json({ error: 'malformed multipart body' }, 400);
      }
      const file = form.file;
      if (!(file instanceof File)) return c.json({ error: 'multipart body needs a "file" field' }, 400);
      data = Buffer.from(await file.arrayBuffer());
      declared = file.type.toLowerCase();
    } else {
      data = Buffer.from(await c.req.arrayBuffer());
      declared = type.split(';')[0]!.trim();
    }
    if (data.length === 0) return c.json({ error: 'empty body' }, 400);
    if (existing) await blobs.remove(id);
    const mime = SERVED_AS_IS.test(declared) ? declared : 'application/octet-stream';
    const info = await blobs.save(
      { id, mime, width: 0, height: 0, bytes: data.length, displayMime: mime, displayBytes: data.length, source: 'upload' },
      { display: null, original: data },
    );
    admin?.drive.kick();
    return c.json(blobJson(info));
  });

  app.get('/api/blobs/:id', async c => {
    const id = c.req.param('id');
    const variant = c.req.query('variant') ?? 'display';
    if (variant !== 'display' && variant !== 'original') return c.json({ error: 'variant must be display or original' }, 400);
    // A person's files are theirs: read by them, and by the people a share puts them in front of.
    const who = c.env?.who;
    const owner = isValidId(id) ? blobs.ownerOf(id) : null;
    const allowed = !who || (owner === null ? who.user.world === '' : owner === who.user.id || (sharing?.canRead(who.user, id, owner) ?? false));
    const file = isValidId(id) && allowed ? await blobs.open(id, variant) : null;
    if (!file) return c.json({ error: 'not found' }, 404);
    const etag = `"${id}.${file.variant === 'display' ? 'd' : 'o'}.${file.size}"`;
    const headers = {
      'Cache-Control': 'private, max-age=31536000, immutable',
      ETag: etag,
      'Content-Type': file.mime,
      'Content-Security-Policy': "default-src 'none'; sandbox",
    };
    const ifNoneMatch = c.req.header('if-none-match');
    if (ifNoneMatch && ifNoneMatch.split(',').some(tag => tag.trim().replace(/^W\//, '') === etag)) {
      return c.body(null, 304, headers);
    }
    const bytes = await file.read(c.req.raw.signal);
    return c.body(bytes.body, 200, { ...headers, 'Content-Length': String(bytes.size) });
  });

  // Each app's own routes, behind the same token, while it is on: a gate goes before each of its routes.
  for (const one of world.suite.apps) {
    if (!one.routes) continue;
    const own = new Hono<Env>();
    one.routes(own);
    const off = `${APPS[one.id].name} n’est pas activé sur ce serveur`;
    const gate: MiddlewareHandler<Env> = async (c, next) => (settings.enabledApps().includes(one.id) ? next() : c.json({ error: off }, 404));
    const paths = new Set<string>();
    for (const { method, path } of own.routes) {
      if (paths.has(`${method} ${path}`)) continue;
      paths.add(`${method} ${path}`);
      app.on(method, path, gate);
    }
    app.route('/', own);
  }
  world.suite.routes(app);

  return app;
}
