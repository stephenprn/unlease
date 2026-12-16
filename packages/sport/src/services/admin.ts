/**
 * Sport's sections kept on the server, in words both clients share: Strava's application in the
 * Administration (the server's, for everyone), and each person's own Strava account in Réglages.
 */
import { t, tx } from '@unlease/core/i18n';
import type { StatusLine } from '@unlease/core/services/admin';
import { formatRelative } from '@unlease/core/services/format';
import type { ServerSettings } from '@unlease/core/sync/settings';

/** The Administration's section (an address: never renamed). */
export const STRAVA_APP_SECTION = 'sport-strava-app';
/** Réglages' own section (an address: never renamed). */
export const STRAVA_SECTION = 'sport-strava';

export const STRAVA_APP_INFO = tx(
  'A Strava API application lets each person on this server bring their Strava activities into Sport. Create one on Strava’s API page (Strava asks for a subscription to create one): any name and website, and as “Authorization Callback Domain” the host your apps reach this server at. Then paste its Client ID and Client Secret here. A new application has room for one athlete, its owner: raise it to 10 on the same page for the others.',
);

/** The Administration's line: the application set, or none. */
export function stravaAppLine(settings: ServerSettings): StatusLine {
  const { clientId } = settings.strava;
  if (!clientId) return { tone: 'off', title: t('No Strava application'), meta: t('Add one so everyone can bring their Strava activities into Sport.') };
  return { tone: 'ok', title: t('Strava application set'), meta: t('Client ID {id}', { id: clientId }) };
}

export const STRAVA_INFO = tx(
  'Your Strava activities come into Sport as sessions: a run, a ride, a swim, with its time, distance and climb. The server reads them every quarter of an hour; a session you delete is not brought back. Strava’s rules forbid giving them to an AI: they are never sent to Claude. Disconnect to stop: the sessions already imported stay.',
);

/** Réglages' line: not available yet, not connected, connected (and when last read), or refused. */
export function stravaLine(settings: ServerSettings, now: number = Date.now()): StatusLine {
  const { clientId, athlete, importedAt, refusedAt } = settings.strava;
  if (!clientId) return { tone: 'off', title: t('Strava not available'), meta: t('An admin first adds a Strava application in the Administration.') };
  if (athlete === null) return { tone: 'off', title: t('Strava not connected'), meta: t('Bring your Strava activities into Sport.') };
  if (refusedAt !== null) return { tone: 'danger', title: t('Strava refused the link'), meta: t('Connect again to keep importing your activities.') };
  return { tone: 'ok', title: athlete ? t('Connected as {name}', { name: athlete }) : t('Strava connected'), meta: importedAt ? t('Activities read {when}', { when: formatRelative(importedAt, now) }) : t('Reading your activities…') };
}
