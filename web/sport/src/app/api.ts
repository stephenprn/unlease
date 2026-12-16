/** Sport's calls to its server routes (`@unlease/sport/sync/strava`): linking Strava, reading it now, unlinking. */
import { authHeader } from '@unlease/core/sync/protocol';
import { parseStravaConnect, parseStravaImport, STRAVA_CONNECT_PATH, STRAVA_IMPORT_PATH, STRAVA_PATH } from '@unlease/sport/sync/strava';

import type { ServerConfig } from '@shared/app/store/settings';
import { check, postJson, request } from '@shared/app/sync/transport';

/** Strava's page asking the person to link their account; the browser comes back to `back`. */
export async function connectStrava(server: ServerConfig, back: string): Promise<string> {
  return (await postJson(server, STRAVA_CONNECT_PATH, { server: server.url, back }, parseStravaConnect)).url;
}

/** Reads the activities now: how many sessions came in. */
export async function importStrava(server: ServerConfig): Promise<number> {
  return (await postJson(server, STRAVA_IMPORT_PATH, {}, parseStravaImport)).imported;
}

export async function disconnectStrava(server: ServerConfig): Promise<void> {
  check(await request(`${server.url}${STRAVA_PATH}`, { method: 'DELETE', headers: authHeader(server.token) }));
}
