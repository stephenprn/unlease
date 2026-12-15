/** Carnet's sections of the Administration, in one line each for its home, the same on both clients. */
import { t, tx } from '@unlease/core/i18n';
import type { StatusLine } from '@unlease/core/services/admin';
import { formatDay } from '@unlease/core/services/format';
import type { MetaSettings, SeerrSettings } from '@unlease/core/sync/settings';

/** « Seerr »: linked (its address), or not. */
export function seerrLine(seerr: SeerrSettings | null): StatusLine {
  if (!seerr?.url) return { tone: 'off', title: t('Seerr not linked'), meta: t('The Seerr module shows only once it is linked.') };
  return { tone: 'ok', title: t('Seerr linked'), meta: seerr.url.replace(/^https?:\/\//, '') };
}

/** « Instagram et Facebook »'s title: Meta's token's section, whose name stays the networks'. */
export const META_TITLE = tx('Instagram and Facebook');

/** In French, translated where it is shown: what the « i » beside the section's title explains. */
export const META_INFO = tx(
  'Instagram and Facebook hide their posts from servers: without a token, Claude reads only what their page lets through, often nothing. With an access token from Meta, your server reads through Meta’s official API the whole caption, the date, the counts and the pictures of a post or reel from a professional (Business or Creator) Instagram account, among its latest 200, and the Facebook posts and videos the token may open (those of your own Pages). The token stays on your server.',
);

const DAY = 86_400_000;

/** « Instagram et Facebook »: its account and its expiry, a token Meta refused, or none. */
export function metaLine(meta: MetaSettings | null, now: number = Date.now()): StatusLine {
  if (!meta?.tokenHint) return { tone: 'off', title: t('Instagram and Facebook not linked'), meta: t('Their links are read from their pages, often only in part.') };
  if (meta.refusedAt !== null) return { tone: 'danger', title: t('Meta refused the token'), meta: t('Since {day}: paste a new one.', { day: formatDay(meta.refusedAt, now) }) };
  const account = meta.instagram ? `@${meta.instagram}` : meta.tokenHint;
  if (meta.expiresAt === null) return { tone: 'ok', title: t('Instagram and Facebook linked'), meta: account };
  if (meta.expiresAt <= now) return { tone: 'danger', title: t('Meta’s token has expired'), meta: t('{account} · paste a new one.', { account }) };
  const day = formatDay(meta.expiresAt, now);
  if (meta.expiresAt - now < 14 * DAY) return { tone: 'waiting', title: t('Instagram and Facebook linked'), meta: t('{account} · the token expires on {day}: replace it soon.', { account, day }) };
  return { tone: 'ok', title: t('Instagram and Facebook linked'), meta: t('{account} · token valid until {day}', { account, day }) };
}
