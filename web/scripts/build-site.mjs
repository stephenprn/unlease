/**
 * Builds the website (https://unlease.org) into `dist-site/`: one static page per language (English
 * at the root, French under `fr/`), drawn from the suite's own design data (`site/src`), with its
 * stylesheet, its script, the font, the grain and its textures (`site-textures.mjs`), each app's screens and the host's headers. No
 * framework and nothing fetched from elsewhere; every address in a page is relative, so the folder
 * reads from any path, a disk included.
 *
 *   node scripts/build-site.mjs
 */
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build, createServer } from 'vite';

import { textures } from './site-textures.mjs';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const OUT = `${WEB}dist-site/`;
/** The shared packages, as every program imports them. */
const alias = [{ find: /^@unlease\/([^/]+)\/(.*)$/, replacement: `${fileURLToPath(new URL('../../packages', import.meta.url))}/$1/src/$2` }];

/** A file under `assets/`, named after what it holds so a host may keep it for good. */
function asset(name, extension, content) {
  const file = `assets/${name}.${createHash('sha256').update(content).digest('hex').slice(0, 10)}.${extension}`;
  writeFileSync(`${OUT}${file}`, content);
  return file;
}

function write(file, content) {
  mkdirSync(dirname(`${OUT}${file}`), { recursive: true });
  writeFileSync(`${OUT}${file}`, content);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}assets`, { recursive: true });
// The shared link's pictures and the touch icon (taken by `scripts/site-screens.mjs`), and the host's headers.
// The screens go under `assets/`, named after what they hold (below): a screen taken again gets a new
// address, so no browser keeps showing the one before it.
cpSync(`${WEB}site/public`, OUT, { recursive: true, filter: source => !source.includes('/screens') });

// The page's script, bundled on its own.
const bundle = await build({
  configFile: false,
  root: WEB,
  logLevel: 'warn',
  publicDir: false,
  resolve: { alias },
  build: { target: 'es2023', outDir: OUT, emptyOutDir: false, modulePreload: { polyfill: false }, rollupOptions: { input: `${WEB}site/src/client.ts`, output: { entryFileNames: 'assets/site.[hash].js' } } },
});
const script = (Array.isArray(bundle) ? bundle[0] : bundle).output.find(chunk => chunk.type === 'chunk' && chunk.isEntry).fileName;

// The pages and the stylesheet are text written from data: the site's modules, loaded as they are.
const loader = await createServer({ configFile: false, root: WEB, logLevel: 'error', appType: 'custom', resolve: { alias }, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  const site = await loader.ssrLoadModule('/site/src/site.ts');
  const font = asset('signika', 'woff2', readFileSync(`${WEB}public/fonts/signika-variable.woff2`));
  const grain = asset('grain', 'png', readFileSync(`${WEB}public/ground-grain.png`));
  // The stylesheet names its neighbours in `assets/` by their built names.
  const drawn = Object.entries(textures()).map(([name, bytes]) => [`${name}.png`, asset(name, 'png', bytes).slice('assets/'.length)]);
  let sheet = site.stylesheet().replace('signika-variable.woff2', font.slice('assets/'.length)).replaceAll('ground-grain.png', grain.slice('assets/'.length));
  for (const [name, built] of drawn) sheet = sheet.replaceAll(name, built);
  for (const file of readdirSync(`${WEB}site/public/screens`)) {
    const built = asset(file.replace(/\.webp$/, ''), 'webp', readFileSync(`${WEB}site/public/screens/${file}`)).slice('assets/'.length);
    sheet = sheet.replaceAll(`../screens/${file}`, built);
  }
  if (sheet.includes('../screens/')) throw new Error('the stylesheet names a screen that site/public/screens does not hold');
  const css = asset('site', 'css', sheet);
  const assets = { css, script, font, boot: asset('boot', 'js', site.bootScript()), icon: 'favicon.svg' };
  write('favicon.svg', site.iconFile());
  write('robots.txt', site.robots());
  write('sitemap.xml', site.sitemap());
  for (const locale of site.LOCALES) write(site.fileOf(locale), site.pageOf(locale, assets));
  // An unknown address: the home, in English.
  write('404.html', site.pageOf('en', assets).replace('<head>', '<head>\n<base href="/">').replace(/<meta name="robots" content="[^"]*">/, '<meta name="robots" content="noindex">'));
  console.log(`dist-site: ${site.LOCALES.length} pages, ${site.SITE_APPS.length} apps`);
} finally {
  await loader.close();
}
