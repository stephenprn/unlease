import { describe, expect, it } from 'vitest';

import { COPY, LOCALES } from '../src/copy';
import { AUTHOR, SITE_URL, cardFile } from '../src/links';
import { structuredData } from '../src/page';
import { SITE_APPS, bootScript, fileOf, iconFile, looks, pageOf, sitemap, stylesheet, type Assets } from '../src/site';

const ASSETS: Assets = { css: 'assets/site.css', script: 'assets/site.js', boot: 'assets/boot.js', font: 'assets/signika.woff2', icon: 'favicon.svg' };
const SCREENS = Object.keys(import.meta.glob('../public/screens/*.webp')).map(file => file.slice(file.lastIndexOf('/') + 1));
const PUBLIC = Object.keys(import.meta.glob('../public/*.{jpg,png}')).map(file => file.slice(file.lastIndexOf('/') + 1));

describe('the website', () => {
  it('shows every ready app of the suite, in each language', () => {
    for (const locale of LOCALES) {
      const html = pageOf(locale, ASSETS);
      expect(html).toContain(`<html lang="${locale}">`);
      for (const app of SITE_APPS) {
        expect(html).toContain(`id="${app.key}"`);
        expect(html).toContain(`href="#${app.key}"`);
        expect(html).toContain(COPY[locale].apps[app.id].lead);
        expect(html).toContain(`/${app.path}/?lang=${locale}`);
      }
      expect(html).not.toMatch(/undefined|\[object Object\]|NaN/);
    }
  });

  it('sets nothing inline, so its policy can refuse every inline script and style', () => {
    for (const locale of LOCALES) {
      const html = pageOf(locale, ASSETS);
      expect(html).not.toMatch(/\sstyle="/);
      expect(html).not.toMatch(/<style/);
      expect(html).not.toMatch(/\son[a-z]+="/);
      // Every script is a file of the site's own; the one inline block is data, which no policy runs.
      for (const [, attributes, body] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
        if (attributes === ' type="application/ld+json"') continue;
        expect(attributes).toMatch(/\ssrc="(\.\.\/)?assets\//);
        expect(body).toBe('');
      }
    }
  });

  it('draws without a filter, which a phone would draw again on every frame', () => {
    for (const locale of LOCALES) {
      const html = pageOf(locale, ASSETS);
      expect(html).not.toMatch(/<filter|\sfilter="|url\(#/);
    }
    expect(stylesheet()).not.toMatch(/url\(#|[{;]filter:(?!none)|background-attachment|@property/);
  });

  it('has a screen for every app, theme and language its stylesheet shows', () => {
    const shown = [...stylesheet().matchAll(/url\(\.\.\/screens\/([^)]+)\)/g)].map(match => match[1]!);
    // Each app on a phone, and the first one at a desk.
    expect(shown).toHaveLength((SITE_APPS.length + 1) * LOCALES.length * 2);
    for (const file of shown) expect(SCREENS).toContain(file);
    expect([...SCREENS].sort()).toEqual([...new Set(shown)].sort());
  });

  it('gives each app its own ink, in the colours its screens are taken in', () => {
    const seeds = looks().map(look => look.primary);
    expect(new Set(seeds).size).toBe(SITE_APPS.length);
    for (const look of looks()) expect(look.primary).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('shows the household: each person their own account, and what they share', () => {
    for (const locale of LOCALES) {
      const html = pageOf(locale, ASSETS);
      expect(html).toContain('id="together"');
      for (const point of COPY[locale].together.points) expect(html).toContain(point);
      expect(html).toContain(COPY[locale].together.label.replaceAll('&', '&amp;'));
    }
  });

  it('shows the apps together, and what each one takes from Google', () => {
    for (const locale of LOCALES) {
      const html = pageOf(locale, ASSETS);
      const copy = COPY[locale];
      expect(html).toContain('id="linked"');
      expect(html).toContain('id="move"');
      for (const caption of copy.linked.captions) expect(html).toContain(caption);
      // Every source lands in a ready app, each named once, and links to its section.
      const apps = copy.moveIn.from.map(([, , id]) => id);
      expect(new Set(apps).size).toBe(apps.length);
      for (const id of apps) expect(html).toContain(`<a class="to" href="#${SITE_APPS.find(app => app.id === id)!.key}">`);
      // The note's chips replace its slots whole.
      expect(html).not.toMatch(/\{(event|person)\}/);
      // The footer names every app and the version the page was built at.
      for (const app of SITE_APPS) expect(html).toContain(`<a href="#${app.key}">${app.name}</a>`);
      expect(html).toMatch(/class="version"[^>]*>Version \d+\.\d+\.\d+</);
    }
  });

  it('says the same things in every language', () => {
    for (const locale of LOCALES) {
      const copy = COPY[locale];
      expect(copy.holds.items).toHaveLength(COPY.en.holds.items.length);
      expect(copy.run.steps).toHaveLength(COPY.en.run.steps.length);
      expect(copy.faq.items).toHaveLength(COPY.en.faq.items.length);
      expect(copy.moveIn.from.map(([, , id]) => id)).toEqual(COPY.en.moveIn.from.map(([, , id]) => id));
      expect(copy.together.people).toEqual(COPY.en.together.people);
      expect(copy.foot.made).toContain('{name}');
      expect(copy.other.locale).not.toBe(locale);
    }
    // French keeps a no-break space before a colon.
    expect(JSON.stringify(COPY.fr)).not.toMatch(/[a-zé] :/);
  });

  it('writes one page per language, the icon, the theme and the map of its pages', () => {
    expect(LOCALES.map(fileOf)).toEqual(['index.html', 'fr/index.html']);
    expect(pageOf('fr', ASSETS)).toContain('href="../assets/site.css"');
    expect(iconFile()).toContain('<svg xmlns=');
    expect(bootScript()).toContain('prefers-color-scheme');
    expect(sitemap()).toContain('/fr/</loc>');
    expect(sitemap()).toContain('hreflang="x-default"');
  });

  it('tells search engines and shared links what it is, and who makes it', () => {
    for (const locale of LOCALES) {
      const html = pageOf(locale, ASSETS);
      const copy = COPY[locale];
      expect(html).toContain(`<meta property="og:image" content="${SITE_URL}/${cardFile(locale)}">`);
      expect(PUBLIC).toContain(cardFile(locale));
      expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
      expect(html).toContain(`<link rel="author" href="${AUTHOR.url}">`);
      expect(html).toContain(`href="${AUTHOR.url}" rel="author">${AUTHOR.name}</a>`);
      // Short enough for a results page to show whole.
      expect(copy.title.length).toBeLessThanOrEqual(70);
      expect(copy.description.length).toBeLessThanOrEqual(160);
      // The data block parses, holds the questions the page answers, and nothing in it can close it.
      const data = structuredData(locale);
      expect(data).not.toContain('<');
      const graph = (JSON.parse(data) as { '@graph': { '@type': string; mainEntity?: unknown[]; name?: string }[] })['@graph'];
      expect(graph.find(node => node['@type'] === 'FAQPage')?.mainEntity).toHaveLength(copy.faq.items.length);
      expect(graph.find(node => node['@type'] === 'Person')?.name).toBe(AUTHOR.name);
      for (const [question] of copy.faq.items) expect(html).toContain(question);
    }
    expect(PUBLIC).toContain('touch-icon.png');
  });
});
