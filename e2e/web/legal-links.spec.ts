import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { enlargeText, scrollTo } from './layout';

// The two links in the consent sentence, on a small phone at normal and large text (#234): each
// takes a tap over 44px of height, and neither over the other or a button. It needs the customer
// web app and the Auth emulator. E2E_SHOTS_DIR also writes screenshots.
const CUSTOMER_URL = (process.env.E2E_CUSTOMER_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const SHOTS_DIR = process.env.E2E_SHOTS_DIR;

const locale = (code: string, file: string) =>
  JSON.parse(readFileSync(`apps/mobile/src/i18n/locales/${code}/${file}.json`, 'utf8')) as Record<
    string,
    string
  >;

for (const code of ['en', 'fr', 'ar']) {
  for (const size of [1, 1.6]) {
    test(`the consent links can be tapped, ${code} at ${size}x`, async ({ browser }) => {
      const auth = locale(code, 'auth');
      const names = [...locale(code, 'legal').consent!.matchAll(/<(?:terms|privacy)>(.*?)</g)].map(
        (match) => match[1]!,
      );
      const context = await browser.newContext({
        locale: 'en-US',
        viewport: { width: 360, height: 640 },
      });
      try {
        await context.addInitScript((language) => {
          window.localStorage.setItem('depanini.languagePreference', language);
        }, code);
        const page = await context.newPage();
        await page.goto(CUSTOMER_URL);
        await expect(page.locator(`[aria-label="${auth.email}"]:visible`)).toBeVisible({
          timeout: 120_000,
        });
        await page.evaluate(() => document.fonts.ready);
        if (size !== 1) await enlargeText(page, size, { keep: true });

        for (const screen of ['sign-in', 'sign-up']) {
          if (screen === 'sign-up') {
            await page.getByRole('button', { name: auth.createAccountLink, exact: true }).click();
            await expect(page.locator(`[aria-label="${auth.confirmPassword}"]`)).toBeVisible();
          }
          await scrollTo(page, 'end');
          const links = names.map((name) => page.getByRole('link', { name, exact: true }));
          for (const link of links) await expect(link.filter({ visible: true })).toHaveCount(1);
          if (SHOTS_DIR) {
            await page.screenshot({ path: `${SHOTS_DIR}/${code}-${size}-${screen}.png` });
          }

          // Every line of each link, and whether a tap near its top and bottom reaches it.
          const boxes = await Promise.all(
            links.map((link) =>
              link.filter({ visible: true }).evaluate((el) =>
                [...el.getClientRects()].map(({ left, right, top, bottom, width, height }) => ({
                  left,
                  right,
                  top,
                  bottom,
                  height,
                  missed: [top + 1.5, bottom - 1.5].filter(
                    (y) => !el.contains(document.elementFromPoint(left + width / 2, y)),
                  ).length,
                })),
              ),
            ),
          );
          const [terms, privacy] = boxes as [(typeof boxes)[number], (typeof boxes)[number]];
          for (const box of [...terms, ...privacy]) {
            expect(box.height, `${screen} height`).toBeGreaterThanOrEqual(43.5);
            expect(box.missed, `${screen} taps that miss`).toBe(0);
          }
          type Box = { left: number; right: number; top: number; bottom: number };
          const meet = (a: Box, b: Box) =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
          expect(terms.filter((a) => privacy.some((b) => meet(a, b)))).toEqual([]);
          const buttons = await page
            .getByRole('button')
            .filter({ visible: true })
            .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as Box));
          // The scrolled form runs under what is pinned below it, out of sight and of reach.
          if (screen === 'sign-in') {
            expect([...terms, ...privacy].filter((a) => buttons.some((b) => meet(a, b)))).toEqual(
              [],
            );
          }
          await scrollTo(page, 'top');
        }
      } finally {
        await context.close();
      }
    });
  }
}
