/**
 * The website's one page, in a language: the opening (the sentence and the suite as a hand of
 * cards), a section per app (its words beside the phone, which stays in place among its pieces),
 * what the suite holds to, how to run it, the close. Plain HTML that reads whole without the script;
 * the script only adds the scenes, the motion and the theme.
 */
import { RELEASES_PAGE, SELF_HOSTING_GUIDE, SUITE_NAME } from '@unlease/core/apps';

import { SITE_APPS, inks, PAPER, type Piece, type PieceWords, type SiteApp } from './apps';
import { FILTERS, glyph, logo, subject, type GlyphName } from './art';
import { COPY, LOCALES, type Copy, type Locale } from './copy';
import { DEMO_URL, REPOSITORY, SITE_URL } from './links';

/** The files a page names, as the build wrote them (paths from the site's root). */
export interface Assets {
  readonly css: string;
  readonly script: string;
  readonly boot: string;
  readonly font: string;
  readonly icon: string;
}

/** What `both` draws beside each point. */
const BOTH: readonly GlyphName[] = ['phone', 'globe', 'cloudOff'];
/** What `holds` draws beside each line, and the app whose ink its tile takes. */
const HOLDS: readonly (readonly [GlyphName, number])[] = [['server', 0], ['cloudOff', 1], ['eyeOff', 2], ['unlock', 5]];

const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const pathOf = (locale: Locale): string => (locale === 'en' ? '' : `${locale}/`);

const icon = (app: SiteApp): string =>
  `<svg class="icon" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="30" fill="${inks(app.seed).tile}"/><path transform="translate(50 52) scale(1.36) translate(-50 -52)" d="${subject(app.mark)}" fill="${PAPER}" fill-rule="evenodd"/></svg>`;
const form = (app: SiteApp, cls: string, filtered: boolean): string => `<svg class="${cls} art-${app.key}" viewBox="0 0 400 400" aria-hidden="true"${filtered ? ' filter="url(#cut)"' : ''}>${app.form}</svg>`;
const piece = (drawn: Piece, words: PieceWords, filtered: boolean): string =>
  `<svg viewBox="0 0 ${drawn.box[0]} ${drawn.box[1]}" aria-hidden="true"${filtered ? ' filter="url(#cut-s)"' : ''}>${drawn.art(words)}</svg>${drawn.live ? `<svg class="live" viewBox="0 0 ${drawn.box[0]} ${drawn.box[1]}" aria-hidden="true">${drawn.live}</svg>` : ''}`;
const letters = (word: string): string => [...word].map(letter => `<span class="l">${letter}</span>`).join('');

function card(app: SiteApp, copy: Copy): string {
  const words = copy.apps[app.id];
  return `<a class="tile art-${app.key}" href="#${app.key}" data-app="${app.key}" data-word="${escape(words.word)}">
  <svg class="tile-bg" aria-hidden="true" filter="url(#cut-s)"><rect class="f" width="100%" height="100%" rx="30"/></svg>
  <span class="tile-art">${form(app, 'form', false)}<span class="piece">${piece(app.pieces[app.cardPiece], { fresh: copy.fresh }, false)}</span></span>
  <span class="who">${icon(app)}${app.name}</span><span class="was">${copy.inPlaceOf(words.insteadShort)}</span>
</a>`;
}

function section(app: SiteApp, copy: Copy, locale: Locale): string {
  const words = copy.apps[app.id];
  return `<section class="app" id="${app.key}" data-scene-of="${app.key}">
  <figure class="app-phone">${form(app, 'form-big', false)}<div class="phone"><div class="screens"><div class="screen shot-${app.key}" role="img" aria-label="${escape(copy.onPhone(app.name))}"></div></div></div></figure>
  <h2 aria-label="${app.name}">${letters(app.name)}</h2>
  <p class="instead">${icon(app)}${copy.inPlaceOf(words.instead)}</p>
  <p class="lead">${words.lead}</p>
  <ul class="points">${words.points.map((text, index) => `<li><span class="chip sheet">${glyph(app.points[index]!)}</span>${text}</li>`).join('')}</ul>
  <a class="btn sheet" href="${DEMO_URL}/${app.path}/?lang=${locale}">${copy.openInDemo(app.name)} ${glyph('arrowRight')}</a>
</section>`;
}

const commands = (copy: Copy): string =>
  `<span class="dim"># ${copy.run.comment}</span>
mkdir unlease &amp;&amp; cd unlease
curl -fsSLO ${REPOSITORY}/releases/latest/download/docker-compose.yml
curl -fsSL -o .env ${REPOSITORY}/releases/latest/download/example.env
sed -i "s/^UNLEASE_TOKEN=.*/UNLEASE_TOKEN=$(openssl rand -hex 32)/" .env
docker compose up -d`;

export function page(locale: Locale, assets: Assets): string {
  const copy = COPY[locale];
  // Every address is relative, so the built site reads from any path, a folder on disk included.
  const up = locale === 'en' ? '' : '../';
  const demo = `${DEMO_URL}/?lang=${locale}`;
  const first = SITE_APPS[0]!;
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(copy.title)}</title>
<meta name="description" content="${escape(copy.description)}">
<link rel="canonical" href="${SITE_URL}/${pathOf(locale)}">
${LOCALES.map(each => `<link rel="alternate" hreflang="${each}" href="${SITE_URL}/${pathOf(each)}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${SITE_URL}/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SUITE_NAME}">
<meta property="og:title" content="${escape(copy.title)}">
<meta property="og:description" content="${escape(copy.description)}">
<meta property="og:url" content="${SITE_URL}/${pathOf(locale)}">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="${up}${assets.icon}" type="image/svg+xml">
<link rel="preload" href="${up}${assets.font}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${up}${assets.css}">
<script src="${up}${assets.boot}"></script>
<script type="module" src="${up}${assets.script}"></script>
</head>
<body data-scene="home">
${FILTERS}
<div class="ground"><i class="flood"></i><svg class="shade" aria-hidden="true" filter="url(#dust-dark)"><rect width="100%" height="100%" fill="url(#fade-shade)"/></svg><svg class="light" aria-hidden="true" filter="url(#dust-light)"><rect width="100%" height="100%" fill="url(#fade-light)"/></svg></div>
<header class="bar">
  <a class="brand" href="#top">${logo()}${SUITE_NAME}</a>
  <nav><a href="#${first.key}">${copy.nav.apps}</a><a href="#holds">${copy.nav.holds}</a><a href="#run">${copy.nav.run}</a><a href="${REPOSITORY}">${copy.nav.source}</a></nav>
  <a class="lang" href="${locale === 'en' ? `${copy.other.locale}/` : '../'}" lang="${copy.other.locale}" hreflang="${copy.other.locale}">${copy.other.name}</a>
  <button class="theme" type="button" aria-label="${escape(copy.theme)}"><span class="sun">${glyph('sun')}</span><span class="moon">${glyph('moon')}</span></button>
  <a class="btn sheet" href="${demo}">${copy.demo}</a>
</header>
<nav class="rail" aria-label="${escape(copy.nav.label)}">${SITE_APPS.map(app => `<a href="#${app.key}" aria-label="${app.name}"></a>`).join('')}</nav>
<main id="top">
<div class="opening" data-scene-of="home">
<section class="hero">
  <h1 aria-label="${escape(copy.hero.whole)}"><span aria-hidden="true">${copy.hero.stop}</span><span class="line" aria-hidden="true">${copy.hero.your} <span class="swap"><svg class="swap-bg" filter="url(#cut-s)"><rect width="100%" height="100%" rx="14"/></svg><span class="words"><span class="word">${copy.hero.data}</span></span></span></span></h1>
  <p class="sub">${copy.hero.sub}</p>
  <div class="actions"><a class="btn sheet" href="${demo}">${copy.demo}</a><a class="more" href="#run">${copy.runIt} ${glyph('arrowRight')}</a></div>
  <nav class="tiles" aria-label="${escape(copy.nav.label)}">${SITE_APPS.map(app => card(app, copy)).join('')}</nav>
</section>
</div>
<div class="apps">
  ${SITE_APPS.map(app => section(app, copy, locale)).join('\n')}
  <div class="stage" aria-hidden="true">
    <div class="scene">
      <div class="clip"><div class="forms">${SITE_APPS.map(app => form(app, `form-big form-${app.key}`, true)).join('')}</div></div>
      ${SITE_APPS.flatMap(app => app.pieces.map((drawn, index) => `<div class="pc pc-${app.key}-${index} art-${app.key} d${drawn.depth}${drawn.front ? ' front' : ''}">${piece(drawn, { fresh: copy.fresh }, true)}</div>`)).join('')}
      <div class="phone"><div class="screens">${SITE_APPS.map(app => `<div class="screen shot-${app.key}" data-app="${app.key}"></div>`).join('')}</div></div>
    </div>
  </div>
</div>
<section class="band both" id="both" data-scene-of="home">
  <div>
    <h2>${copy.both.title}</h2>
    <p class="say">${copy.both.text}</p>
    <ul class="points">${copy.both.points.map((text, index) => `<li><span class="chip sheet ink-${SITE_APPS[index * 2]!.key}">${glyph(BOTH[index]!)}</span>${text}</li>`).join('')}</ul>
  </div>
  <figure class="two" role="img" aria-label="${escape(copy.both.inBrowser(first.name))}">
    <div class="window"><div class="address"><i></i><i></i><i></i><span>${copy.both.address}/${first.path}</span></div><div class="wide"></div></div>
    <div class="phone"><div class="screens"><div class="screen shot-${first.key}"></div></div></div>
  </figure>
</section>
<section class="band" id="holds" data-scene-of="home">
  <h2>${copy.holds.title}</h2>
  <ul class="holds">${copy.holds.items.map(([title, text], index) => `<li><span class="chip sheet ink-${SITE_APPS[HOLDS[index]![1]]!.key}">${glyph(HOLDS[index]![0])}</span><h3>${title}</h3><p>${text}</p></li>`).join('')}</ul>
</section>
<section class="band run" id="run" data-scene-of="home">
  <div>
    <h2>${copy.run.title}</h2>
    <ol class="steps">${copy.run.steps.map(step => `<li>${step}</li>`).join('')}</ol>
    <div class="actions"><a class="btn sheet" href="${SELF_HOSTING_GUIDE}">${copy.run.guide}</a><a class="more" href="${RELEASES_PAGE}">${copy.run.phones} ${glyph('arrowRight')}</a></div>
  </div>
  <div class="slip sheet"><header><span>${copy.run.where}</span><button type="button" data-copy data-copied="${escape(copy.run.copied)}">${copy.run.copy}</button></header><pre>${commands(copy)}</pre></div>
</section>
<section class="band close" id="close" data-scene-of="home">
  ${logo('cut-s')}
  <h2>${copy.close.title}</h2>
  <p>${copy.close.text}</p>
  <div class="actions"><a class="btn sheet" href="${demo}">${copy.demo}</a><a class="more" href="#run">${copy.runIt} ${glyph('arrowRight')}</a></div>
</section>
</main>
<footer class="foot">
  <a class="brand" href="#top">${logo()}${SUITE_NAME}</a>
  <span>${copy.foot.note}</span>
  <nav><a href="${demo}">${copy.foot.demo}</a><a href="${REPOSITORY}">${copy.nav.source}</a><a href="${REPOSITORY}/blob/main/docs/README.md">${copy.foot.docs}</a><a href="${REPOSITORY}/blob/main/CHANGELOG.md">${copy.foot.changelog}</a></nav>
</footer>
</body>
</html>
`;
}
