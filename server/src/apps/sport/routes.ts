/**
 * Sport's routes for Strava (`sport/sync/strava`): behind the token, linking a person's account,
 * reading their activities now, unlinking; outside it, the callback Strava sends the browser back to,
 * whose `state` names the person (each world is asked in turn, and the one that gave it answers).
 */
import type { Hono } from 'hono';
import { STRAVA_CALLBACK_PATH, STRAVA_CONNECT_PATH, STRAVA_IMPORT_PATH, STRAVA_PATH } from '@unlease/sport/sync/strava';
import type { SettingsStore } from '../../settings/store';
import type { Env } from '../types';
import { stravaProblem, StravaError } from './strava/client';
import { isBackAddress, serverAddress, type StravaImporter } from './strava/importer';

export interface SportRoutesOptions {
  readonly settings: SettingsStore;
  readonly strava: StravaImporter;
}

export function sportRoutes(app: Hono<Env>, { settings, strava }: SportRoutesOptions): void {
  app.post(STRAVA_CONNECT_PATH, async c => {
    const body = (await c.req.json().catch(() => null)) as { server?: unknown; back?: unknown } | null;
    const server = serverAddress(body?.server);
    const back = typeof body?.back === 'string' ? body.back : '';
    if (!server || !isBackAddress(back)) return c.json({ error: 'Invalid request' }, 400);
    const url = strava.connect(server, back);
    if (!url) return c.json({ error: 'No Strava application: an admin adds one in the Administration' }, 409);
    return c.json({ url });
  });

  app.post(STRAVA_IMPORT_PATH, async c => {
    if (!settings.stravaLink()) return c.json({ error: 'Strava is not connected' }, 409);
    try {
      return c.json({ imported: await strava.importNow() });
    } catch (error) {
      const status = error instanceof StravaError && (error.status === 401 || error.status === 429) ? (error.status === 401 ? 409 : 429) : 502;
      return c.json({ error: stravaProblem(error) }, status);
    }
  });

  app.delete(STRAVA_PATH, async c => {
    await strava.disconnect();
    return c.json({ ok: true });
  });
}

/** A page for a browser that came with no address to go back to: what happened, in both languages. */
function page(connected: boolean): string {
  const [en, fr] = connected ? ['Strava is connected. You can close this page.', 'Strava est connecté. Vous pouvez fermer cette page.'] : ['Strava was not connected. Close this page and try again.', 'Strava n’a pas été connecté. Fermez cette page et réessayez.'];
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Strava</title></head><body><p lang="en">${en}</p><p lang="fr">${fr}</p></body></html>`;
}

export function sportPublicRoutes(app: Hono<Env>, { strava }: Pick<SportRoutesOptions, 'strava'>): void {
  app.get(STRAVA_CALLBACK_PATH, async c => {
    const answer = await strava.callback({ state: c.req.query('state'), code: c.req.query('code'), scope: c.req.query('scope'), error: c.req.query('error') });
    if (answer.kind === 'unknown') return c.json({ error: 'not found' }, 404);
    const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
    if (answer.kind === 'redirect') return c.redirect(answer.location, 302);
    return c.html(page(answer.connected), 200, headers);
  });
}
