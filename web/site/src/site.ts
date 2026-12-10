/**
 * The website, whole, as files: what `scripts/build-site.mjs` writes beside the script it bundles
 * and the screens, fonts and grain it copies. Pure text from data, so a test can read it.
 */
import { PAPER, SITE_APPS, inks } from './apps';
import { logoFile } from './art';
import { BOOT } from './boot';
import { LOCALES, type Locale } from './copy';
import { SITE_URL } from './links';
import { cardPage, page, type Assets } from './page';
import { styles } from './styles';

export { LOCALES, SITE_APPS, inks };
export type { Assets, Locale };

export const stylesheet = styles;
export const bootScript = (): string => BOOT;
export const pageOf = page;
/** The picture of a shared link, as a page to take (`scripts/site-screens.mjs`), and where it is written. */
export const cardPageOf = cardPage;
export { CARD, TOUCH_ICON, cardFile } from './links';
/** The tab's icon: the sign on the first app's ink, as the page opens with it. */
export const iconFile = (): string => logoFile(inks(SITE_APPS[0]!.seed).tile, PAPER);
export const robots = (): string => `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
const addressOf = (locale: Locale): string => `${SITE_URL}/${locale === 'en' ? '' : `${locale}/`}`;
/** Every page, each naming its other languages, so a search engine shows the one its reader speaks. */
export const sitemap = (): string => {
  const alternates = [...LOCALES.map(each => `<xhtml:link rel="alternate" hreflang="${each}" href="${addressOf(each)}"/>`), `<xhtml:link rel="alternate" hreflang="x-default" href="${addressOf('en')}"/>`].join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${LOCALES.map(locale => `  <url><loc>${addressOf(locale)}</loc>${alternates}</url>`).join('\n')}\n</urlset>\n`;
};
/** Where a page of a language is written. */
export const fileOf = (locale: Locale): string => (locale === 'en' ? 'index.html' : `${locale}/index.html`);
/** What each app wears in its screens: `scripts/site-screens.mjs` takes them in these colours. */
export const looks = (): readonly { readonly id: string; readonly path: string; readonly primary: string; readonly accent: string; readonly ground: string }[] =>
  SITE_APPS.map(app => ({ id: app.id, path: app.path, primary: app.seed, accent: app.accent, ground: app.ground }));
