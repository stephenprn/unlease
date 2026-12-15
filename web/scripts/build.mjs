/**
 * Builds every web app, each on its own (`UNLEASE_APP=<app> vite build`), into `dist/notes/`,
 * `dist/pages/`, `dist/contacts/`, `dist/agenda/` (Agenda's, from `calendar/`), `dist/clock/`, `dist/radar/` and
 * `dist/tasks/`, `dist/sport/`, then the few files the site's root holds: the response headers and rewrites of a
 * static host (`root/_headers`, `root/_redirects`) and the retired worker of the single app this
 * was before (`root/sw.js`). With `--demo`: the demo (`dist-demo/`, `?demo` always on), whose root
 * sends to Carnet and whose 404 page sends an app's address to that app's page (for a host with one
 * 404 page for the whole site: GitHub Pages, Cloudflare Pages); at a site's root it takes the
 * response headers too (`root/_headers`).
 *
 *   node scripts/build.mjs [--demo] [--base /sub/path/]   (the demo is at a site's root on demo.unlease.org)
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = fileURLToPath(new URL('..', import.meta.url));
/** Each app's folder, and the path its build lands under (Agenda's addresses are `/agenda/…`). */
const APPS = ['notes', 'pages', 'contacts', 'calendar', 'clock', 'radar', 'tasks', 'sport'];
/** Vite's own command, run by this Node (no `npx`, no shell). */
const VITE = join(dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin', 'vite.js');

const args = process.argv.slice(2);
const demo = args.includes('--demo');
const at = args.indexOf('--base');
const base = `/${(at >= 0 ? args[at + 1] : process.env.UNLEASE_BASE ?? '/').replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/$/, '/');
const out = `${WEB}${demo ? 'dist-demo' : 'dist'}/`;

// The whole output afresh: nothing left of an earlier build's layout.
rmSync(out, { recursive: true, force: true });

for (const app of APPS) {
  const run = spawnSync(process.execPath, [VITE, 'build', ...(demo ? ['--mode', 'demo'] : [])], {
    cwd: WEB,
    stdio: 'inherit',
    env: { ...process.env, UNLEASE_APP: app, UNLEASE_BASE: base },
  });
  if (run.error) throw run.error;
  if (run.status !== 0) process.exit(run.status ?? 1);
}

if (demo) {
  // Each page's script is a file of its own, named from the site's root: the apps' policy (`root/_headers`)
  // refuses an inline one, and the 404 page is served at any depth.
  const page = (name, script, body = '') => {
    writeFileSync(`${out}${name}.js`, `${script}\n`);
    return `<!doctype html>\n<meta charset="utf-8">\n<title>Unlease</title>\n${body}<script src="${base}${name}.js"></script>\n`;
  };
  writeFileSync(`${out}index.html`, page('home', `location.replace(${JSON.stringify(`${base}notes/`)} + location.search + location.hash);`));
  // An app's place (`/pages/<id>`, under the base if any): its app's page, told where to go (`?to=`). Never that page itself, nor
  // a place outside the base: missing too (a build for another path than the site's), it would send to itself again and again,
  // the address growing until the browser refuses it. Then it only says the page is not there.
  writeFileSync(
    `${out}404.html`,
    page(
      'lost',
      `var b=${JSON.stringify(base)},p=location.pathname,r=p.slice(b.length),m=/^(pages|contacts|agenda|clock|radar|tasks|sport)(\\/|$)/.exec(r),a=m?m[1]:'notes';` +
        `if(p.indexOf(b)===0&&p!==b+a+'/'&&p!==b+a)location.replace(b+a+'/?to='+encodeURIComponent('/'+r+location.search)+location.hash);` +
        `else document.getElementById('lost').hidden=false;`,
      `<p id="lost" hidden>Page introuvable · Page not found. <a href="${base}">Unlease</a></p>\n`,
    ),
  );
  // The response headers of a static host that reads them (Cloudflare Pages), at a site's root alone: their
  // paths are from it. An app's places keep going through the 404 page, as on any static host.
  if (base === '/') copyFileSync(`${WEB}root/_headers`, `${out}_headers`);
} else {
  for (const file of ['_headers', '_redirects', 'sw.js']) copyFileSync(`${WEB}root/${file}`, `${out}${file}`);
}
