/**
 * The website's screens, into `site/public/screens/`, from the dev-only demo (`?demo`), by day and at
 * night, in English and in French:
 *  - `phones`: each app on a phone-sized window, in the colours the site gives it (`site/src/apps.ts`:
 *    a colour and a ground a person could pick in Réglages);
 *  - `wide`: the first app in a desktop window (`wide-…`), for « on your phone, and in any browser ».
 * Run it again when an app's home changes.
 *
 *   npm run site-screens -w web               # both
 *   npm run site-screens -w web -- wide       # one kind, the other kept
 *   CHROMIUM_PATH=/path/to/chromium npm run site-screens -w web   # another Chromium than Playwright's own
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';
import { createServer } from 'vite';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const OUT = `${WEB}site/public/screens/`;
const SIZE = { width: 390, height: 844 };
const WIDE = { width: 1280, height: 800 };
const KINDS = ['phones', 'wide'].filter(kind => process.argv.length < 3 || process.argv.includes(kind));
const QUALITY = 0.8;
/** Where an app's most telling screen is, when it is not its home. */
const PLACES = { pages: '/pages/demo-page-lisbonne' };

const server = await createServer({ root: WEB, logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

try {
  const { looks, LOCALES } = await server.ssrLoadModule('/site/src/site.ts');
  mkdirSync(OUT, { recursive: true });
  // Each kind's pictures afresh, the other's kept.
  for (const file of readdirSync(OUT)) if (KINDS.includes(file.startsWith('wide-') ? 'wide' : 'phones')) rmSync(`${OUT}${file}`);
  // A page of the browser's own turns each capture into WebP: no image library needed.
  const press = await browser.newPage();
  const toWebp = png =>
    press.evaluate(
      async ([data, quality]) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext('2d').drawImage(image, 0, 0);
        return canvas.toDataURL('image/webp', quality).split(',')[1];
      },
      [png.toString('base64'), QUALITY],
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
        const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme, locale: locale === 'fr' ? 'fr-FR' : 'en-GB' });
        const page = await context.newPage();
        const address = `${origin}${PLACES[look.path] ?? `/${look.path}/`}?demo&lang=${locale}`;
        await page.goto(address, { waitUntil: 'networkidle' });
        // The app's own look, as its Réglages would store it, beside the device's settings.
        await page.evaluate(
          ([id, value]) => {
            const settings = Object.keys(localStorage).find(key => key.endsWith('.settings'));
            if (!settings) throw new Error('no device settings in this page');
            localStorage.setItem(`${settings.slice(0, -'.settings'.length)}.look.${id}`, value);
          },
          [look.id, JSON.stringify({ theme, appearance: { primary: look.primary, accent: look.accent, ground: { kind: 'preset', key: look.ground }, grain: true, ownColor: null, ownGradient: null } })],
        );
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForTimeout(1500);
        writeFileSync(`${OUT}${look.path}-${theme}-${locale}.webp`, Buffer.from(await toWebp(await page.screenshot()), 'base64'));
        console.log(`${look.path}-${theme}-${locale}.webp`);
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
  await server.close();
}
