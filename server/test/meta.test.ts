import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { normalizeUrl } from '@unlease/core/services/url';
import { parsePage } from '../src/reading/html';
import { appUsage, checkMetaToken, facebookTarget, GRAPH_VERSION, instagramAuthor, instagramPost, MetaReader } from '../src/reading/meta';
import type { MetaConfig } from '../src/settings/store';
import { AUTH, analysisOf, claudeMessage, createTestServer, FakeClaude, FakeFetcher, jpeg, linkFields, pendingLink, T0, type TestServer } from './helpers';

const TOKEN = 'EAAG' + 'x'.repeat(180);
const REEL = 'https://www.instagram.com/reel/DAbc123xyz/?igsh=MWQ1ZGUxMzBkMA==';
const MEDIA = 'https://scontent.cdninstagram.com/v/t51/reel-cover.jpg?stp=dst-jpg';
const HTML = { 'content-type': 'text/html; charset=utf-8' };

interface GraphCall {
  readonly path: string;
  readonly params: URLSearchParams;
}

/** Meta's Graph API stood in for: each answer chosen from the path and the parameters asked. */
class FakeGraph {
  readonly calls: GraphCall[] = [];

  constructor(private readonly answer: (call: GraphCall) => { status?: number; body: unknown; headers?: Record<string, string> }) {}

  readonly fetch: typeof fetch = async input => {
    const url = new URL(String(input));
    const call = { path: url.pathname.replace(`/${GRAPH_VERSION}/`, ''), params: url.searchParams };
    this.calls.push(call);
    const { status = 200, body, headers = {} } = this.answer(call);
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  };
}

const refused = { status: 400, body: { error: { message: 'Error validating access token: Session has expired', type: 'OAuthException', code: 190, error_subcode: 463 } } };

function media(shortcode: string, extra: Record<string, unknown> = {}) {
  return {
    id: `1789${shortcode.length}`,
    shortcode,
    caption: `Caption of ${shortcode}`,
    permalink: `https://www.instagram.com/reel/${shortcode}/`,
    timestamp: '2026-11-02T14:30:00+0000',
    media_type: 'VIDEO',
    media_product_type: 'REELS',
    like_count: 1234,
    comments_count: 56,
    view_count: 78_900,
    thumbnail_url: MEDIA,
    ...extra,
  };
}

/** A professional account `bluebottle` whose latest posts are `pages` pages of `media`; the admin's own is `atelier`. */
function graphWith(pages: readonly (readonly ReturnType<typeof media>[])[]): FakeGraph {
  return new FakeGraph(({ path, params }) => {
    if (path === 'me' && params.get('fields') === 'id') return { body: { id: '100200300' } };
    if (path === 'me/accounts') return { body: { data: [{ id: '555', instagram_business_account: { id: '17841400000000001', username: 'atelier' } }] } };
    if (path === 'debug_token') return { body: { data: { is_valid: true, expires_at: 1_800_000_000, scopes: ['instagram_basic'] } } };
    if (path === '17841400000000001') {
      const fields = params.get('fields') ?? '';
      const username = /business_discovery\.username\(([^)]+)\)/.exec(fields)?.[1];
      if (username === 'atelier') return { body: { business_discovery: { username: 'atelier', media: { data: [{ id: '1' }] } } } };
      if (username !== 'bluebottle') return { status: 400, body: { error: { message: 'Invalid user id', code: 110, error_subcode: 2207013 } } };
      const after = /media\.after\(([^)]+)\)/.exec(fields)?.[1];
      const index = after ? Number(after.replace('cursor', '')) : 0;
      const next = index + 1 < pages.length ? { paging: { cursors: { after: `cursor${index + 1}` } } } : {};
      return { body: { business_discovery: { username: 'bluebottle', name: 'Blue Bottle Coffee', followers_count: 512_000, media: { data: pages[index] ?? [], ...next } } } };
    }
    return { status: 400, body: { error: { message: 'Unsupported get request', code: 100 } } };
  });
}

const CONFIG: MetaConfig = { token: TOKEN, host: 'facebook', igId: '17841400000000001', igUsername: 'atelier', expiresAt: null, refusedAt: null };
const signal = new AbortController().signal;

describe('Instagram and Facebook addresses', () => {
  it('finds the shortcode, and the author when the address names them', () => {
    expect(instagramPost('https://www.instagram.com/reel/DAbc123xyz/?igsh=abc')).toEqual({ shortcode: 'DAbc123xyz', username: null });
    expect(instagramPost('https://instagram.com/p/CxYz_-12345/')).toEqual({ shortcode: 'CxYz_-12345', username: null });
    expect(instagramPost('https://www.instagram.com/bluebottle/p/CxYz12345/')).toEqual({ shortcode: 'CxYz12345', username: 'bluebottle' });
    expect(instagramPost('https://www.instagram.com/reels/DAbc123xyz')).toEqual({ shortcode: 'DAbc123xyz', username: null });
    expect(instagramPost('https://m.instagram.com/tv/BAbc12345/')).toEqual({ shortcode: 'BAbc12345', username: null });
    // A share link is not the post: its redirect is. A profile is no post.
    expect(instagramPost('https://www.instagram.com/share/p/BAbc12345/')).toBeNull();
    expect(instagramPost('https://www.instagram.com/bluebottle/')).toBeNull();
    expect(instagramPost('https://www.instagram.com.evil.example/p/CxYz12345/')).toBeNull();
  });

  it('reads the author from the page’s tags', () => {
    const page = (head: string) => parsePage(`<html><head>${head}</head><body></body></html>`, 'https://www.instagram.com/reel/DAbc123xyz/');
    expect(instagramAuthor(page('<meta property="og:url" content="https://www.instagram.com/bluebottle/reel/DAbc123xyz/">'))).toBe('bluebottle');
    expect(instagramAuthor(page('<meta property="og:title" content="Blue Bottle Coffee (@blue.bottle_) • Instagram reel">'))).toBe('blue.bottle_');
    expect(instagramAuthor(page('<meta property="og:description" content="1,234 likes, 56 comments - bluebottle on November 2, 2026: &quot;New beans&quot;">'))).toBe('bluebottle');
    expect(instagramAuthor(page('<title>Instagram</title>'))).toBeNull();
  });

  it('finds what a Facebook address points at by its ids', () => {
    expect(facebookTarget('https://www.facebook.com/permalink.php?story_fbid=1234567890&id=100064000000')).toEqual({ kind: 'post', id: '100064000000_1234567890' });
    expect(facebookTarget('https://www.facebook.com/100064000000/posts/1234567890/')).toEqual({ kind: 'post', id: '100064000000_1234567890' });
    expect(facebookTarget('https://www.facebook.com/bluebottle/posts/1234567890')).toEqual({ kind: 'pagePost', page: 'bluebottle', post: '1234567890' });
    expect(facebookTarget('https://www.facebook.com/bluebottle/videos/987654321012/')).toEqual({ kind: 'video', id: '987654321012' });
    expect(facebookTarget('https://www.facebook.com/reel/987654321012')).toEqual({ kind: 'video', id: '987654321012' });
    expect(facebookTarget('https://www.facebook.com/watch/?v=987654321012')).toEqual({ kind: 'video', id: '987654321012' });
    expect(facebookTarget('https://www.facebook.com/photo/?fbid=5556667778889')).toEqual({ kind: 'photo', id: '5556667778889' });
    // A pfbid is no id the Graph API knows.
    expect(facebookTarget('https://www.facebook.com/bluebottle/posts/pfbid02abcDEF')).toBeNull();
    expect(facebookTarget('https://example.org/watch/?v=987654321012')).toBeNull();
  });

  it('reads how close the app is to its hourly limit', () => {
    expect(appUsage('{"call_count":12,"total_time":95,"total_cputime":3}')).toBe(95);
    expect(appUsage(null)).toBe(0);
    expect(appUsage('nonsense')).toBe(0);
  });
});

describe('a token tried before it is kept', () => {
  it('finds the Instagram account it reads through and when it expires', async () => {
    const graph = graphWith([]);
    const found = await checkMetaToken(TOKEN, graph.fetch);
    expect(found).toEqual({ ok: true, config: { ...CONFIG, expiresAt: 1_800_000_000_000 } });
    // The token goes as `access_token`, to Meta's host only.
    expect(graph.calls.every(call => call.params.get('access_token') === TOKEN)).toBe(true);
  });

  it('says when Meta refuses it, reaches no Instagram account, or cannot be reached', async () => {
    expect(await checkMetaToken(TOKEN, new FakeGraph(() => refused).fetch)).toEqual({ ok: false, status: 400, error: 'Token refused by Meta' });
    const noAccount = new FakeGraph(({ path }) => (path === 'me/accounts' ? { body: { data: [{ id: '555' }] } } : { body: { id: '1' } }));
    expect(await checkMetaToken(TOKEN, noAccount.fetch)).toMatchObject({ ok: false, status: 400, error: expect.stringContaining('reaches no Instagram professional account') });
    expect(await checkMetaToken(TOKEN, () => Promise.reject(new TypeError('fetch failed')))).toEqual({ ok: false, status: 502, error: 'Meta unreachable' });
  });

  it('asks an Instagram Login token on Instagram’s own host', async () => {
    const hosts: string[] = [];
    const fetcher: typeof fetch = async input => {
      const url = new URL(String(input));
      hosts.push(url.host);
      const body = url.pathname.endsWith('/me') ? { user_id: '17841400000000001', username: 'atelier', id: '999' } : { business_discovery: { username: 'atelier', media: { data: [] } } };
      return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
    };
    const found = await checkMetaToken('IGAA' + 'y'.repeat(150), fetcher);
    expect(found).toMatchObject({ ok: true, config: { host: 'instagram', igId: '17841400000000001', igUsername: 'atelier', expiresAt: null } });
    expect(new Set(hosts)).toEqual(new Set(['graph.instagram.com']));
  });
});

describe('a post read through the token', () => {
  const input = (page: string | null = null) => ({ url: REEL, finalUrl: REEL, page: page ? parsePage(page, REEL) : null });
  const authored = '<html><head><meta property="og:url" content="https://www.instagram.com/bluebottle/reel/DAbc123xyz/"></head></html>';

  it('finds a reel among its account’s latest posts, a page at a time', async () => {
    const graph = graphWith([[media('Other00001'), media('Other00002')], [media('DAbc123xyz', { alt_text: 'Latte art in a blue cup' })]]);
    const reader = new MetaReader({ config: () => CONFIG, refused: () => {}, fetcher: graph.fetch });
    const post = await reader.read(input(authored), signal);
    expect(post).toMatchObject({
      network: 'Instagram',
      author: 'bluebottle',
      authorName: 'Blue Bottle Coffee',
      followers: 512_000,
      text: 'Caption of DAbc123xyz',
      altText: 'Latte art in a blue cup',
      kind: 'reel',
      likes: 1234,
      views: 78_900,
      images: [MEDIA],
    });
    expect(graph.calls.map(call => call.path)).toEqual(['17841400000000001', '17841400000000001']);
  });

  it('keeps a carousel’s pictures, each once', async () => {
    const carousel = media('DAbc123xyz', {
      media_type: 'CAROUSEL_ALBUM',
      media_product_type: 'FEED',
      media_url: 'https://cdn.example/1.jpg',
      children: { data: [{ media_type: 'IMAGE', media_url: 'https://cdn.example/1.jpg' }, { media_type: 'VIDEO', thumbnail_url: 'https://cdn.example/2.jpg' }] },
    });
    const reader = new MetaReader({ config: () => CONFIG, refused: () => {}, fetcher: graphWith([[carousel]]).fetch });
    expect(await reader.read(input(authored), signal)).toMatchObject({ kind: 'carousel of 2', images: ['https://cdn.example/1.jpg', 'https://cdn.example/2.jpg'] });
  });

  it('asks nothing without the author, without a token, or for another site', async () => {
    const graph = graphWith([[media('DAbc123xyz')]]);
    const reader = new MetaReader({ config: () => CONFIG, refused: () => {}, fetcher: graph.fetch });
    expect(await reader.read(input(), signal)).toBeNull();
    expect(await reader.read({ url: 'https://shop.example/p/DAbc123xyz', finalUrl: 'https://shop.example/p/DAbc123xyz', page: null }, signal)).toBeNull();
    expect(await new MetaReader({ config: () => null, refused: () => {}, fetcher: graph.fetch }).read(input(authored), signal)).toBeNull();
    expect(graph.calls).toHaveLength(0);
  });

  it('marks a refused token, and rests an hour at the rate limit', async () => {
    let refusedAt: number | null = null;
    const reader = new MetaReader({ config: () => CONFIG, refused: at => (refusedAt = at), fetcher: new FakeGraph(() => refused).fetch, now: () => T0 });
    expect(await reader.read(input(authored), signal)).toBeNull();
    expect(refusedAt).toBe(T0);

    let time = T0;
    const limited = new FakeGraph(() => ({ status: 400, body: { error: { message: 'Application request limit reached', code: 4 } } }));
    const resting = new MetaReader({ config: () => CONFIG, refused: () => {}, fetcher: limited.fetch, now: () => time });
    await resting.read(input(authored), signal);
    await resting.read(input(authored), signal);
    expect(limited.calls).toHaveLength(1);
    time += 3_600_001;
    await resting.read(input(authored), signal);
    expect(limited.calls).toHaveLength(2);
  });

  it('asks again with the plainest fields when Meta refuses a newer one', async () => {
    const graph = new FakeGraph(({ params }) =>
      (params.get('fields') ?? '').includes('view_count')
        ? { status: 400, body: { error: { message: '(#100) Tried accessing nonexisting field (view_count)', code: 100 } } }
        : { body: { business_discovery: { username: 'bluebottle', media: { data: [media('DAbc123xyz', { view_count: undefined })] } } } },
    );
    const reader = new MetaReader({ config: () => CONFIG, refused: () => {}, fetcher: graph.fetch });
    expect(await reader.read(input(authored), signal)).toMatchObject({ text: 'Caption of DAbc123xyz', views: null });
    expect(graph.calls).toHaveLength(2);
  });

  it('reads a Facebook video the token may open', async () => {
    const graph = new FakeGraph(({ path }) =>
      path === '987654321012' ? { body: { title: 'Roasting day', description: 'How we roast', created_time: '2026-10-01T09:00:00+0000', picture: 'https://cdn.example/v.jpg', permalink_url: '/bluebottle/videos/987654321012/', from: { name: 'Blue Bottle' } } } : refused,
    );
    const reader = new MetaReader({ config: () => CONFIG, refused: () => {}, fetcher: graph.fetch });
    const url = 'https://www.facebook.com/bluebottle/videos/987654321012/';
    expect(await reader.read({ url, finalUrl: url, page: null }, signal)).toMatchObject({ network: 'Facebook', kind: 'video', title: 'Roasting day', text: 'How we roast', author: 'Blue Bottle', images: ['https://cdn.example/v.jpg'] });
  });
});

describe('the token in the Administration', () => {
  let server: TestServer;
  let graph: FakeGraph;
  beforeEach(() => {
    graph = graphWith([[media('DAbc123xyz')]]);
    server = createTestServer({ metaFetch: graph.fetch });
  });
  afterEach(() => server.close());

  const put = (body: unknown) => server.app.request('/api/settings', { method: 'PUT', headers: { ...AUTH, 'content-type': 'application/json' }, body: JSON.stringify(body) });

  it('is tried, then shown by its last characters, its account and its expiry', async () => {
    const response = await put({ meta: { token: TOKEN } });
    expect(response.status).toBe(200);
    const view = (await response.json()) as { meta: unknown };
    expect(view.meta).toEqual({ tokenHint: `…${TOKEN.slice(-4)}`, instagram: 'atelier', expiresAt: 1_800_000_000_000, refusedAt: null });
    expect(JSON.stringify(view)).not.toContain(TOKEN);
    expect(server.settings.meta()).toMatchObject({ token: TOKEN, igId: '17841400000000001' });

    expect((await put({ meta: { token: 'short' } })).status).toBe(400);
    expect(((await (await put({ meta: null })).json()) as { meta: unknown }).meta).toEqual({ tokenHint: null, instagram: null, expiresAt: null, refusedAt: null });
    expect(server.settings.meta()).toBeNull();
  });

  it('keeps nothing Meta refuses', async () => {
    server.close();
    server = createTestServer({ metaFetch: new FakeGraph(() => refused).fetch });
    const response = await put({ meta: { token: TOKEN } });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Token refused by Meta' });
    expect(server.settings.meta()).toBeNull();
  });

  it('a refused token is said so until a new one comes', async () => {
    await put({ meta: { token: TOKEN } });
    server.settings.markMetaRefused(T0);
    expect(server.settings.view().meta.refusedAt).toBe(T0);
    await put({ meta: { token: `${TOKEN}z` } });
    expect(server.settings.view().meta.refusedAt).toBeNull();
  });
});

describe('an Instagram reel saved in a collection', () => {
  let server: TestServer;
  beforeEach(() => {
    server = createTestServer();
  });
  afterEach(() => server.close());

  it('is read with its whole caption, its counts and its cover, though its page is a wall', async () => {
    const wall = '<html><head><title>Instagram</title><meta property="og:url" content="https://www.instagram.com/bluebottle/reel/DAbc123xyz/"></head><body>Log in to see more</body></html>';
    const fetcher = new FakeFetcher({ [normalizeUrl(REEL)]: { headers: HTML, body: wall }, [MEDIA]: { headers: { 'content-type': 'image/jpeg' }, body: await jpeg(720, 1280) } });
    const graph = graphWith([[media('DAbc123xyz', { caption: 'Our new single origin from Huila: notes of cherry and cacao. #coffee' })]]);
    const social = new MetaReader({ config: () => CONFIG, refused: () => {}, fetcher: graph.fetch });
    const claude = new FakeClaude().reply(
      claudeMessage({ title: 'Single origin Huila', site: 'Instagram', kind: 'video', summary: 'Un café de Huila aux notes de cerise et de cacao.', price: null, attributes: [], imageIndex: 0, listId: null, pageRead: true }),
    );
    const { queue } = analysisOf(server, { fetcher, claude, social });
    server.sync.push([pendingLink('l1', REEL, T0 - 1000)]);
    await queue.idle();

    const sent = claude.userText();
    expect(sent).toContain('Instagram post, read through Instagram\'s official API (a reel):');
    expect(sent).toContain('- Author: @bluebottle (Blue Bottle Coffee), 512000 followers');
    expect(sent).toContain('Our new single origin from Huila: notes of cherry and cacao. #coffee');
    expect(sent).toContain(`[0] ${MEDIA} (Instagram API media)`);
    // Readable through the API: Claude does not fetch the wall again.
    expect(claude.requests[0]).not.toHaveProperty('tools');
    expect(linkFields(server, 'l1')).toMatchObject({ status: 'ready', siteName: 'Instagram', imageUrl: MEDIA });
  });
});
