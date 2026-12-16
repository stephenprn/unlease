/**
 * Sport's calls to its server routes for Strava (`@unlease/sport/sync/strava`): linking the person's
 * account (Strava's page opens in the browser, which comes back to this app's link), reading it now,
 * unlinking. A refusal comes back in the server's own words (`{ error }`, an English key). The web's
 * `app/api.ts`.
 */
import { t } from '@unlease/core/i18n';
import { authHeader } from '@unlease/core/sync/protocol';
import { parseStravaConnect, parseStravaImport, STRAVA_CONNECT_PATH, STRAVA_IMPORT_PATH, STRAVA_PATH } from '@unlease/sport/sync/strava';
import { STRAVA_SECTION } from '@unlease/sport/services/admin';
import type { ServerConfig } from '@shared/app/store/settingsStore';
import { askServer, check, request, SyncError } from '@shared/app/sync/transport';
import { appScheme } from '@shared/app/variant';

/** Where the browser comes back once Strava answered: this app's own page of the setting (`settings/own/:section`). */
export const stravaBack = (): string => `${appScheme('sport')}://settings/own/${STRAVA_SECTION}`;

/** Strava's page asking the person to link their account; the browser comes back to `stravaBack()`. */
export async function connectStrava(server: ServerConfig): Promise<string> {
  return (await askServer(server, STRAVA_CONNECT_PATH, { server: server.url, back: stravaBack() }, parseStravaConnect)).url;
}

/** Reads the activities now: how many sessions came in. */
export async function importStrava(server: ServerConfig): Promise<number> {
  return (await askServer(server, STRAVA_IMPORT_PATH, {}, parseStravaImport)).imported;
}

/** Unlinks the account at Strava and on the server; the sessions already imported stay. */
export async function disconnectStrava(server: ServerConfig): Promise<void> {
  const response = await request(`${server.url}${STRAVA_PATH}`, { method: 'DELETE', headers: authHeader(server.token) });
  if (!response.ok && response.status !== 401 && response.status !== 429) {
    const answer = (await response.json().catch(() => ({}))) as { error?: unknown };
    if (typeof answer.error === 'string') throw new SyncError('http', t(answer.error), response.status);
  }
  check(response);
}
