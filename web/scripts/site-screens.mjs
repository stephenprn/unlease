/**
 * The website's screens, into `site/public/screens/` (replaced whole): each app on a phone-sized
 * window of the dev-only demo (`?demo`), in the colours the site gives it (`site/src/apps.ts`: a
 * colour and a ground a person could pick in Réglages), by day and at night, in English and in
 * French. Run it again when an app's home changes.
 *
 *   npm run site-screens -w web
 *   CHROMIUM_PATH=/path/to/chromium npm run site-screens -w web   # another Chromium than Playwright's own
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';
import { createServer } from 'vite';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const OUT = `${WEB}site/public/screens/`;
const SIZE = { width: 390, height: 844 };
const QUALITY = 0.8;
/** Where an app's most telling screen is, when it is not its home. */
const PLACES = { pages: '/pages/demo-page-lisbonne' };

const server = await createServer({ root: WEB, logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

try {
  const { looks, LOCALES } = await server.ssrLoadModule('/site/src/site.ts');
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  // A page of the browser's own turns each capture into WebP: no image library needed.
  const press = await browser.newPage();
  for (const locale of LOCALES) {
    for (const theme of ['light', 'dark']) {
      for (const look of looks()) {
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
        const png = (await page.screenshot()).toString('base64');
        const webp = await press.evaluate(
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
          [png, QUALITY],
        );
        writeFileSync(`${OUT}${look.path}-${theme}-${locale}.webp`, Buffer.from(webp, 'base64'));
        console.log(`${look.path}-${theme}-${locale}.webp`);
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
  await server.close();
}
