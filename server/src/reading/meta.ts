/**
 * Instagram and Facebook posts read through Meta's Graph API, with the one access token the
 * Administration keeps (`settings.meta`).
 *
 * Meta's oEmbed no longer says what a post holds (since November 2025 it returns no author and no
 * picture, and its HTML no caption), and Instagram's pages are walls for a server. What is left:
 * - Instagram: `business_discovery`, through the token's own professional account, gives a
 *   professional (Business or Creator) account's posts, caption, date, counts and media. It looks
 *   an account up by its username and has no lookup by shortcode: the post is found among the
 *   account's latest (`PAGES` pages of 50). The username comes from the address
 *   (`instagram.com/{user}/p/{code}`) or from the tags of the page read beside it.
 * - Facebook: a post, a video or a photo by its id, when the token may open it (its own Pages; any
 *   public Page's only for an app granted Page Public Content Access).
 * Anything else, and any failure, answers null: the link is read from its page as before. A token
 * Meta refuses (expired, revoked) is marked so in the settings and left alone until a new one comes;
 * a rate limit rests the reader for an hour.
 *
 * The token travels as `access_token`, as Meta documents it, to Meta's own hosts only, over a plain
 * fetch that follows no redirect; no address that carries it is ever logged.
 */
import { log } from '../log';
import type { MetaConfig, MetaHost } from '../settings/store';
import { refuse, type Refusal } from '../settings/update';
import type { PageInfo } from './html';
import type { SocialInput, SocialPost, SocialSource } from './social';

/** The Graph API's version, pinned (v27.0, November 2026; Meta keeps a version about two years). */
export const GRAPH_VERSION = 'v27.0';

const GRAPH_HOSTS: Record<MetaHost, string> = { facebook: 'https://graph.facebook.com', instagram: 'https://graph.instagram.com' };
const TIMEOUT_MS = 12_000;
/** An account's latest posts looked through for the one linked, 50 a page. */
const PAGES = 4;
const REST_MS = 3_600_000;
/** `X-App-Usage` past this share of the hour's calls: the reader rests before Meta stops it. */
const USAGE_CEILING = 90;

export class MetaError extends Error {
  constructor(
    /** The HTTP status; 0 when Meta could not be reached or did not answer in JSON. */
    readonly status: number,
    readonly code: number | null,
    readonly subcode: number | null,
    message: string,
  ) {
    super(message);
  }
}

/** The token itself is refused: expired, revoked, its password changed, or never valid. */
export const isTokenRefused = (error: unknown): boolean => error instanceof MetaError && (error.code === 190 || error.code === 102);
/** Too many calls: the app's, the account's or the page's limit. */
export const isRateLimited = (error: unknown): boolean => error instanceof MetaError && error.code !== null && [4, 17, 32, 613, 80001, 80002].includes(error.code);
const isUnknownField = (error: unknown): boolean => error instanceof MetaError && error.code === 100 && /field/i.test(error.message);
const needsSecretProof = (error: unknown): boolean => error instanceof MetaError && /appsecret_proof/i.test(error.message);

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);
const count = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);
const list = (value: unknown): Json[] => (isObject(value) && Array.isArray(value.data) ? value.data.filter(isObject) : []);

/** One GET of the Graph API: its JSON, or a `MetaError`. Says too whether the app nears its hourly limit. */
export async function graphGet(
  host: MetaHost,
  token: string,
  path: string,
  params: Readonly<Record<string, string>>,
  fetcher: typeof fetch,
  signal?: AbortSignal,
): Promise<{ readonly data: Json; readonly busy: boolean }> {
  const query = new URLSearchParams({ ...params, access_token: token });
  let response: Response;
  try {
    response = await fetcher(`${GRAPH_HOSTS[host]}/${GRAPH_VERSION}/${path}?${query}`, {
      headers: { accept: 'application/json' },
      redirect: 'manual',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new MetaError(0, null, null, 'unreachable');
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new MetaError(0, null, null, `status ${response.status}, not JSON`);
  }
  if (!response.ok || !isObject(body) || isObject(body.error)) {
    const error = isObject(body) && isObject(body.error) ? body.error : {};
    throw new MetaError(response.status, count(error.code), count(error.error_subcode), text(error.message) ?? `status ${response.status}`);
  }
  return { data: body, busy: appUsage(response.headers.get('x-app-usage')) >= USAGE_CEILING };
}

/** The highest share (percent) of the hour's limits the app has used, from `X-App-Usage`; 0 when it does not say. */
export function appUsage(header: string | null): number {
  if (!header) return 0;
  try {
    const usage = JSON.parse(header) as unknown;
    if (!isObject(usage)) return 0;
    return Math.max(0, ...['call_count', 'total_time', 'total_cputime'].map(key => count(usage[key]) ?? 0));
  } catch {
    return 0;
  }
}

// ——— Addresses ———

const INSTAGRAM_HOST = /^(?:(?:www|m)\.)?instagram\.com$|^(?:www\.)?instagr\.am$/;
const FACEBOOK_HOST = /^(?:(?:www|m|web|mbasic|touch|business)\.)?facebook\.com$|^(?:www\.)?fb\.com$|^fb\.watch$/;
/** An Instagram username: letters, digits, dots and underscores, 30 at most. */
const USERNAME = /^[A-Za-z0-9._]{1,30}$/;
/** First segments of Instagram's paths that are no one's username. */
const NOT_USERS = new Set(['p', 'reel', 'reels', 'tv', 'share', 'stories', 'explore', 'accounts', 'direct', 'about', 'legal', 'developer']);

function parsed(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/** An Instagram post's address: its shortcode, and its author when the address names them (`/{user}/p/{code}`). A `/share/` link is none: its redirect is. */
export function instagramPost(url: string): { readonly shortcode: string; readonly username: string | null } | null {
  const address = parsed(url);
  if (!address || !INSTAGRAM_HOST.test(address.hostname.toLowerCase())) return null;
  const match = /^\/(?:([A-Za-z0-9._]{1,30})\/)?(?:p|reels?|tv)\/([A-Za-z0-9_-]{5,64})(?:\/|$)/.exec(address.pathname);
  // `/share/p/{token}`: a token, no shortcode; its redirect is the post.
  if (!match || match[1]?.toLowerCase() === 'share') return null;
  const user = match[1] && !NOT_USERS.has(match[1].toLowerCase()) ? match[1] : null;
  return { shortcode: match[2]!, username: user };
}

export function isFacebookAddress(url: string): boolean {
  const address = parsed(url);
  return address !== null && FACEBOOK_HOST.test(address.hostname.toLowerCase());
}

/** The author an Instagram post page names in its tags: its `og:url`, its canonical address, « (@user) » in its title, « - user on November 2 » in its description. */
export function instagramAuthor(page: PageInfo | null): string | null {
  if (!page) return null;
  for (const address of [page.meta['og:url'], page.canonical]) {
    const user = address ? instagramPost(address)?.username : null;
    if (user) return user;
  }
  for (const title of [page.meta['og:title'], page.meta['twitter:title'], page.title]) {
    const user = title ? /\(@([A-Za-z0-9._]{1,30})\)/.exec(title)?.[1] : null;
    if (user) return user;
  }
  for (const description of [page.meta['og:description'], page.description]) {
    const user = description ? /(?:^|\s-\s)([A-Za-z0-9._]{1,30}) (?:on|le) [^:]{3,40}\d{4}\s?:/.exec(description)?.[1] : null;
    if (user) return user;
  }
  return null;
}

/** What a Facebook address points at, by the ids it carries: a Page's post, a video, a photo. A `pfbid` post or a vanity Page's needs the Page's id first (`page`). */
export type FacebookTarget =
  | { readonly kind: 'post'; readonly id: string }
  | { readonly kind: 'pagePost'; readonly page: string; readonly post: string }
  | { readonly kind: 'video'; readonly id: string }
  | { readonly kind: 'photo'; readonly id: string };

const DIGITS = /^\d{5,25}$/;

export function facebookTarget(url: string): FacebookTarget | null {
  const address = parsed(url);
  if (!address || !FACEBOOK_HOST.test(address.hostname.toLowerCase())) return null;
  const query = address.searchParams;
  const segments = address.pathname.split('/').filter(Boolean);
  const story = query.get('story_fbid');
  const owner = query.get('id');
  if (story && owner && DIGITS.test(story) && DIGITS.test(owner)) return { kind: 'post', id: `${owner}_${story}` };
  const video = query.get('v');
  if (video && DIGITS.test(video) && (segments[0] === 'watch' || segments.length === 0)) return { kind: 'video', id: video };
  const photo = query.get('fbid');
  if (photo && DIGITS.test(photo) && /^photo(?:\.php)?$/.test(segments[0] ?? '')) return { kind: 'photo', id: photo };
  for (let index = 0; index < segments.length - 1; index++) {
    const [here, next] = [segments[index]!, segments[index + 1]!];
    if ((here === 'videos' || here === 'reel' || here === 'reels') && DIGITS.test(next)) return { kind: 'video', id: next };
    if (here === 'photos' && DIGITS.test(segments[segments.length - 1]!)) return { kind: 'photo', id: segments[segments.length - 1]! };
    if (here === 'posts' && DIGITS.test(next) && index === 1) {
      const page = segments[0]!;
      return DIGITS.test(page) ? { kind: 'post', id: `${page}_${next}` } : /^[A-Za-z0-9.-]{3,80}$/.test(page) ? { kind: 'pagePost', page, post: next } : null;
    }
  }
  return null;
}

// ——— Reading ———

const MEDIA_FIELDS =
  'id,shortcode,caption,permalink,timestamp,media_type,media_product_type,like_count,comments_count,view_count,media_url,thumbnail_url,alt_text,children{media_type,media_url,thumbnail_url}';
/** Fields every version since the API's start knows: asked again when Meta refuses a newer one. */
const MEDIA_FIELDS_BASIC = 'id,caption,permalink,timestamp,media_type,media_product_type,like_count,comments_count,media_url,thumbnail_url,children{media_type,media_url,thumbnail_url}';

function pictureOf(media: Json): string | null {
  return text(media.media_type) === 'VIDEO' ? (text(media.thumbnail_url) ?? null) : (text(media.media_url) ?? text(media.thumbnail_url));
}

function instagramKind(media: Json, children: readonly Json[]): string | null {
  if (text(media.media_product_type) === 'REELS') return 'reel';
  switch (text(media.media_type)) {
    case 'CAROUSEL_ALBUM':
      return children.length > 0 ? `carousel of ${children.length}` : 'carousel';
    case 'VIDEO':
      return 'video';
    case 'IMAGE':
      return 'photo';
    default:
      return null;
  }
}

export function instagramPostOf(media: Json, account: Json): SocialPost {
  const children = list(media.children);
  const images = [pictureOf(media), ...children.map(pictureOf)].filter((url): url is string => url !== null);
  const username = text(account.username);
  const name = text(account.name);
  return {
    network: 'Instagram',
    author: username,
    authorName: name && name !== username ? name : null,
    followers: count(account.followers_count),
    title: null,
    text: text(media.caption),
    altText: text(media.alt_text),
    publishedAt: text(media.timestamp),
    kind: instagramKind(media, children),
    likes: count(media.like_count),
    comments: count(media.comments_count),
    views: count(media.view_count),
    permalink: text(media.permalink),
    images: [...new Set(images)].slice(0, 6),
  };
}

const ofShortcode = (media: Json, shortcode: string): boolean => text(media.shortcode) === shortcode || (text(media.permalink) ?? '').includes(`/${shortcode}/`);

/** The post among the account's latest, through the token's own account; null when the account is no professional one or the post is older than the pages looked through. */
async function findInstagramPost(config: MetaConfig, username: string, shortcode: string, fetcher: typeof fetch, signal: AbortSignal): Promise<{ readonly post: SocialPost | null; readonly busy: boolean }> {
  let fields = MEDIA_FIELDS;
  let after: string | null = null;
  let busy = false;
  for (let page = 0; page < PAGES && !signal.aborted; page++) {
    const media: string = `media${after ? `.after(${after})` : ''}.limit(50){${fields}}`;
    let data: Json;
    try {
      ({ data, busy } = await graphGet(config.host, config.token, config.igId, { fields: `business_discovery.username(${username}){username,name,followers_count,${media}}` }, fetcher, signal));
    } catch (error) {
      // A field this version does not know (Meta adds and drops them): the same page again with the plainest ones.
      if (fields !== MEDIA_FIELDS_BASIC && isUnknownField(error)) {
        fields = MEDIA_FIELDS_BASIC;
        page--;
        continue;
      }
      throw error;
    }
    const account = isObject(data.business_discovery) ? data.business_discovery : null;
    if (!account) return { post: null, busy };
    const found = list(account.media).find(each => ofShortcode(each, shortcode));
    if (found) return { post: instagramPostOf(found, account), busy };
    const cursors: unknown = isObject(account.media) && isObject(account.media.paging) ? account.media.paging.cursors : null;
    after = isObject(cursors) ? text(cursors.after) : null;
    if (!after || busy || !/^[A-Za-z0-9_=-]+$/.test(after)) break;
  }
  return { post: null, busy };
}

function largestImage(images: unknown): string | null {
  if (!Array.isArray(images)) return null;
  const sized = images.filter(isObject).filter(image => text(image.source));
  sized.sort((a, b) => (count(b.width) ?? 0) - (count(a.width) ?? 0));
  return sized.length > 0 ? text(sized[0]!.source) : null;
}

export function facebookPostOf(kind: FacebookTarget['kind'], data: Json): SocialPost | null {
  const from = isObject(data.from) ? text(data.from.name) : null;
  const picture = kind === 'photo' ? largestImage(data.images) : text(data.full_picture) ?? text(data.picture);
  const words = kind === 'video' ? text(data.description) : kind === 'photo' ? text(data.name) : (text(data.message) ?? text(data.story));
  const title = kind === 'video' ? text(data.title) : null;
  if (!words && !title && !picture) return null;
  return {
    network: 'Facebook',
    author: from,
    authorName: null,
    followers: null,
    title,
    text: words,
    altText: null,
    publishedAt: text(data.created_time),
    kind: kind === 'pagePost' ? 'post' : kind,
    likes: null,
    comments: null,
    views: null,
    permalink: text(data.permalink_url) ?? text(data.link),
    images: picture ? [picture] : [],
  };
}

const FACEBOOK_FIELDS: Record<'post' | 'video' | 'photo', string> = {
  post: 'message,story,created_time,full_picture,permalink_url,from',
  video: 'title,description,created_time,picture,permalink_url,from',
  photo: 'name,created_time,images,link,from',
};

async function findFacebookPost(config: MetaConfig, target: FacebookTarget, fetcher: typeof fetch, signal: AbortSignal): Promise<{ readonly post: SocialPost | null; readonly busy: boolean }> {
  let id: string;
  let kind: 'post' | 'video' | 'photo';
  if (target.kind === 'pagePost') {
    const page = await graphGet('facebook', config.token, encodeURIComponent(target.page), { fields: 'id' }, fetcher, signal);
    const pageId = text(page.data.id);
    if (!pageId || !DIGITS.test(pageId)) return { post: null, busy: page.busy };
    [id, kind] = [`${pageId}_${target.post}`, 'post'];
  } else {
    [id, kind] = [target.id, target.kind];
  }
  const { data, busy } = await graphGet('facebook', config.token, id, { fields: FACEBOOK_FIELDS[kind] }, fetcher, signal);
  return { post: facebookPostOf(kind, data), busy };
}

export interface MetaReaderOptions {
  /** The token as the settings hold it, read on every link (a new one applies at once); null: none, or refused. */
  readonly config: () => MetaConfig | null;
  /** Meta refused the token: the settings say so until a new one comes. */
  readonly refused: (at: number) => void;
  readonly fetcher?: typeof fetch;
  readonly now?: () => number;
}

export class MetaReader implements SocialSource {
  private restUntil = 0;
  private readonly fetcher: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly options: MetaReaderOptions) {
    this.fetcher = options.fetcher ?? fetch;
    this.now = options.now ?? Date.now;
  }

  async read({ url, finalUrl, page }: SocialInput, signal: AbortSignal): Promise<SocialPost | null> {
    const instagram = instagramPost(url) ?? instagramPost(finalUrl);
    const facebook = instagram ? null : (facebookTarget(url) ?? facebookTarget(finalUrl));
    if (!instagram && !facebook) return null;
    const config = this.options.config();
    if (!config || this.now() < this.restUntil || signal.aborted) return null;
    try {
      let found: { readonly post: SocialPost | null; readonly busy: boolean };
      if (instagram) {
        const username = instagram.username ?? instagramAuthor(page);
        if (!username || !USERNAME.test(username)) {
          log.debug('instagram post without its author: read from its page', { shortcode: instagram.shortcode });
          return null;
        }
        found = await findInstagramPost(config, username, instagram.shortcode, this.fetcher, signal);
      } else {
        // An Instagram Login token opens no Facebook.
        if (config.host !== 'facebook') return null;
        found = await findFacebookPost(config, facebook!, this.fetcher, signal);
      }
      if (found.busy) this.rest('near the hourly limit');
      return found.post;
    } catch (error) {
      if (signal.aborted) return null;
      if (isTokenRefused(error)) {
        log.warn('Meta refused its token: Instagram and Facebook links are read from their pages until a new one is set', { code: (error as MetaError).code });
        this.options.refused(this.now());
      } else if (isRateLimited(error)) {
        this.rest(`limit ${(error as MetaError).code}`);
      } else {
        // A personal or private account, a post Meta will not open to this token: the page is read as before.
        log.debug('Meta could not read the post', { status: error instanceof MetaError ? error.status : 0, code: error instanceof MetaError ? error.code : null, subcode: error instanceof MetaError ? error.subcode : null });
      }
      return null;
    }
  }

  private rest(why: string): void {
    this.restUntil = this.now() + REST_MS;
    log.info('Meta’s API rests for an hour', { why });
  }
}

// ——— Trying a token ———

/** What the Administration shows of a token's refusal. */
export function metaProblem(error: unknown): string {
  if (!(error instanceof MetaError) || error.status === 0) return 'Meta unreachable';
  if (isTokenRefused(error)) return 'Token refused by Meta';
  if (needsSecretProof(error)) return 'This app requires an app secret proof: turn off “Require app secret” in its advanced settings';
  if (isRateLimited(error)) return 'Meta limits this app for now: try again in an hour';
  return 'Meta answered with an error';
}

/**
 * Tries a token before it is kept: it opens the Graph API, it reaches an Instagram professional
 * account (a Page's, for a Facebook Login token; its own, for an Instagram Login one), and that
 * account can look another up (itself, here). Says when it expires, when Meta tells.
 */
export async function checkMetaToken(token: string, fetcher: typeof fetch = fetch): Promise<{ readonly ok: true; readonly config: MetaConfig } | Refusal> {
  const host: MetaHost = /^IG/.test(token) ? 'instagram' : 'facebook';
  const failed = (error: unknown): Refusal => refuse(error instanceof MetaError && error.status !== 0 ? 400 : 502, metaProblem(error));
  let igId: string | null = null;
  let igUsername: string | null = null;
  try {
    if (host === 'instagram') {
      const me = await graphGet(host, token, 'me', { fields: 'user_id,username' }, fetcher);
      igId = text(me.data.user_id) ?? (count(me.data.user_id) !== null ? String(me.data.user_id) : null);
      igUsername = text(me.data.username);
    } else {
      await graphGet(host, token, 'me', { fields: 'id' }, fetcher);
      let pages: Json[] = [];
      try {
        pages = list((await graphGet(host, token, 'me/accounts', { fields: 'instagram_business_account{id,username}', limit: '100' }, fetcher)).data);
      } catch (error) {
        if (isTokenRefused(error) || !(error instanceof MetaError) || error.status === 0) throw error;
        // No right to list its Pages: no Instagram account to find through them.
      }
      const account = pages.map(each => each.instagram_business_account).find(isObject);
      if (account) [igId, igUsername] = [text(account.id), text(account.username)];
    }
  } catch (error) {
    return failed(error);
  }
  if (!igId || !igUsername || !USERNAME.test(igUsername)) return refuse(400, 'This token reaches no Instagram professional account: link one to a Facebook Page and give the token that Page');
  try {
    await graphGet(host, token, igId, { fields: `business_discovery.username(${igUsername}){username,media.limit(1){id}}` }, fetcher);
  } catch (error) {
    if (isTokenRefused(error) || needsSecretProof(error) || isRateLimited(error) || !(error instanceof MetaError) || error.status === 0) return failed(error);
    return refuse(400, 'This token cannot look up Instagram accounts: give it instagram_basic and pages_read_engagement');
  }
  let expiresAt: number | null = null;
  if (host === 'facebook') {
    try {
      const debug = await graphGet(host, token, 'debug_token', { input_token: token }, fetcher);
      const seconds = isObject(debug.data.data) ? count(debug.data.data.expires_at) : null;
      expiresAt = seconds ? seconds * 1000 : null;
    } catch {
      // Meta does not say to every token: its expiry stays unknown.
    }
  }
  return { ok: true, config: { token, host, igId, igUsername, expiresAt, refusedAt: null } };
}
