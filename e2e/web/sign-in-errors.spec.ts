import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { enlargeText, layoutProblems, scrollTo } from './layout';

// A sign-in error on a small phone with large text, where the form doesn't fit (#226): it is
// brought into view on every attempt, and the screen, the Apple button included, is whole. It needs
// the customer web app and the Auth emulator. E2E_SHOTS_DIR also writes screenshots.
const CUSTOMER_URL = (process.env.E2E_CUSTOMER_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const SHOTS_DIR = process.env.E2E_SHOTS_DIR;

// The two terms links are words in a sentence, which `layoutProblems` can't measure (it takes a
// control for one box); legal-links.spec.ts checks them, so their problems are left out here.
const LEGAL_LINKS = ['en', 'fr', 'ar'].flatMap((code) =>
  [
    ...readFileSync(`apps/mobile/src/i18n/locales/${code}/legal.json`, 'utf8').matchAll(
      /<(?:terms|privacy)>(.*?)</g,
    ),
  ].map((match) => match[1]!),
);

for (const code of ['en', 'fr', 'ar']) {
  test(`a refused sign-in is seen on a small phone with large text, ${code}`, async ({
    browser,
  }) => {
    const copy = JSON.parse(
      readFileSync(`apps/mobile/src/i18n/locales/${code}/auth.json`, 'utf8'),
    ) as Record<string, any>;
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
      const field = (label: string) => page.locator(`[aria-label="${label}"]:visible`);
      await field(copy.email).fill('e2e-nobody@example.com', { timeout: 120_000 });
      await field(copy.password).fill('not-the-password');
      await page.evaluate(() => document.fonts.ready);
      await enlargeText(page, 1.6, { keep: true });

      const alert = page.getByRole('alert');
      const signIn = page.getByRole('button', { name: copy.signIn, exact: true });
      for (const attempt of [1, 2]) {
        await scrollTo(page, 'end');
        // The first error is now above what can be seen.
        if (attempt === 2) await expect(alert).not.toBeInViewport();
        await signIn.click();
        await expect(alert).toBeInViewport({ ratio: 1 });
        await expect(alert).toContainText(copy.errors.invalidCredential);
        if (SHOTS_DIR) {
          await page.screenshot({ path: `${SHOTS_DIR}/${code}-sign-in-error-${attempt}.png` });
        }
      }

      const problems = await layoutProblems(page);
      expect(problems.filter((p) => !LEGAL_LINKS.some((link) => p.includes(link)))).toEqual([]);
      if (SHOTS_DIR) {
        await scrollTo(page, 'end');
        await page.screenshot({ path: `${SHOTS_DIR}/${code}-sign-in-end.png` });
      }
    } finally {
      await context.close();
    }
  });
}
