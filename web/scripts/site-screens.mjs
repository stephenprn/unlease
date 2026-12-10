/**
 * The website's screens, into `site/public/screens/`, from the dev-only demo (`?demo`), by day and at
 * night, in English and in French:
 *  - `phones`: each app on the phone, from captures taken on an Android phone (`--from <folder>`, one
 *    PNG per app, theme and language: `<path>-<light|dark>-<en|fr>.png`, `path` as in `looks()`),
 *    scaled to `PHONE_WIDTH` and written as WebP. Take them with the `.dev` apps on a local server
 *    filled with the demo (`tools/demo/seed-server.ts`), each app in the colours the site gives it
 *    (`site/src/apps.ts`: a colour and a ground a person can pick in Réglages), the status bar in
 *    SystemUI's demo mode (`mobile/README.md`);
 *  - `wide`: the first app in a desktop window (`wide-…`), for « on your phone, and in any browser »;
 *  - `cards`: the picture a shared link shows, per language (`site/public/card-*.jpg`), and the icon a
 *    phone keeps on its home screen (`site/public/touch-icon.png`), from the site's own drawing.
 * Run it again when an app's home changes.
 *
 *   npm run site-screens -w web -- wide cards                      # the kinds named, the others kept
 *   npm run site-screens -w web -- phones --from ~/captures        # the phone's captures
 *   CHROMIUM_PATH=/path/to/chromium npm run site-screens -w web   # another Chromium than Playwright's own
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';
import { createServer } from 'vite';

import { textures } from './site-textures.mjs';

const drawn = textures();

const WEB = fileURLToPath(new URL('..', import.meta.url));
const OUT = `${WEB}site/public/screens/`;
/** The width the phone's captures are kept at: twice the largest phone the page draws. */
const PHONE_WIDTH = 780;
const FROM = process.argv.includes('--from') ? process.argv[process.argv.indexOf('--from') + 1] : null;
const WIDE = { width: 1280, height: 800 };
const PUBLIC = `${WEB}site/public/`;
const KINDS = ['phones', 'wide', 'cards'].filter(kind => process.argv.includes(kind));
if (KINDS.length === 0) throw new Error('name the kinds to take: phones (with --from), wide, cards');
if (KINDS.includes('phones') && !FROM) throw new Error('phones are captured on a phone: --from <folder of PNG captures>');
const QUALITY = 0.8;

const server = await createServer({ root: WEB, logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

try {
  const { looks, LOCALES, stylesheet, cardPageOf, cardFile, CARD, TOUCH_ICON, iconFile } = await server.ssrLoadModule('/site/src/site.ts');
  mkdirSync(OUT, { recursive: true });
  // Each kind's pictures afresh, the other's kept.
  for (const file of readdirSync(OUT)) if (KINDS.includes(file.startsWith('wide-') ? 'wide' : 'phones')) rmSync(`${OUT}${file}`);
  if (KINDS.includes('cards')) {
    // The stylesheet names the font and the grain beside it: here they come from the web apps' own files.
    const css = stylesheet()
      .replace('signika-variable.woff2', `data:font/woff2;base64,${readFileSync(`${WEB}public/fonts/signika-variable.woff2`).toString('base64')}`)
      .replaceAll('ground-grain.png', `data:image/png;base64,${readFileSync(`${WEB}public/ground-grain.png`).toString('base64')}`)
      .replaceAll('speck.png', `data:image/png;base64,${drawn.speck.toString('base64')}`)
      .replaceAll('tooth.png', `data:image/png;base64,${drawn.tooth.toString('base64')}`);
    const context = await browser.newContext({ viewport: { width: CARD.width, height: CARD.height }, deviceScaleFactor: 1, colorScheme: 'light' });
    const page = await context.newPage();
    for (const locale of LOCALES) {
      await page.setContent(cardPageOf(locale, css), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      writeFileSync(`${PUBLIC}${cardFile(locale)}`, await page.screenshot({ type: 'jpeg', quality: 88 }));
      console.log(cardFile(locale));
    }
    // The tab's icon, drawn at the size a phone's home screen keeps, on a full square of its tile: the phone rounds it.
    await page.setViewportSize({ width: 180, height: 180 });
    const tile = /fill="(#[0-9A-Fa-f]{6})"/.exec(iconFile())[1];
    await page.setContent(`<body style="margin:0;background:${tile}"><img style="display:block;width:180px;height:180px" src="data:image/svg+xml;base64,${Buffer.from(iconFile()).toString('base64')}"></body>`, { waitUntil: 'load' });
    writeFileSync(`${PUBLIC}${TOUCH_ICON}`, await page.screenshot({ omitBackground: false }));
    console.log(TOUCH_ICON);
    await context.close();
  }
  // A page of the browser's own turns each capture into WebP: no image library needed.
  const press = await browser.newPage();
  const toWebp = (png, width = 0) =>
    press.evaluate(
      async ([data, quality, wanted]) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = wanted || image.width;
        canvas.height = Math.round((image.height * canvas.width) / image.width);
        const context = canvas.getContext('2d');
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/webp', quality).split(',')[1];
      },
      [png.toString('base64'), QUALITY, width],
    );
  for (const locale of LOCALES) {
    for (const theme of ['light', 'dark']) {
      if (KINDS.includes('wide')) {
        // The first app as it comes, at a desk.
        const first = looks()[0];
        const context = await browser.newContext({ viewport: WIDE, deviceScaleFactor: 1.5, colorScheme: theme, locale: locale === 'fr' ? 'fr-FR' : 'en-GB' });
        const page = await context.newPage();
        await page.goto(`${origin}/${first.path}/?demo&lang=${locale}`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(1500);
        writeFileSync(`${OUT}wide-${first.path}-${theme}-${locale}.webp`, Buffer.from(await toWebp(await page.screenshot()), 'base64'));
        console.log(`wide-${first.path}-${theme}-${locale}.webp`);
        await context.close();
      }
      for (const look of KINDS.includes('phones') ? looks() : []) {
        const name = `${look.path}-${theme}-${locale}`;
        writeFileSync(`${OUT}${name}.webp`, Buffer.from(await toWebp(readFileSync(`${FROM}/${name}.png`), PHONE_WIDTH), 'base64'));
        console.log(`${name}.webp`);
      }
    }
  }
} finally {
  await browser.close();
  await server.close();
}
