/**
 * Sport's server routes for Strava, behind the token like the platform's, answered while Sport is on.
 * The Strava application (its Client ID and secret) is the server's, set in the Administration
 * (`ServerSettings.strava`, `PUT /api/settings`); each person links their own Strava account:
 *
 * - `POST /api/sport/strava/connect` { server, back } -> { url }: Strava's page asking the person to
 *   allow Sport to read their activities. Strava sends the browser back to the server's
 *   `/strava/callback` (on `server`, the address the device reaches it at: Strava's « Authorization
 *   Callback Domain » must be its host), which keeps the link and sends the browser on to `back`.
 * - `POST /api/sport/strava/import` -> { imported }: reads the activities now (the server also does
 *   every quarter of an hour), and says how many sessions it added.
 * - `DELETE /api/sport/strava` -> { ok }: unlinks the account at Strava and forgets it; the sessions
 *   already imported stay.
 *
 * Errors are `{ error }`, an English key the apps translate.
 */
export const STRAVA_PATH = '/api/sport/strava';
export const STRAVA_CONNECT_PATH = '/api/sport/strava/connect';
export const STRAVA_IMPORT_PATH = '/api/sport/strava/import';

/** Where Strava sends the browser back: outside `/api`, its secret the `state` the server gave. */
export const STRAVA_CALLBACK_PATH = '/strava/callback';

/** What the browser comes back to (`back`) says, in its query: `strava=connected` or `strava=refused`. */
export const STRAVA_BACK_PARAM = 'strava';

export interface StravaConnectRequest {
  /** The server's address as the device reaches it (`https://unlease.example.org`): the callback is under it. */
  readonly server: string;
  /** Where the browser goes once Strava answered: the web app's page, or the phone app's link. */
  readonly back: string;
}

export interface StravaConnectResponse {
  readonly url: string;
}

export interface StravaImportResponse {
  readonly imported: number;
}

export function parseStravaConnect(value: unknown): StravaConnectResponse | null {
  const raw = value as { url?: unknown } | null;
  return typeof raw?.url === 'string' && /^https?:\/\//.test(raw.url) ? { url: raw.url } : null;
}

export function parseStravaImport(value: unknown): StravaImportResponse | null {
  const raw = value as { imported?: unknown } | null;
  return typeof raw?.imported === 'number' && Number.isInteger(raw.imported) && raw.imported >= 0 ? { imported: raw.imported } : null;
}

/** The host Strava's « Authorization Callback Domain » must name for a server reached at `server`. */
export function callbackDomain(server: string): string {
  try {
    return new URL(server).hostname;
  } catch {
    return '';
  }
}
