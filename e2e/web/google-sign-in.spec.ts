import { type Browser, expect, type Page, test } from '@playwright/test';

// "Continue with Google" in the customer web app, through the Auth emulator's
// own Google window (no real Google account) and the real API: a new and a
// returning user, a password account with the same email, and the failures.
// Same stack as tow-flow.spec.ts, except that no Mapbox token is needed.
import { stubMap } from './mapStub';

const CUSTOMER_URL = (process.env.E2E_CUSTOMER_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const API_URL = (process.env.E2E_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const AUTH_EMULATOR = (process.env.E2E_AUTH_EMULATOR ?? 'http://127.0.0.1:9099').replace(/\/$/, '');

const PASSWORD = 'Passw0rd!e2e';
const run = Date.now().toString(36);
const PROFILE = { fullName: 'Amine Trabelsi', phone: '+21622333444' };

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** Earlier screens stay mounted but hidden, so a label can exist twice. */
const field = (page: Page, label: string) => page.locator(`[aria-label="${label}"]:visible`);

async function emulator(endpoint: string, body: object) {
  const res = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:${endpoint}?key=fake-api-key`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
  );
  return { status: res.status, body: (await res.json()) as { idToken: string; localId: string } };
}

async function api(token: string, method: string, path: string, body?: object) {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  expect(res.status, `${method} ${path}`).toBeLessThan(300);
  return res;
}

/** The sign-in screen in a fresh browser, in English. */
async function openSignIn(browser: Browser) {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await stubMap(page, 'light');
  await page.goto(CUSTOMER_URL);
  await expect(button(page, 'Continue with Google')).toBeVisible({ timeout: 120_000 });
  return { context, page };
}

/** Presses `name` and returns the Google window it opens. */
async function openGoogle(page: Page, name = 'Continue with Google') {
  const popup = page.waitForEvent('popup');
  await button(page, name).click();
  return popup;
}

/** Adds a Google account in the emulator's window and signs in with it. */
async function useNewGoogleAccount(popup: Page, email: string) {
  await popup.locator('.js-new-account').click();
  await popup.locator('#email-input').fill(email);
  await popup.locator('#display-name-input').fill('Amine Trabelsi');
  await popup.locator('#sign-in').click();
}

/** Picks an account the emulator already knows, as Google's account chooser does. */
const chooseGoogleAccount = (popup: Page, email: string) =>
  popup.locator('.js-reuse-account', { hasText: email }).click();

/** The account the app loaded from the API. */
const accountId = async (page: Page, action: () => Promise<unknown>) => {
  const response = page.waitForResponse(
    (r) => r.url() === `${API_URL}/me` && r.request().method() === 'GET' && r.ok(),
  );
  await action();
  return ((await (await response).json()) as { id: string }).id;
};

/** From the Account screen. There is no password to ask for, so Google confirms the deletion. */
async function deleteAccount(page: Page, email: string) {
  await button(page, 'Delete account').click();
  await expect(button(page, 'Delete my account')).toBeEnabled();
  await expect(field(page, 'Password')).toHaveCount(0);
  await chooseGoogleAccount(await openGoogle(page, 'Delete my account'), email);
  await expect(button(page, 'Continue with Google')).toBeVisible();
}

test('a new user signs up with Google, comes back, and deletes the account', async ({
  browser,
}) => {
  const email = `e2e-google-${run}@example.com`;
  const { context, page } = await openSignIn(browser);
  try {
    // Offered on both screens; the new user comes through sign-up.
    await button(page, 'New here? Create an account').click();
    await expect(page.getByText('Create your account')).toBeVisible();
    const signUp = page.getByRole('button', { name: 'Continue with Google' }).last();
    const popup = page.waitForEvent('popup');
    await signUp.click();
    const created = await accountId(page, async () => useNewGoogleAccount(await popup, email));

    // First sign-in: no profile yet.
    await field(page, 'Full name').fill(PROFILE.fullName);
    await field(page, 'Phone').fill(PROFILE.phone);
    await button(page, 'Continue').click();
    await button(page, 'Account').click();
    await button(page, 'Sign out').click();

    // Returning: the same account, straight to the app.
    const returning = await openGoogle(page);
    expect(await accountId(page, () => chooseGoogleAccount(returning, email))).toBe(created);
    await button(page, 'Account').click();
    await expect(page.getByText(email)).toBeVisible();
    await deleteAccount(page, email);
    expect((await emulator('signInWithPassword', { email, password: PASSWORD })).status).toBe(400);
  } finally {
    await context.close();
  }
});

// Firebase's default "one account per email": Google proves who owns the address, so it
// takes over the account. Nothing is lost, but a password that was never tied to a
// verified email stops working (until the user resets it).
test('Google with the email of a password account opens that same account', async ({ browser }) => {
  const email = `e2e-google-link-${run}@example.com`;
  const { body: user } = await emulator('signUp', {
    email,
    password: PASSWORD,
    returnSecureToken: true,
  });
  const me = (await (await api(user.idToken, 'GET', '/me')).json()) as { id: string };
  await api(user.idToken, 'PUT', '/me/customer-profile', PROFILE);

  const { context, page } = await openSignIn(browser);
  try {
    const popup = await openGoogle(page);
    expect(await accountId(page, () => useNewGoogleAccount(popup, email))).toBe(me.id);
    await expect(button(page, 'Account')).toBeVisible();
    expect((await emulator('signInWithPassword', { email, password: PASSWORD })).status).toBe(400);
    await button(page, 'Account').click();
    await deleteAccount(page, email);
  } finally {
    await context.close();
  }
});

test('a closed, offline or blocked Google window leaves the user on sign-in', async ({
  browser,
}) => {
  const { context, page } = await openSignIn(browser);
  try {
    // Closed: no message, and the button works again.
    const closed = await openGoogle(page);
    await closed.close();
    await expect(button(page, 'Continue with Google')).toBeEnabled({ timeout: 30_000 });
    await expect(page.getByRole('alert')).toHaveCount(0);

    await page.route(/accounts:signInWithIdp/, (route) => route.abort('internetdisconnected'));
    const offline = await openGoogle(page);
    await useNewGoogleAccount(offline, `e2e-google-offline-${run}@example.com`);
    await expect(page.getByRole('alert')).toHaveText(
      'No connection. Check your internet and try again.',
    );

    await page.evaluate(() => {
      window.open = () => null;
    });
    await button(page, 'Continue with Google').click();
    await expect(page.getByRole('alert')).toHaveText(
      'Your browser blocked the Google window. Allow pop-ups for this site and try again.',
    );
  } finally {
    await context.close();
  }
});

test('the button is mirrored in Arabic and stays on a small phone', async ({ browser }) => {
  for (const [locale, title] of [
    ['en-US', 'Continue with Google'],
    ['fr-FR', 'Continuer avec Google'],
    ['ar-TN', 'المتابعة باستخدام Google'],
  ] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      const context = await browser.newContext({
        locale,
        colorScheme,
        viewport: { width: 360, height: 640 },
      });
      const page = await context.newPage();
      await page.goto(CUSTOMER_URL);
      const google = button(page, title);
      await expect(google).toBeVisible({ timeout: 60_000 });
      const shots = process.env.E2E_SHOTS_DIR;
      if (shots) {
        await page.screenshot({ path: `${shots}/${locale}-${colorScheme}-360-top.png` });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.screenshot({ path: `${shots}/${locale}-${colorScheme}-390.png` });
        await page.setViewportSize({ width: 360, height: 640 });
      }
      await google.scrollIntoViewIfNeeded();
      const box = (await google.boundingBox())!;
      const text = (await google.getByText(title).boundingBox())!;
      const logo = (await google.locator('img').locator('..').boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(360);
      expect(text.height, 'on one line').toBeLessThan(30);
      if (locale === 'ar-TN') expect(logo.x).toBeGreaterThan(text.x + text.width);
      else expect(logo.x + logo.width).toBeLessThan(text.x);
      if (shots) await page.screenshot({ path: `${shots}/${locale}-${colorScheme}-360-end.png` });
      await context.close();
    }
  }
});
