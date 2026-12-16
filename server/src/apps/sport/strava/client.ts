/**
 * Strava's API, as Sport reads it: the OAuth token endpoint (a code exchanged for the person's
 * tokens, a refresh token for a new access token: Strava hands a new refresh token now and then and
 * the old one stops working at once), their activities (`GET /athlete/activities`), and the link
 * withdrawn (`POST /oauth/revoke`, else the older `/oauth/deauthorize`). Strava is on the internet:
 * called with a plain fetch and a time limit. Tokens never reach a log.
 */
import { parseStravaActivity, type StravaActivity } from '@unlease/sport/services/strava';
import { refuse, type Refusal } from '../../../settings/update';
import type { StravaApp } from '../../../settings/store';

const OAUTH = 'https://www.strava.com/oauth';
const API = 'https://www.strava.com/api/v3';
const TIMEOUT_MS = 20_000;

/** Activities asked per page: Strava's most. */
export const PER_PAGE = 200;

/** What Sport asks to read: the profile's name, and every activity, those only the person sees too. */
export const STRAVA_SCOPE = 'read,activity:read_all';

export class StravaError extends Error {
  constructor(
    /** The HTTP status; 0 when Strava could not be reached. */
    readonly status: number,
    message: string,
    /** What Strava said was wrong (`Application`, `client_secret`…), for telling a bad application from a bad code. */
    readonly fields: readonly string[] = [],
  ) {
    super(message);
  }
}

/** What went wrong, in the apps' words (English keys they translate). */
export function stravaProblem(error: unknown): string {
  if (!(error instanceof StravaError) || error.status === 0) return 'Strava unreachable';
  if (error.status === 429) return 'Too many requests to Strava: try again in a quarter of an hour';
  if (error.status === 401 || error.status === 403) return 'Strava refused the link: connect again';
  return 'Strava answered with an error';
}

/** The tokens Strava hands, and the athlete on the first exchange. */
export interface StravaTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
  /** Ms. */
  readonly expiresAt: number;
  /** The scopes granted, as the first exchange says them ('' on a refresh). */
  readonly scope: string;
  readonly athlete: { readonly id: string; readonly name: string } | null;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function parseTokens(body: unknown): StravaTokens | null {
  if (!isObject(body) || typeof body.access_token !== 'string' || typeof body.refresh_token !== 'string' || typeof body.expires_at !== 'number') return null;
  const athlete = isObject(body.athlete) && (typeof body.athlete.id === 'number' || typeof body.athlete.id === 'string') ? body.athlete : null;
  const name = athlete ? [athlete.firstname, athlete.lastname].filter(part => typeof part === 'string' && part.trim()).join(' ').trim() || (typeof athlete.username === 'string' ? athlete.username : '') : '';
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    expiresAt: body.expires_at * 1000,
    scope: typeof body.scope === 'string' ? body.scope : '',
    athlete: athlete ? { id: String(athlete.id), name } : null,
  };
}

/** The fields Strava's errors name (`{ errors: [{ resource, field, code }] }`). */
function errorFields(body: unknown): string[] {
  if (!isObject(body) || !Array.isArray(body.errors)) return [];
  return body.errors.flatMap(entry => (isObject(entry) ? [entry.resource, entry.field].filter((part): part is string => typeof part === 'string') : []));
}

export class StravaClient {
  constructor(private readonly fetcher: typeof fetch = fetch) {}

  private async call(url: string, init: RequestInit): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new StravaError(0, 'unreachable');
    }
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    if (!response.ok) throw new StravaError(response.status, `status ${response.status}`, errorFields(body));
    return body;
  }

  private async token(app: StravaApp, fields: Record<string, string>): Promise<StravaTokens> {
    const body = await this.call(`${OAUTH}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, ...fields }).toString(),
    });
    const tokens = parseTokens(body);
    if (!tokens) throw new StravaError(502, 'unexpected answer');
    return tokens;
  }

  /** The code Strava sent the browser back with, exchanged for the person's tokens. */
  exchange(app: StravaApp, code: string): Promise<StravaTokens> {
    return this.token(app, { code, grant_type: 'authorization_code' });
  }

  /** A new access token (and maybe a new refresh token). */
  refresh(app: StravaApp, refreshToken: string): Promise<StravaTokens> {
    return this.token(app, { refresh_token: refreshToken, grant_type: 'refresh_token' });
  }

  /** One page of the person's activities that started after `after` (s since 1970), oldest first. */
  async activities(accessToken: string, after: number, page: number): Promise<{ readonly activities: StravaActivity[]; readonly count: number }> {
    const query = new URLSearchParams({ after: String(Math.max(0, Math.floor(after))), page: String(page), per_page: String(PER_PAGE) });
    const body = await this.call(`${API}/athlete/activities?${query}`, { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' } });
    if (!Array.isArray(body)) throw new StravaError(502, 'unexpected answer');
    return { activities: body.map(parseStravaActivity).filter((activity): activity is StravaActivity => activity !== null), count: body.length };
  }

  /** Withdraws the link at Strava: its tokens stop working. */
  async revoke(app: StravaApp, refreshToken: string, accessToken: string): Promise<void> {
    try {
      await this.call(`${OAUTH}/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${Buffer.from(`${app.clientId}:${app.clientSecret}`).toString('base64')}` },
        body: new URLSearchParams({ token: refreshToken, token_type_hint: 'refresh_token' }).toString(),
      });
    } catch {
      await this.call(`${OAUTH}/deauthorize`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } });
    }
  }
}

/**
 * Tries an application: a code no one was given is exchanged with its Client ID and secret. Strava
 * refuses the code either way, and names the application when it is the Client ID or the secret it
 * does not know.
 */
export async function checkStravaApp(app: StravaApp, fetcher: typeof fetch = fetch): Promise<Refusal | null> {
  try {
    await new StravaClient(fetcher).exchange(app, 'unlease-check');
    return null;
  } catch (error) {
    if (!(error instanceof StravaError) || error.status === 0) return refuse(502, 'Strava unreachable');
    const named = error.fields.some(field => /^(application|client_id|client_secret)$/i.test(field));
    if (named || error.status === 401) return refuse(400, 'Strava refused this Client ID or Client Secret');
    return null;
  }
}
