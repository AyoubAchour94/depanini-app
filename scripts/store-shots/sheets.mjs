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

export async function contactSheets(pictures, out, { apps, locales, devices }) {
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
        const html = path.join(out, `${app}-${locale}.html`);
        fs.writeFileSync(
          html,
          `<!doctype html><meta charset="utf-8"><style>body{margin:12px;background:#777;font:14px sans-serif;width:max-content}h1,h2{margin:6px 0;color:#fff}div{display:flex;gap:10px}figure{margin:0;color:#fff;text-align:center}img{width:240px;display:block}</style><h1 dir="auto">${listings.apps[app].locales[locale].appName} (${locale})</h1>${rows}`,
        );
        const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
        await page.goto(pathToFileURL(html).href, { waitUntil: 'load' });
        await page.screenshot({
          path: path.join(out, `${app}-${locale}.jpg`),
          fullPage: true,
          quality: 85,
        });
        await page.close();
        fs.rmSync(html);
      }
    }
  } finally {
    await browser.close();
  }
}
