// Google Play's feature graphic (1024x500), one per app and language: the app's
// name and short line from the store listing, on the app's colour, beside a real
// screen. A DRAFT for the owner. Play's rules, see targets.json: no badges, price,
// ranking or call to action, no device frame, the key things away from the edges.
//
// The screen is the top of an Android picture, cut above the first price on it.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { chromium } from '@playwright/test';

import { targets } from './check.mjs';
import { optimisePng } from './png.mjs';

const read = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url)));
const listings = read('../../docs/store/listings.json');
const variants = read('../../apps/mobile/src/variant/variants.json');

/** The text colour on each app's colour (`onBrand` of the theme), and the screen shown. */
const APPS = {
  user: { onBrand: '#FFFFFF', screen: '04-tracking', width: 332 },
  // Wider, so that less of the job sheet shows: the cash to collect is further down.
  driver: { onBrand: '#0B0F19', screen: '03-job', width: 336 },
};

/** The app's own fonts, from its dependencies. */
function fontFaces() {
  const require = createRequire(new URL('../../apps/mobile/package.json', import.meta.url));
  const face = (family, pkg, style) => {
    const root = path.dirname(require.resolve(`@expo-google-fonts/${pkg}/package.json`));
    const url = pathToFileURL(path.join(root, style, `${family}_${style}.ttf`));
    return `@font-face{font-family:${family};font-weight:${parseInt(style, 10)};src:url(${url})}`;
  };
  return [
    face('Inter', 'inter', '800ExtraBold'),
    face('Inter', 'inter', '600SemiBold'),
    face('IBMPlexSansArabic', 'ibm-plex-sans-arabic', '700Bold'),
    face('IBMPlexSansArabic', 'ibm-plex-sans-arabic', '600SemiBold'),
  ].join('');
}

export async function drawBanners(pictures, { apps, locales }) {
  const { width, height, file } = targets.featureGraphic;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    for (const app of apps) {
      for (const locale of locales) {
        const { appName, subtitle } = listings.apps[app].locales[locale];
        const { onBrand, screen, width: screenWidth } = APPS[app];
        const shot = path.join(pictures, app, locale, 'android-phone', `${screen}.png`);
        const html = path.join(pictures, app, locale, 'feature-graphic.html');
        fs.writeFileSync(
          html,
          `<!doctype html><html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}"><meta charset="utf-8"><style>${fontFaces()}
body{margin:0;width:${width}px;height:${height}px;overflow:hidden;display:flex;align-items:center;gap:56px;background:${variants[app].brandColor};color:${onBrand};font-family:Inter,IBMPlexSansArabic}
.text{flex:1;padding-inline-start:96px}
h1{margin:0 0 20px;font-size:64px;line-height:1.15;font-weight:800}
p{margin:0;font-size:32px;line-height:1.35;font-weight:600}
html[lang=ar] body{font-family:IBMPlexSansArabic,Inter}
html[lang=ar] h1{font-weight:700}
img{width:${screenWidth}px;align-self:flex-start;margin-top:40px;margin-inline-end:96px;border-radius:24px;box-shadow:0 12px 40px rgba(0,0,0,.35)}
</style><div class="text"><h1>${appName}</h1><p>${subtitle}</p></div><img src="${pathToFileURL(shot)}"></html>`,
        );
        await page.goto(pathToFileURL(html).href, { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready);
        const png = await page.screenshot({ scale: 'css' });
        fs.writeFileSync(path.join(pictures, app, locale, file), optimisePng(png));
        fs.rmSync(html);
      }
    }
  } finally {
    await browser.close();
  }
}
