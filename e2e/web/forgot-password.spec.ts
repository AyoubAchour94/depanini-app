import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { enlargeText, layoutProblems, scrollTo } from './layout';

// An empty field and a lost connection on the sign-in forms, on a small phone at normal and large
// text (#234): each is said at once, and a reset link asked for offline is not sent later. It needs
// the customer web app and the Auth emulator. E2E_SHOTS_DIR also writes screenshots.
const CUSTOMER_URL = (process.env.E2E_CUSTOMER_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const SHOTS_DIR = process.env.E2E_SHOTS_DIR;

for (const code of ['en', 'fr', 'ar']) {
  for (const size of [1, 1.6]) {
    test(`an empty field and a lost connection are said, ${code} at ${size}x`, async ({
      browser,
    }) => {
      const auth = JSON.parse(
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
        let resets = 0;
        page.on('request', (request) => {
          if (request.method() === 'POST' && request.url().includes('accounts:sendOobCode'))
            resets += 1;
        });
        await page.goto(CUSTOMER_URL);
        const field = (label: string) => page.locator(`[aria-label="${label}"]:visible`);
        await expect(field(auth.email)).toBeVisible({ timeout: 120_000 });
        await page.evaluate(() => document.fonts.ready);
        if (size !== 1) await enlargeText(page, size, { keep: true });
        const alert = page.getByRole('alert').filter({ visible: true });
        const see = async (text: string, name: string) => {
          await expect(alert).toContainText(text);
          await expect(alert).toBeInViewport({ ratio: 1 });
          if (SHOTS_DIR) {
            await page.screenshot({ path: `${SHOTS_DIR}/${code}-${size}-${name}.png` });
          }
        };

        await field(auth.email).fill('e2e-nobody@example.com');
        await field(auth.password).press('Enter');
        await see(auth.errors.passwordRequired, 'no-password');

        await page.getByRole('button', { name: auth.forgotPassword, exact: true }).click();
        await expect(page.getByText(auth.resetSubtitle)).toBeVisible();
        await field(auth.email).press('Enter');
        await see(auth.errors.invalidEmail, 'no-email');

        await field(auth.email).fill('e2e-nobody@example.com');
        await context.setOffline(true);
        await scrollTo(page, 'end');
        await page.getByRole('button', { name: auth.sendResetLink, exact: true }).click();
        await see(auth.errors.network, 'offline');
        const problems = await layoutProblems(page);
        expect(problems).toEqual([]);

        const asked = resets;
        await context.setOffline(false);
        // Long enough for a request held back until now to leave.
        await page.waitForTimeout(2_000);
        expect(resets).toBe(asked);
        await expect(page.getByText(auth.checkEmail)).toBeHidden();
      } finally {
        await context.close();
      }
    });
  }
}
