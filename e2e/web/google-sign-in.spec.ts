import { expect, type Page, test } from '@playwright/test';

// "Continue with Google" in the customer web app, through the Auth emulator's
// own Google window (no real Google account) and the real API: a new and a
// returning user, a password account with the same email, and the failures.
// Same stack as tow-flow.spec.ts, except that no Mapbox token is needed.
import {
  accountId,
  api,
  button,
  chooseAccount,
  CUSTOMER_URL,
  emulator,
  field,
  openProvider,
  openSignIn,
  PROFILE,
  resetPassword,
  useNewAccount,
  userExists,
  watchDeletions,
} from './providerWindow';

const PASSWORD = 'Passw0rd!e2e';
const SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const run = Date.now().toString(36);

const openGoogle = (page: Page, name = 'Continue with Google') => openProvider(page, name);

/** From the Account screen. There is no password to ask for, so Google confirms the deletion. */
async function deleteAccount(page: Page, email: string) {
  await button(page, 'Delete account').click();
  await expect(button(page, 'Delete my account')).toBeEnabled();
  await expect(field(page, 'Password')).toHaveCount(0);
  await chooseAccount(await openGoogle(page, 'Delete my account'), email);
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
    const created = await accountId(page, async () => useNewAccount(await popup, email));

    // First sign-in: no profile yet.
    await field(page, 'Full name').fill(PROFILE.fullName);
    await field(page, 'Phone').fill(PROFILE.phone);
    await button(page, 'Continue').click();
    await button(page, 'Account').click();
    await button(page, 'Sign out').click();

    // Returning: the same account, straight to the app.
    const returning = await openGoogle(page);
    expect(await accountId(page, () => chooseAccount(returning, email))).toBe(created);
    await button(page, 'Account').click();
    await expect(page.getByText(email)).toBeVisible();
    await deleteAccount(page, email);
    expect((await emulator('signInWithPassword', { email, password: PASSWORD })).status).toBe(400);
  } finally {
    await context.close();
  }
});

test('deleting with a closed window or another Google account deletes nothing', async ({
  browser,
}) => {
  const email = `e2e-google-delete-${run}@example.com`;
  const existing = `e2e-google-existing-${run}@example.com`;
  const unknown = `e2e-google-unknown-${run}@example.com`;
  const { context, page } = await openSignIn(browser);
  try {
    // Someone else, who already uses Depanini.
    const someoneElse = await openGoogle(page);
    await accountId(page, () => useNewAccount(someoneElse, existing));
    await button(page, 'Sign out').click();

    const popup = await openGoogle(page);
    const account = await accountId(page, () => useNewAccount(popup, email));
    await field(page, 'Phone').fill(PROFILE.phone);
    await button(page, 'Continue').click();
    await button(page, 'Account').click();
    await button(page, 'Delete account').click();
    const deletions = watchDeletions(page);

    await (await openGoogle(page, 'Delete my account')).close();
    await expect(button(page, 'Delete my account')).toBeEnabled({ timeout: 30_000 });
    await expect(page.getByRole('alert')).toHaveCount(0);

    const refused = 'That is a different Google account. Choose the one you signed in with.';
    await useNewAccount(await openGoogle(page, 'Delete my account'), unknown);
    await expect(page.getByRole('alert')).toHaveText(refused);
    // No user is left behind for an account that was never here.
    expect(await userExists(unknown)).toBe(false);

    await chooseAccount(await openGoogle(page, 'Delete my account'), existing);
    await expect(button(page, 'Delete my account')).toBeEnabled();
    await expect(page.getByRole('alert')).toHaveText(refused);
    // But the user of someone who was is untouched.
    expect(await userExists(existing)).toBe(true);
    expect(deletions).toEqual([]);

    // Still the same session, also after a reload.
    expect(await accountId(page, () => page.goto(CUSTOMER_URL))).toBe(account);
    await button(page, 'Account').click();
    await expect(page.getByText(email)).toBeVisible();
    await deleteAccount(page, email);
    expect(deletions).toHaveLength(1);
    expect(await userExists(email)).toBe(false);
  } finally {
    await context.close();
  }
});

// Safari may block a window that opens after the click is over. This is Chromium with Safari's name,
// which makes Firebase take its Safari path (it loads its hidden frame first); it can't show what
// Safari itself blocks.
test('as Safari, the window that confirms a deletion is prepared before the click', async ({
  browser,
}) => {
  const email = `e2e-google-safari-${run}@example.com`;
  const { context, page } = await openSignIn(browser, SAFARI);
  try {
    await useNewAccount(await openGoogle(page), email);
    await field(page, 'Phone').fill(PROFILE.phone);
    await button(page, 'Continue').click();
    await button(page, 'Account').click();
    const frames = page.locator('iframe[src*="/emulator/auth/iframe"]');
    const before = await frames.count();
    await button(page, 'Delete account').click();
    await expect(button(page, 'Delete my account')).toBeEnabled();
    await expect(frames, 'the frame loads before the click').toHaveCount(before + 1);
    await page.waitForLoadState('networkidle');

    await page.evaluate(() => {
      const open = window.open;
      let clicking = false;
      document.addEventListener(
        'click',
        () => {
          clicking = true;
          setTimeout(() => (clicking = false));
        },
        true,
      );
      window.open = (...args) => {
        document.title = clicking ? 'within the click' : 'after the click';
        return open.apply(window, args);
      };
    });
    const popup = await openGoogle(page, 'Delete my account');
    await expect(page).toHaveTitle('within the click');
    await chooseAccount(popup, email);
    await expect(button(page, 'Continue with Google')).toBeVisible();
  } finally {
    await context.close();
  }
});

// Firebase's default "one account per email": Google proves who owns the address, so it
// takes over the account. Nothing is lost, but a password that was never tied to a
// verified email stops working until the user resets it, and the failed sign-in says how (#205).
// Checked against the Auth emulator only, not a real Firebase project.
test('Google removes the password of a password account, which a reset gives back', async ({
  browser,
}) => {
  const email = `e2e-google-link-${run}@example.com`;
  const newPassword = 'N3wPassw0rd!e2e';
  // Both buttons show on web with the emulator.
  const refused =
    'Email or password is incorrect. Used Google or Apple before? Continue with it or tap ' +
    '“Forgot password?”';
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
    expect(await accountId(page, () => useNewAccount(popup, email))).toBe(me.id);
    await button(page, 'Account').click();
    await button(page, 'Sign out').click();

    const signIn = async (address: string, password: string) => {
      await field(page, 'Email').fill(address);
      await field(page, 'Password').fill(password);
      await button(page, 'Sign in').click();
    };
    // An email without an account is told exactly the same.
    await signIn(`e2e-nobody-${run}@example.com`, PASSWORD);
    await expect(page.getByRole('alert')).toHaveText(refused);
    await page.reload();
    await signIn(email, PASSWORD);
    await expect(page.getByRole('alert')).toHaveText(refused);

    await button(page, 'Forgot password?').click();
    await expect(page.getByText('Reset your password')).toBeVisible();
    await field(page, 'Email').fill(email);
    await button(page, 'Send reset link').click();
    await expect(page.getByText('Check your email')).toBeVisible();
    await resetPassword(email, newPassword);
    await button(page, 'Back to sign in').click();

    expect(await accountId(page, () => signIn(email, newPassword))).toBe(me.id);
    await button(page, 'Account').click();
    await button(page, 'Delete account').click();
    await field(page, 'Password').fill(newPassword);
    await button(page, 'Delete my account').click();
    await expect(button(page, 'Continue with Google')).toBeVisible();
    expect(await userExists(email)).toBe(false);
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
    await useNewAccount(offline, `e2e-google-offline-${run}@example.com`);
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
