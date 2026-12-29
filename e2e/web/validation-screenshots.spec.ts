import { expect, type Page, test } from '@playwright/test';

// A screenshot of the customer onboarding with its validation errors, in the
// language set by E2E_LOCALE ("fr", "ar"), for the review of the translated
// validation messages. Skipped unless E2E_SHOTS_DIR names where to write it:
//
//   E2E_SHOTS_DIR=docs/design/i18n/validation E2E_SHOTS_NAME=after-fr E2E_LOCALE=fr \
//     pnpm e2e:web validation-screenshots
//
// It needs the customer web app (E2E_CUSTOMER_URL, default http://localhost:8081)
// and the Firebase Auth emulator behind it. The API is answered in the browser,
// so no API, database or Mapbox token is needed.
import { stubMap } from './mapStub';
import { useShotLocale } from './shotLocale';
import { VIEWPORT } from './viewport';

const CUSTOMER_URL = (process.env.E2E_CUSTOMER_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const API_ORIGIN = new URL(process.env.E2E_SHOTS_API_URL ?? 'http://localhost:3000').origin;
const SHOTS_DIR = process.env.E2E_SHOTS_DIR;
const SHOT_NAME = process.env.E2E_SHOTS_NAME ?? 'validation';

const PASSWORD = 'Passw0rd!e2e';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

test.skip(!SHOTS_DIR, 'set E2E_SHOTS_DIR to take the screenshot');
test.use({ viewport: VIEWPORT });

const field = (page: Page, label: string) => page.locator(`[aria-label="${label}"]:visible`);

test('customer onboarding shows its validation errors', async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const context = await browser.newContext({ viewport: VIEWPORT });
  const page = await context.newPage();
  await stubMap(page, 'light');
  await useShotLocale(page);
  await page.route(new RegExp(`^${API_ORIGIN.replace(/[.]/g, '\\.')}/`), (route) => {
    const { pathname } = new URL(route.request().url());
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers: CORS });
    const body =
      pathname === '/me'
        ? {
            id: '0b5c1d2e-3f4a-4b6c-8d7e-9f0a1b2c3d4e',
            email: 'e2e-validation@example.com',
            customerProfile: null,
            driverProfile: null,
          }
        : { message: 'not found' };
    return route.fulfill({
      status: pathname === '/me' ? 200 : 404,
      contentType: 'application/json',
      headers: CORS,
      body: JSON.stringify(body),
    });
  });

  await page.goto(CUSTOMER_URL);
  await page.getByRole('button', { name: 'New here? Create an account', exact: true }).click();
  await expect(page.getByText('Create your account')).toBeVisible();
  await page.waitForTimeout(500);
  const email = `e2e-validation-${Date.now().toString(36)}@example.com`;
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(PASSWORD);
  await field(page, 'Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();

  await expect(page.getByText('Tell us about you')).toBeVisible({ timeout: 90_000 });
  await field(page, 'Phone').fill('123');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS_DIR}/${SHOT_NAME}.png` });
});
