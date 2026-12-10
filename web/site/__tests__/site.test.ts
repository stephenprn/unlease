import { describe, expect, it } from 'vitest';

import { COPY, LOCALES } from '../src/copy';
import { SITE_APPS, bootScript, fileOf, iconFile, looks, pageOf, sitemap, stylesheet, type Assets } from '../src/site';

const ASSETS: Assets = { css: 'assets/site.css', script: 'assets/site.js', boot: 'assets/boot.js', font: 'assets/signika.woff2', icon: 'favicon.svg' };
const SCREENS = Object.keys(import.meta.glob('../public/screens/*.webp')).map(file => file.slice(file.lastIndexOf('/') + 1));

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
      // Every script is a file of the site's own.
      for (const [, attributes, body] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
        expect(attributes).toMatch(/\ssrc="(\.\.\/)?assets\//);
        expect(body).toBe('');
      }
    }
  });

  it('names only filters and fades the page defines', () => {
    const html = pageOf('en', ASSETS);
    const defined = new Set([...html.matchAll(/<(?:filter|radialGradient) id="([^"]+)"/g)].map(match => match[1]));
    const named = [...html.matchAll(/url\(#([^)]+)\)/g)].map(match => match[1]);
    expect(named.length).toBeGreaterThan(0);
    for (const id of named) expect(defined).toContain(id);
    // The stylesheet is a file apart: a filter named there would be looked for beside it.
    expect(stylesheet()).not.toMatch(/url\(#/);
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

  it('says the same things in every language', () => {
    for (const locale of LOCALES) {
      const copy = COPY[locale];
      expect(copy.holds.items).toHaveLength(COPY.en.holds.items.length);
      expect(copy.run.steps).toHaveLength(COPY.en.run.steps.length);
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
  });
});
