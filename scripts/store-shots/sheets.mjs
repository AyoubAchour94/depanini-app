// One small picture per app and language with every screen of one run, to look
// them over. The app's name comes from the store listing.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { chromium } from '@playwright/test';

import { targets } from './check.mjs';

const listings = JSON.parse(
  fs.readFileSync(new URL('../../docs/store/listings.json', import.meta.url)),
);

/** Draws `body` and saves it as `<name>.jpg`. */
async function sheet(browser, name, body) {
  const html = `${name}.html`;
  fs.writeFileSync(
    html,
    `<!doctype html><meta charset="utf-8"><style>body{margin:12px;background:#777;font:14px sans-serif;width:max-content}h1,h2{margin:6px 0;color:#fff}div{display:flex;gap:10px}div.grid{display:grid;grid-template-columns:auto auto}figure{margin:0;color:#fff;text-align:center}img{width:180px;display:block}</style>${body}`,
  );
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  await page.goto(pathToFileURL(html).href, { waitUntil: 'load' });
  await page.screenshot({ path: `${name}.jpg`, fullPage: true, quality: 80 });
  await page.close();
  fs.rmSync(html);
}

export async function contactSheets(pictures, out, { apps, locales, devices, banners }) {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const app of apps) {
      for (const locale of locales) {
        const rows = targets.devices
          .filter((d) => devices.includes(d.id))
          .map((device) => {
            const images = targets.screens[app]
              .map((name) => {
                const file = path.join(pictures, app, locale, device.id, `${name}.png`);
                return `<figure><img src="${pathToFileURL(file)}"><figcaption>${name}</figcaption></figure>`;
              })
              .join('');
            return `<h2>${device.label}, ${device.width}x${device.height}</h2><div>${images}</div>`;
          })
          .join('');
        const title = `${listings.apps[app].locales[locale].appName} (${locale})`;
        await sheet(
          browser,
          path.join(out, `${app}-${locale}`),
          `<h1 dir="auto">${title}</h1>${rows}`,
        );
      }
    }
    if (banners) {
      const images = apps
        .flatMap((app) => locales.map((locale) => `${app}/${locale}`))
        .map((folder) => {
          const file = path.join(pictures, folder, targets.featureGraphic.file);
          return `<figure><img style="width:512px" src="${pathToFileURL(file)}"><figcaption>${folder} (draft)</figcaption></figure>`;
        })
        .join('');
      await sheet(browser, path.join(out, 'feature-graphics'), `<div class="grid">${images}</div>`);
    }
  } finally {
    await browser.close();
  }
}
