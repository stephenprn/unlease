/**
 * The website's one page, in a language: the opening (the sentence and the suite as a hand of
 * cards), a section per app (its words beside the phone, which stays in place among its pieces),
 * what the suite holds to, how to run it, the questions asked before, the close. Plain HTML that reads whole without the script;
 * the script only adds the scenes, the motion and the theme.
 */
import { RELEASES_PAGE, SELF_HOSTING_GUIDE, SUITE_NAME } from '@unlease/core/apps';

import { SITE_APPS, inks, PAPER, type Piece, type PieceWords, type SiteApp } from './apps';
import { glyph, logo, subject, type GlyphName } from './art';
import { COPY, LOCALES, type Copy, type Locale } from './copy';
import { version } from '../../package.json';

import { AUTHOR, CARD, CHANGELOG_URL, DEMO_URL, DOCS_URL, LICENSE_URL, PRIVACY_URL, REPOSITORY, SITE_URL, TOUCH_ICON, cardFile } from './links';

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
/** What `together` draws beside each point. */
const TOGETHER: readonly GlyphName[] = ['key', 'people', 'calendar'];
/** The ink each of the household's three people is drawn in: Carnet's, Contacts', Tasks'. */
const PEOPLE_INKS = (['notes', 'contacts', 'tasks'] as const).map(id => SITE_APPS.find(app => app.id === id)!.key);
/** What `holds` draws beside each line, and the app whose ink its tile takes. */
const HOLDS: readonly (readonly [GlyphName, number])[] = [['server', 0], ['cloudOff', 1], ['eyeOff', 2], ['unlock', 5]];

const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const pathOf = (locale: Locale): string => (locale === 'en' ? '' : `${locale}/`);
/** The page's own address, whole. */
const urlOf = (locale: Locale): string => `${SITE_URL}/${pathOf(locale)}`;
/** How Open Graph names a language. */
const OG_LOCALES: Readonly<Record<Locale, string>> = { en: 'en_GB', fr: 'fr_FR' };
/** The ground the bar paints at rest, by day and at night: the browser's own chrome takes it. */
const THEME_COLORS = { light: '#F4F0E2', dark: '#292725' } as const;

const icon = (app: SiteApp): string =>
  `<svg class="icon" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="30" fill="${inks(app.seed).tile}"/><path transform="translate(50 52) scale(1.36) translate(-50 -52)" d="${subject(app.mark)}" fill="${PAPER}" fill-rule="evenodd"/></svg>`;
const form = (app: SiteApp, cls: string): string => `<svg class="${cls} art-${app.key}" viewBox="0 0 400 400" aria-hidden="true">${app.form}</svg>`;
const piece = (drawn: Piece, words: PieceWords): string =>
  `<svg viewBox="0 0 ${drawn.box[0]} ${drawn.box[1]}" aria-hidden="true">${drawn.art(words)}</svg>${drawn.live ? `<svg class="live" viewBox="0 0 ${drawn.box[0]} ${drawn.box[1]}" aria-hidden="true">${drawn.live}</svg>` : ''}`;
const letters = (word: string): string => [...word].map(letter => `<span class="l">${letter}</span>`).join('');

function card(app: SiteApp, copy: Copy): string {
  const words = copy.apps[app.id];
  return `<a class="tile art-${app.key}" href="#${app.key}" data-app="${app.key}" data-word="${escape(words.word)}">
  <span class="tile-art">${form(app, 'form')}<span class="piece">${piece(app.pieces[app.cardPiece], { fresh: copy.fresh })}</span></span>
  <span class="who">${icon(app)}${app.name}</span><span class="was">${copy.inPlaceOf(words.insteadShort)}</span>
</a>`;
}

function section(app: SiteApp, copy: Copy, locale: Locale): string {
  const words = copy.apps[app.id];
  return `<section class="app" id="${app.key}" data-scene-of="${app.key}">
  <figure class="app-phone">${form(app, 'form-big')}<div class="phone"><div class="screens"><div class="screen shot-${app.key}" role="img" aria-label="${escape(copy.onPhone(app.name))}"></div></div></div></figure>
  <h2 aria-label="${app.name}">${letters(app.name)}</h2>
  <p class="instead">${icon(app)}${copy.inPlaceOf(words.instead)}</p>
  <p class="lead">${words.lead}</p>
  <ul class="points">${words.points.map((text, index) => `<li><span class="chip sheet">${glyph(app.points[index]!)}</span>${text}</li>`).join('')}</ul>
  <a class="btn sheet" href="${DEMO_URL}/${app.path}/?lang=${locale}">${copy.openInDemo(app.name)} ${glyph('arrowRight')}</a>
</section>`;
}

/**
 * The household, drawn in the site's paper rather than taken from a screen: the faces a server shows
 * at sign-in, a list one person shares with another (their two faces on it), and the other one's week
 * where the first is only « Busy ».
 */
function together(copy: Copy): string {
  const words = copy.together;
  const face = (index: number, cls = 'face'): string => `<span class="${cls} sheet ink-${PEOPLE_INKS[index]}">${[...words.people[index]!][0]}</span>`;
  return `<section class="band together" id="together" data-scene-of="home">
  <div>
    <h2>${words.title}</h2>
    <p class="say">${words.text}</p>
    <ul class="points">${words.points.map((text, index) => `<li><span class="chip sheet ink-${PEOPLE_INKS[index]}">${glyph(TOGETHER[index]!)}</span>${text}</li>`).join('')}</ul>
  </div>
  <figure class="household" role="img" aria-label="${escape(words.label)}">
    <div class="who sheet" aria-hidden="true"><p>${words.who}</p><div class="faces">${words.people.map((name, index) => `<span class="person">${face(index)}<span>${name}</span></span>`).join('')}</div></div>
    <div class="shared sheet" aria-hidden="true">
      <header><h3>${words.list}</h3><span class="stack">${face(0, 'mini')}${face(1, 'mini')}</span></header>
      <ul>${words.items.map((item, index) => `<li${index === 0 ? ' class="done"' : ''}><span class="box">${index === 0 ? glyph('check') : ''}</span>${item}</li>`).join('')}</ul>
      <p class="by">${glyph('people')}${words.shared}</p>
    </div>
    <div class="busy sheet" aria-hidden="true">${face(0, 'mini')}<span class="slot">${words.busy}</span><span class="slot later">${words.busy}</span></div>
  </figure>
</section>`;
}

const appOf = (id: string): SiteApp => SITE_APPS.find(app => app.id === id)!;
/** A chip naming another app's record inside a drawing: its ink, and what it is. */
const ref = (id: string, mark: string, text: string): string => `<span class="ref ink-${appOf(id).key}">${mark}${text}</span>`;

/**
 * How the apps show one another's data, as three sheets laid down along a thread: a note in Carnet
 * naming an event and a person, the day in Agenda where a birthday and a task have landed beside
 * that event, and Clock's alarm ringing with the day. Drawn in the site's paper, every word said
 * whole in its label.
 */
function linked(copy: Copy): string {
  const words = copy.linked;
  const body = escape(words.note.body)
    .replace('{event}', ref('calendar', glyph('calendar'), words.note.event))
    .replace('{person}', ref('contacts', '<b>@</b>', words.note.person));
  const caption = (id: string, index: number): string => `<p class="cap">${icon(appOf(id))}<span>${words.captions[index]}</span></p>`;
  return `<section class="band linked" id="linked" data-scene-of="home">
  <h2>${words.title}</h2>
  <p class="say">${words.text}</p>
  <figure class="thread" role="img" aria-label="${escape(words.label)}">
    <svg class="string" viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true"><path d="M60 70C200 6 300 120 500 62S800 10 940 70"/></svg>
    <div class="step" aria-hidden="true"><div class="sheet note"><h3>${words.note.title}</h3><p>${body}</p></div>${caption('notes', 0)}</div>
    <div class="step" aria-hidden="true"><div class="sheet day"><h3>${words.day.title}</h3><ul>
      <li>${glyph('cake')}<span>${words.day.birthday}</span>${icon(appOf('contacts'))}</li>
      <li><span class="box"></span><span>${words.day.task}</span>${icon(appOf('tasks'))}</li>
      <li class="event ink-${appOf('calendar').key}"><b>${words.day.time}</b><span>${words.note.event}</span></li>
    </ul></div>${caption('calendar', 1)}</div>
    <div class="step" aria-hidden="true"><div class="sheet ring"><p class="at">07:30</p><p class="when">${words.ring.day}<span>${glyph('sun')}${words.ring.weather}</span></p><p class="today">${glyph('calendar')}${words.ring.today}</p></div>${caption('clock', 2)}</div>
  </figure>
</section>`;
}

/** What each app takes from Google when one moves in: the source, the file it gives, the app it goes to. */
const moveIn = (copy: Copy): string => `<section class="band move" id="move" data-scene-of="home">
  <div>
    <h2>${copy.moveIn.title}</h2>
    <p class="say">${copy.moveIn.text}</p>
  </div>
  <ul class="moves">${copy.moveIn.from
    .map(([source, file, id]) => {
      const app = appOf(id);
      return `<li><span class="src"><b>${source}</b><span>${file}</span></span><span class="way" aria-hidden="true">${glyph('arrowRight')}</span><a class="to" href="#${app.key}">${icon(app)}${app.name}</a></li>`;
    })
    .join('')}</ul>
</section>`;

const commands = (copy: Copy): string =>
  `<span class="dim"># ${copy.run.comment}</span>
mkdir unlease &amp;&amp; cd unlease
get=${REPOSITORY}/releases/latest/download
curl -fsSLO $get/docker-compose.yml
curl -fsSL -o .env $get/example.env
sed -i "s/^UNLEASE_TOKEN=.*/UNLEASE_TOKEN=$(openssl rand -hex 32)/" .env
docker compose up -d`;

/**
 * What the page tells search engines, as JSON-LD: the site, the suite as free software for Android
 * and the web, the person who makes it, and the questions answered on the page. A data block, never
 * run, so the policy that refuses inline scripts leaves it alone.
 */
export function structuredData(locale: Locale): string {
  const copy = COPY[locale];
  const person = `${AUTHOR.url}/#person`;
  const software = `${SITE_URL}/#software`;
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, url: `${SITE_URL}/`, name: SUITE_NAME, inLanguage: LOCALES, publisher: { '@id': person }, about: { '@id': software } },
      { '@type': 'WebPage', '@id': `${urlOf(locale)}#page`, url: urlOf(locale), name: copy.title, description: copy.description, inLanguage: locale, isPartOf: { '@id': `${SITE_URL}/#website` }, about: { '@id': software }, author: { '@id': person }, primaryImageOfPage: `${SITE_URL}/${cardFile(locale)}` },
      { '@type': 'Person', '@id': person, name: AUTHOR.name, url: AUTHOR.url, sameAs: [AUTHOR.github] },
      {
        '@type': 'SoftwareApplication',
        '@id': software,
        name: SUITE_NAME,
        url: `${SITE_URL}/`,
        description: copy.description,
        applicationCategory: 'BusinessApplication',
        applicationSubCategory: 'Productivity',
        operatingSystem: 'Android, Web, Linux (Docker)',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
        license: LICENSE_URL,
        downloadUrl: RELEASES_PAGE,
        installUrl: SELF_HOSTING_GUIDE,
        image: `${SITE_URL}/${cardFile(locale)}`,
        author: { '@id': person },
        sameAs: [REPOSITORY],
        featureList: SITE_APPS.map(app => `${app.name}: ${copy.inPlaceOf(copy.apps[app.id].instead)}`),
      },
      { '@type': 'FAQPage', '@id': `${urlOf(locale)}#faq`, inLanguage: locale, mainEntity: copy.faq.items.map(([question, answer]) => ({ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer } })) },
    ],
  };
  // `<` written out as an escape, so no text in it can close the block.
  return JSON.stringify(graph).replaceAll('<', '\\u003c');
}

const foot = (copy: Copy, demo: string, locale: Locale, up: string): string => `<footer class="foot">
  <div class="foot-top">
    <div class="foot-brand"><a class="brand" href="#top">${logo()}${SUITE_NAME}</a><p>${copy.foot.tagline}</p></div>
    <nav class="foot-apps" aria-label="${escape(copy.foot.apps)}"><p>${copy.foot.apps}</p>${SITE_APPS.map(app => `<a href="#${app.key}">${app.name}</a>`).join('')}</nav>
    <nav aria-label="${escape(copy.foot.try)}"><p>${copy.foot.try}</p><a href="${demo}">${copy.foot.demo}</a><a href="${RELEASES_PAGE}">${copy.foot.phones}</a><a href="${CHANGELOG_URL}">${copy.foot.changelog}</a></nav>
    <nav aria-label="${escape(copy.foot.host)}"><p>${copy.foot.host}</p><a href="${SELF_HOSTING_GUIDE}">${copy.foot.guide}</a><a href="${DOCS_URL}">${copy.foot.docs}</a><a href="${PRIVACY_URL}">${copy.foot.privacy}</a><a href="${REPOSITORY}">${copy.nav.source}</a></nav>
  </div>
  <div class="foot-end">
    <p>${copy.foot.note}</p>
    <a class="version" href="${CHANGELOG_URL}">${copy.foot.version(version)}</a>
    <p>${copy.foot.made.replace('{name}', `<a class="author" href="${AUTHOR.url}" rel="author">${AUTHOR.name}</a>`)}</p>
    <a class="lang" href="${locale === 'en' ? `${copy.other.locale}/` : up}" lang="${copy.other.locale}" hreflang="${copy.other.locale}">${copy.other.name}</a>
  </div>
</footer>`;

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
<meta name="author" content="${AUTHOR.name}">
<link rel="author" href="${AUTHOR.url}">
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="${urlOf(locale)}">
${LOCALES.map(each => `<link rel="alternate" hreflang="${each}" href="${urlOf(each)}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${SITE_URL}/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SUITE_NAME}">
<meta property="og:title" content="${escape(copy.title)}">
<meta property="og:description" content="${escape(copy.description)}">
<meta property="og:url" content="${urlOf(locale)}">
<meta property="og:locale" content="${OG_LOCALES[locale]}">
${LOCALES.filter(each => each !== locale).map(each => `<meta property="og:locale:alternate" content="${OG_LOCALES[each]}">`).join('\n')}
<meta property="og:image" content="${SITE_URL}/${cardFile(locale)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="${CARD.width}">
<meta property="og:image:height" content="${CARD.height}">
<meta property="og:image:alt" content="${escape(copy.card.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escape(copy.title)}">
<meta name="twitter:description" content="${escape(copy.description)}">
<meta name="twitter:image" content="${SITE_URL}/${cardFile(locale)}">
<meta name="twitter:image:alt" content="${escape(copy.card.alt)}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="${THEME_COLORS.light}">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="${THEME_COLORS.dark}">
<link rel="icon" href="${up}${assets.icon}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${up}${TOUCH_ICON}">
<link rel="preload" href="${up}${assets.font}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${up}${assets.css}">
<script src="${up}${assets.boot}"></script>
<script type="module" src="${up}${assets.script}"></script>
<script type="application/ld+json">${structuredData(locale)}</script>
</head>
<body data-scene="home">
<a class="skip" href="#top">${copy.skip}</a>
<div class="ground" aria-hidden="true"><i class="home"></i><i class="tex"><i class="shade"></i><i class="light"></i></i></div>
<header class="bar">
  <a class="brand" href="#top">${logo()}${SUITE_NAME}</a>
  <nav aria-label="${escape(SUITE_NAME)}"><a href="#${first.key}">${copy.nav.apps}</a><a href="#holds">${copy.nav.holds}</a><a href="#run">${copy.nav.run}</a><a href="#faq">${copy.nav.faq}</a><a href="${REPOSITORY}">${copy.nav.source}</a></nav>
  <a class="lang" href="${locale === 'en' ? `${copy.other.locale}/` : '../'}" lang="${copy.other.locale}" hreflang="${copy.other.locale}">${copy.other.name}</a>
  <button class="theme" type="button" aria-label="${escape(copy.theme)}"><span class="sun">${glyph('sun')}</span><span class="moon">${glyph('moon')}</span></button>
  <a class="btn sheet" href="${demo}"><span class="long">${copy.demo}</span><span class="short">${copy.demoShort}</span></a>
</header>
<nav class="rail" aria-label="${escape(copy.nav.rail)}">${SITE_APPS.map(app => `<a href="#${app.key}" aria-label="${app.name}"></a>`).join('')}</nav>
<main id="top">
<section class="hero" data-scene-of="home">
  <h1 aria-label="${escape(copy.hero.whole)}"><span aria-hidden="true">${copy.hero.stop}</span><span class="line" aria-hidden="true">${copy.hero.your} <span class="swap"><span class="words"><span class="word">${copy.hero.data}</span></span></span></span></h1>
  <p class="sub">${copy.hero.sub}</p>
  <div class="actions"><a class="btn sheet" href="${demo}">${copy.demo}</a><a class="more" href="#run">${copy.runIt} ${glyph('arrowRight')}</a></div>
  <ul class="facts">${copy.hero.facts.map(fact => `<li>${glyph('check')}${fact}</li>`).join('')}</ul>
  <nav class="tiles" aria-label="${escape(copy.nav.label)}">${SITE_APPS.map(app => card(app, copy)).join('')}</nav>
</section>
<div class="apps">
  ${SITE_APPS.map(app => section(app, copy, locale)).join('\n')}
  <div class="stage" aria-hidden="true">
    <div class="scene">
      <div class="clip"><div class="forms">${SITE_APPS.map(app => form(app, `form-big form-${app.key}`)).join('')}</div></div>
      ${SITE_APPS.flatMap(app => app.pieces.map((drawn, index) => `<div class="pc pc-${app.key}-${index} art-${app.key} d${drawn.depth}${drawn.front ? ' front' : ''}">${piece(drawn, { fresh: copy.fresh })}</div>`)).join('')}
      <div class="phone"><div class="screens">${SITE_APPS.map(app => `<div class="screen shot-${app.key}" data-app="${app.key}"></div>`).join('')}</div></div>
    </div>
  </div>
</div>
${linked(copy)}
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
${together(copy)}
<section class="band" id="holds" data-scene-of="home">
  <h2>${copy.holds.title}</h2>
  <ul class="holds">${copy.holds.items.map(([title, text], index) => `<li><span class="chip sheet ink-${SITE_APPS[HOLDS[index]![1]]!.key}">${glyph(HOLDS[index]![0])}</span><h3>${title}</h3><p>${text}</p></li>`).join('')}</ul>
</section>
${moveIn(copy)}
<section class="band run" id="run" data-scene-of="home">
  <div>
    <h2>${copy.run.title}</h2>
    <ol class="steps">${copy.run.steps.map(step => `<li>${step}</li>`).join('')}</ol>
    <div class="actions"><a class="btn sheet" href="${SELF_HOSTING_GUIDE}">${copy.run.guide}</a><a class="more" href="${RELEASES_PAGE}">${copy.run.phones} ${glyph('arrowRight')}</a></div>
  </div>
  <div class="slip sheet"><header><span>${copy.run.where}</span><button type="button" data-copy data-copied="${escape(copy.run.copied)}" data-failed="${escape(copy.run.copyFailed)}">${glyph('copy')}<span>${copy.run.copy}</span></button></header><pre tabindex="0" aria-label="${escape(copy.run.commands)}">${commands(copy)}</pre><p class="said" role="status"></p></div>
</section>
<section class="band faq" id="faq" data-scene-of="home">
  <div>
    <h2>${copy.faq.title}</h2>
    <p class="say">${copy.faq.text}</p>
    <a class="more" href="${SELF_HOSTING_GUIDE}">${copy.run.guide} ${glyph('arrowRight')}</a>
  </div>
  <div class="questions">${copy.faq.items.map(([question, answer]) => `<details><summary><h3>${question}</h3><span class="turn">${glyph('plus')}</span></summary><p>${answer}</p></details>`).join('')}</div>
</section>
<section class="band close" id="close" data-scene-of="home">
  ${logo()}
  <h2>${copy.close.title}</h2>
  <p>${copy.close.text}</p>
  <div class="actions"><a class="btn sheet" href="${demo}">${copy.demo}</a><a class="more" href="#run">${copy.runIt} ${glyph('arrowRight')}</a></div>
</section>
</main>
${foot(copy, demo, locale, up)}
</body>
</html>
`;
}

/**
 * The picture a shared link shows (`CARD` wide, light): the opening's sentence and its hand of cards,
 * without the bar or the buttons. `scripts/site-screens.mjs` takes it, with the page's stylesheet.
 */
const CARD_STYLE = `
.og{width:${CARD.width}px;height:${CARD.height}px;overflow:hidden}
.og *,.og *::before{animation:none!important;transition:none!important}
.og .hero{min-height:0;height:${CARD.height}px;padding:44px 64px 0}
.og .brand{align-self:center;font-size:26px}.og .logo{width:44px;height:44px}
.og h1{margin-top:26px;font-size:96px}
.og .sub{margin-top:20px;font-size:25px}
.og .tiles{--w:192px;margin-top:auto;padding-top:0;transform:translateY(22px)}`;

export function cardPage(locale: Locale, css: string): string {
  const copy = COPY[locale];
  return `<!doctype html>
<html lang="${locale}" data-theme="light">
<head><meta charset="utf-8"><style>${css}${CARD_STYLE}</style></head>
<body class="og" data-scene="home">
<div class="ground" aria-hidden="true"><i class="home"></i><i class="tex"><i class="shade"></i><i class="light"></i></i></div>
<section class="hero">
  <p class="brand">${logo()}${SUITE_NAME}</p>
  <h1><span>${copy.hero.stop}</span><span class="line">${copy.hero.your} <span class="swap"><span class="words"><span class="word">${copy.hero.data}</span></span></span></span></h1>
  <p class="sub">${copy.hero.sub}</p>
  <div class="tiles">${SITE_APPS.map(app => card(app, copy)).join('')}</div>
</section>
</body>
</html>
`;
}
