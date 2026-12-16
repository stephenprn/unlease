/**
 * A person's Strava activities brought into Sport, in their world. Linking: `connect` keeps a secret
 * (`state`) and gives Strava's page; Strava sends the browser back to the server's callback, which
 * exchanges the code for the person's tokens and sends the browser on to where it came from. Then
 * the activities are read now, and every quarter of an hour while Sport runs: each one not seen yet
 * becomes a session (`sport/services/strava`), written by the server under its own clock. Reading
 * starts a few days before the newest activity seen, so one uploaded late (a watch synced days later)
 * is still found; an activity already imported, binned or deleted is never written again.
 *
 * Strava's API agreement forbids handing what it gives to an AI: nothing here goes to Claude.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { APPS } from '@unlease/core/apps';
import { SESSION_TYPE } from '@unlease/sport/models/session';
import { alreadyLogged, sessionFromStrava, stravaSessionId, type StravaActivity } from '@unlease/sport/services/strava';
import { sessionFields, sessionFromRecord } from '@unlease/sport/sync/entities';
import { STRAVA_BACK_PARAM, STRAVA_CALLBACK_PATH } from '@unlease/sport/sync/strava';
import { log } from '../../../log';
import type { SettingsStore } from '../../../settings/store';
import type { RecordStore } from '../../../sync/records';
import type { ServerEdit, SyncService } from '../../../sync/service';
import { PER_PAGE, STRAVA_SCOPE, StravaClient, StravaError } from './client';

/** How often the activities are read while Sport runs. */
export const IMPORT_EVERY_MS = 15 * 60_000;
/** How long Strava's page may wait for the person. */
const PENDING_MS = 30 * 60_000;
/** How far before the newest activity seen a reading starts. */
const LOOKBACK_S = 3 * 86_400;
/** Pages read in one pass (two hundred activities each): a long history comes over a few passes. */
const PAGES_PER_PASS = 10;
/** An access token this close to its end is renewed first. */
const RENEW_BEFORE_MS = 5 * 60_000;

export interface StravaImporterOptions {
  readonly settings: SettingsStore;
  readonly records: RecordStore;
  readonly sync: SyncService;
  readonly fetcher?: typeof fetch;
  readonly now: () => number;
}

/** Where the browser goes once Strava answered: back where it came from, or a plain page. */
export type CallbackAnswer = { readonly kind: 'redirect'; readonly location: string } | { readonly kind: 'page'; readonly connected: boolean } | { readonly kind: 'unknown' };

/** An address the browser may be sent back to: a web app's page (served by the server or apart), or Sport's phone app. */
export function isBackAddress(back: string): boolean {
  let url: URL;
  try {
    url = new URL(back);
  } catch {
    return false;
  }
  if (url.protocol === 'http:' || url.protocol === 'https:') return !url.username && !url.password;
  return new RegExp(`^${APPS.sport.scheme}(-dev)?:$`).test(url.protocol);
}

/** The server's address as the device gave it, checked: http or https, no query. */
export function serverAddress(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value.trim());
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.search || url.hash || url.username) return null;
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

function withParam(address: string, value: 'connected' | 'refused'): string {
  const url = new URL(address);
  url.searchParams.set(STRAVA_BACK_PARAM, value);
  return url.toString();
}

const sameSecret = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export class StravaImporter {
  private readonly client: StravaClient;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running: Promise<number> | null = null;

  constructor(private readonly options: StravaImporterOptions) {
    this.client = new StravaClient(options.fetcher ?? fetch);
  }

  /** Strava's page asking the person to link their account; null while the server has no application. */
  connect(server: string, back: string): string | null {
    const app = this.options.settings.stravaApp();
    if (!app) return null;
    const state = randomBytes(24).toString('base64url');
    const redirect = `${server}${STRAVA_CALLBACK_PATH}`;
    this.options.settings.setStravaPending({ state, redirect, back, at: this.options.now() });
    const query = new URLSearchParams({ client_id: app.clientId, redirect_uri: redirect, response_type: 'code', approval_prompt: 'auto', scope: STRAVA_SCOPE, state });
    return `https://www.strava.com/oauth/authorize?${query}`;
  }

  /** Strava sent the browser back: the link kept (and its first reading started) or refused. `unknown`: another person's secret. */
  async callback(query: { readonly state?: string; readonly code?: string; readonly scope?: string; readonly error?: string }): Promise<CallbackAnswer> {
    const { settings, now } = this.options;
    const pending = settings.stravaPending();
    if (!pending || !query.state || !sameSecret(pending.state, query.state)) return { kind: 'unknown' };
    settings.setStravaPending(null);
    const answer = (connected: boolean): CallbackAnswer => (pending.back ? { kind: 'redirect', location: withParam(pending.back, connected ? 'connected' : 'refused') } : { kind: 'page', connected });
    const app = settings.stravaApp();
    const scopes = (query.scope ?? '').split(/[ ,]/);
    if (!app || query.error || !query.code || now() - pending.at > PENDING_MS || !scopes.some(scope => scope === 'activity:read_all' || scope === 'activity:read')) return answer(false);
    try {
      const tokens = await this.client.exchange(app, query.code);
      if (!tokens.athlete) return answer(false);
      settings.setStravaLink({ clientId: app.clientId, athleteId: tokens.athlete.id, athlete: tokens.athlete.name, accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, expiresAt: tokens.expiresAt, connectedAt: now() });
      settings.markStrava({ refusedAt: null });
    } catch (error) {
      log.warn('strava link refused', { status: error instanceof StravaError ? error.status : 0 });
      return answer(false);
    }
    void this.importNow().catch(() => undefined);
    return answer(true);
  }

  /** Withdraws the link at Strava (as far as it answers) and forgets it; the sessions imported stay. */
  async disconnect(): Promise<void> {
    const { settings } = this.options;
    const app = settings.stravaApp();
    const link = settings.stravaLink();
    if (app && link) await this.client.revoke(app, link.refreshToken, link.accessToken).catch(() => undefined);
    settings.setStravaLink(null);
  }

  /** Reads the activities now (once at a time): how many sessions were added. Throws a `StravaError`. */
  importNow(): Promise<number> {
    if (!this.running) {
      this.running = this.pass().finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  private async accessToken(): Promise<string> {
    const { settings, now } = this.options;
    const app = settings.stravaApp();
    const link = settings.stravaLink();
    if (!app || !link) throw new StravaError(401, 'not linked');
    if (link.expiresAt - RENEW_BEFORE_MS > now()) return link.accessToken;
    try {
      const tokens = await this.client.refresh(app, link.refreshToken);
      settings.setStravaLink({ ...link, accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, expiresAt: tokens.expiresAt });
      return tokens.accessToken;
    } catch (error) {
      // A refresh token Strava no longer knows: the person withdrew the link on Strava's side.
      if (error instanceof StravaError && (error.status === 400 || error.status === 401)) throw new StravaError(401, 'link withdrawn');
      throw error;
    }
  }

  private async pass(): Promise<number> {
    const { settings, now } = this.options;
    if (!settings.stravaLink()) return 0;
    let added = 0;
    try {
      const token = await this.accessToken();
      const stored = settings.stravaAfter();
      const after = stored === null ? 0 : Math.max(0, stored - LOOKBACK_S);
      let newest = stored ?? 0;
      for (let page = 1; page <= PAGES_PER_PASS; page++) {
        const { activities, count } = await this.client.activities(token, after, page);
        added += this.write(activities);
        for (const activity of activities) newest = Math.max(newest, Math.floor(activity.start / 1000));
        if (count < PER_PAGE) break;
      }
      settings.markStrava({ after: newest, importedAt: now(), refusedAt: null });
    } catch (error) {
      if (error instanceof StravaError && error.status === 401) settings.markStrava({ refusedAt: now() });
      log.warn('strava import failed', { status: error instanceof StravaError ? error.status : 0 });
      throw error;
    }
    if (added > 0) log.info('strava activities imported', { count: added });
    return added;
  }

  /** The activities not seen yet, as sessions: how many were written. */
  private write(activities: readonly StravaActivity[]): number {
    const { records, sync, now } = this.options;
    if (activities.length === 0) return 0;
    const sessions = records.ofType(SESSION_TYPE).map(sessionFromRecord);
    const edits: ServerEdit[] = [];
    for (const activity of activities) {
      const id = stravaSessionId(activity.id);
      if (records.get(SESSION_TYPE, id) || alreadyLogged(activity, sessions)) continue;
      const fields = sessionFields(sessionFromStrava(activity, now()));
      // Written only where nothing is yet: a session binned or deleted stays so.
      edits.push({ type: SESSION_TYPE, id, create: true, patch: current => (Object.keys(current.fields).length > 0 ? null : fields) });
    }
    return edits.length > 0 ? sync.apply(edits).length : 0;
  }

  /** Reads the activities every quarter of an hour while Sport runs, for a person who linked Strava. */
  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      const strava = this.options.settings.strava();
      if (strava.athlete === null || strava.refusedAt !== null) return;
      void this.importNow().catch(() => undefined);
    }, IMPORT_EVERY_MS);
    this.timer.unref?.();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.running?.catch(() => undefined);
  }
}
