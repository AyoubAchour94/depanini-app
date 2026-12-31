import { type Browser, expect, type Page, test } from '@playwright/test';

// "Continue with Apple" in the customer web app, through the Auth emulator's own Apple window (no
// real Apple Account) and the real API. Web only offers it with the emulator; on iOS the same
// screens use Apple's sheet. Same stack as google-sign-in.spec.ts.
import {
  accountId,
  api,
  button,
  chooseAccount,
  CUSTOMER_URL,
  emulator,
  field,
  linkApple,
  openProvider,
  openSignIn,
  PROFILE,
  useNewAccount,
  userExists,
  watchDeletions,
} from './providerWindow';

const run = Date.now().toString(36);
/** What "Hide My Email" gives instead of the person's own address. */
const relay = (name: string) => `e2e-${name}-${run}@privaterelay.appleid.com`;

const openApple = (page: Page, name = 'Continue with Apple') => openProvider(page, name);

test('a new user signs up with Apple, comes back, and deletes the account', async ({ browser }) => {
  const email = relay('apple');
  const { context, page } = await openSignIn(browser);
  try {
    const popup = await openApple(page);
    const created = await accountId(page, () => useNewAccount(popup, email));

    // First sign-in: the name Apple gave is already there.
    await expect(field(page, 'Full name')).toHaveValue(PROFILE.fullName);
    await field(page, 'Phone').fill(PROFILE.phone);
    await button(page, 'Continue').click();
    await button(page, 'Account').click();
    await expect(page.getByText(PROFILE.fullName)).toBeVisible();
    await button(page, 'Sign out').click();

    // Returning: the same account, straight to the app.
    const returning = await openApple(page);
    expect(await accountId(page, () => chooseAccount(returning, email))).toBe(created);
    await button(page, 'Account').click();
    await expect(page.getByText(email)).toBeVisible();

    // Deleting: Apple confirms, there is no password to ask for.
    const deletions = watchDeletions(page);
    await button(page, 'Delete account').click();
    await expect(page.getByText("You'll confirm with your Apple Account.")).toBeVisible();
    await expect(field(page, 'Password')).toHaveCount(0);

    // Closing the window deletes nothing and says nothing.
    await (await openApple(page, 'Delete my account')).close();
    await expect(button(page, 'Delete my account')).toBeEnabled({ timeout: 30_000 });
    await expect(page.getByRole('alert')).toHaveCount(0);

    // Nor does another Apple Account.
    const other = await openApple(page, 'Delete my account');
    await useNewAccount(other, relay('apple-other'));
    await expect(page.getByRole('alert')).toHaveText(
      'That is a different Apple Account. Use the one you signed in with.',
    );
    expect(deletions).toEqual([]);
    expect(await userExists(relay('apple-other')), 'no user left behind').toBe(false);

    await chooseAccount(await openApple(page, 'Delete my account'), email);
    await expect(button(page, 'Continue with Apple')).toBeVisible();
    expect(deletions).toHaveLength(1);

    // The Firebase user is gone too: the address is free again.
    const signUp = await emulator('signUp', { email, password: 'Passw0rd!e2e' });
    expect(signUp.status).toBe(200);
    await emulator('delete', { idToken: signUp.body.idToken });
  } finally {
    await context.close();
  }
});

const PASSWORD = 'Passw0rd!e2e';

/** Signs in to an account that has a password and Apple, and opens the deletion screen. */
async function openDeletion(browser: Browser, email: string, prepare?: (page: Page) => unknown) {
  const { body: user } = await emulator('signUp', {
    email,
    password: PASSWORD,
    returnSecureToken: true,
  });
  await linkApple(user.idToken, email);
  await api(user.idToken, 'PUT', '/me/customer-profile', PROFILE);

  const { context, page } = await openSignIn(browser);
  await prepare?.(page);
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(PASSWORD);
  await button(page, 'Sign in').click();
  await button(page, 'Account').click();
  await button(page, 'Delete account').click();
  await expect(page.getByText('Delete your account?')).toBeVisible();
  return { context, page, deletions: watchDeletions(page) };
}

test('an account with a password and Apple needs both to be deleted', async ({ browser }) => {
  const email = relay('apple-password');
  const other = relay('apple-password-other');
  const { context, page, deletions } = await openDeletion(browser, email);
  try {
    await expect(page.getByText("Then you'll confirm with your Apple Account.")).toBeVisible();
    await expect(button(page, 'Delete my account')).toBeDisabled();

    // A wrong password never gets to Apple.
    await field(page, 'Password').fill('wrong-password');
    await button(page, 'Delete my account').click();
    await expect(page.getByRole('alert')).toHaveText('Password is incorrect.');
    expect(context.pages()).toHaveLength(1);

    await field(page, 'Password').fill(PASSWORD);
    await (await openApple(page, 'Delete my account')).close();
    await expect(button(page, 'Delete my account')).toBeEnabled({ timeout: 30_000 });
    await expect(page.getByRole('alert')).toHaveCount(0);

    await useNewAccount(await openApple(page, 'Delete my account'), other);
    await expect(page.getByRole('alert')).toHaveText(
      'That is a different Apple Account. Use the one you signed in with.',
    );
    expect(await userExists(other), 'no user left behind').toBe(false);
    expect(await userExists(email)).toBe(true);
    expect(deletions).toEqual([]);

    await chooseAccount(await openApple(page, 'Delete my account'), email);
    await expect(button(page, 'Continue with Apple')).toBeVisible();
    expect(deletions).toHaveLength(1);
    expect(await userExists(email)).toBe(false);
  } finally {
    await context.close();
  }
});

test('where Apple is not available, the password is enough and the app says what is left', async ({
  browser,
}) => {
  const email = relay('apple-unavailable');
  const { context, page, deletions } = await openDeletion(browser, email, withoutApple);
  try {
    await expect(page.getByText(/Depanini will stay in the list of apps/)).toBeVisible();
    await expect(page.getByText(/confirm with your Apple Account/)).toHaveCount(0);
    const shots = process.env.E2E_SHOTS_DIR;
    if (shots) await page.screenshot({ path: `${shots}/delete-apple-unavailable.png` });
    await field(page, 'Password').fill(PASSWORD);
    await button(page, 'Delete my account').click();
    await expect(button(page, 'Continue with Google')).toBeVisible();
    expect(context.pages(), 'no Apple window').toHaveLength(1);
    expect(deletions).toHaveLength(1);
    expect(await userExists(email)).toBe(false);
  } finally {
    await context.close();
  }
});

test('where Apple is not available, an account with only Apple is asked twice', async ({
  browser,
}) => {
  const email = relay('apple-only');
  const { context, page } = await openSignIn(browser);
  try {
    await useNewAccount(await openApple(page), email);
    await expect(field(page, 'Full name')).toHaveValue(PROFILE.fullName);
    await field(page, 'Phone').fill(PROFILE.phone);
    await button(page, 'Continue').click();
    await expect(button(page, 'Account')).toBeVisible();
    await withoutApple(page, 'Account');
    await button(page, 'Account').click();
    await button(page, 'Delete account').click();
    await expect(page.getByText(/Depanini will stay in the list of apps/)).toBeVisible();

    const deletions = watchDeletions(page);
    const questions: string[] = [];
    page.once('dialog', (dialog) => {
      questions.push(dialog.message());
      void dialog.dismiss();
    });
    await button(page, 'Delete my account').click();
    await expect(button(page, 'Delete my account')).toBeEnabled();
    expect(questions).toEqual([expect.stringContaining('Are you sure?')]);
    expect(deletions).toEqual([]);
    expect(await userExists(email)).toBe(true);

    page.once('dialog', (dialog) => void dialog.accept());
    await button(page, 'Delete my account').click();
    await expect(button(page, 'Continue with Google')).toBeVisible();
    expect(deletions).toHaveLength(1);
    expect(await userExists(email)).toBe(false);
  } finally {
    await context.close();
  }
});

/**
 * Reloads the app as a phone without Apple sign-in. With the emulator, web always offers it, so
 * this makes the "never on Android" rule of src/auth/apple.ts apply to web in the served bundle.
 * `ready` is a button of the screen that opens then.
 */
async function withoutApple(page: Page, ready = 'Continue with Google') {
  let replaced = 0;
  await page.route(/\.bundle\?/, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      /(function isAppleSignInAvailable\(\) \{\s*if \([^)]*OS === )['"]android['"]/,
      (_match, start: string) => {
        replaced++;
        return `${start}'web'`;
      },
    );
    await route.fulfill({ response, body });
  });
  await page.reload();
  await expect(button(page, ready)).toBeVisible({ timeout: 120_000 });
  expect(replaced, 'src/auth/apple.ts found in the bundle').toBe(1);
  await expect(button(page, 'Continue with Apple')).toHaveCount(0);
}

test('someone who shares no name types it, and only one sign-in runs at a time', async ({
  browser,
}) => {
  const { context, page } = await openSignIn(browser);
  try {
    await field(page, 'Email').fill('someone@example.com');
    await field(page, 'Password').fill('Passw0rd!e2e');
    await expect(button(page, 'Sign in')).toBeEnabled();

    const popup = await openApple(page);
    await expect(button(page, 'Sign in')).toBeDisabled();
    await expect(button(page, 'Continue with Google')).toBeDisabled();
    await field(page, 'Password').press('Enter');
    await expect(page.getByRole('alert')).toHaveCount(0);

    await accountId(page, () => useNewAccount(popup, relay('apple-no-name'), ''));
    await expect(field(page, 'Full name')).toHaveValue('');
  } finally {
    await context.close();
  }
});

test('a closed, offline or blocked Apple window leaves the user on sign-in', async ({
  browser,
}) => {
  const { context, page } = await openSignIn(browser);
  try {
    await (await openApple(page)).close();
    await expect(button(page, 'Continue with Apple')).toBeEnabled({ timeout: 30_000 });
    await expect(page.getByRole('alert')).toHaveCount(0);

    await page.route(/accounts:signInWithIdp/, (route) => route.abort('internetdisconnected'));
    await useNewAccount(await openApple(page), relay('apple-offline'));
    await expect(page.getByRole('alert')).toHaveText(
      'No connection. Check your internet and try again.',
    );

    await page.evaluate(() => {
      window.open = () => null;
    });
    await button(page, 'Continue with Apple').click();
    await expect(page.getByRole('alert')).toHaveText(
      'Your browser blocked the Apple window. Allow pop-ups for this site and try again.',
    );
  } finally {
    await context.close();
  }
});

test('Apple is above Google, as large, and mirrored in Arabic on a small phone', async ({
  browser,
}) => {
  for (const [locale, title, googleTitle] of [
    ['en-US', 'Continue with Apple', 'Continue with Google'],
    ['fr-FR', 'Continuer avec Apple', 'Continuer avec Google'],
    ['ar-TN', 'الاستمرار باستخدام Apple', 'المتابعة باستخدام Google'],
  ] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      const context = await browser.newContext({
        locale,
        colorScheme,
        viewport: { width: 360, height: 640 },
      });
      const page = await context.newPage();
      await page.goto(CUSTOMER_URL);
      const apple = button(page, title);
      await expect(apple).toBeVisible({ timeout: 60_000 });
      const google = button(page, googleTitle);
      await google.scrollIntoViewIfNeeded();
      const shots = process.env.E2E_SHOTS_DIR;
      if (shots) {
        await page.screenshot({ path: `${shots}/apple-${locale}-${colorScheme}-360.png` });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.screenshot({ path: `${shots}/apple-${locale}-${colorScheme}-390.png` });
        await page.setViewportSize({ width: 360, height: 640 });
        await google.scrollIntoViewIfNeeded();
      }
      const box = (await apple.boundingBox())!;
      const other = (await google.boundingBox())!;
      expect(box.y + box.height).toBeLessThan(other.y);
      expect(box.width).toBeGreaterThanOrEqual(other.width);
      expect(box.height).toBeGreaterThanOrEqual(other.height);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(360);

      const text = (await apple.getByText(title).boundingBox())!;
      const logo = (await apple.locator('img').locator('..').boundingBox())!;
      const logoCenter = logo.x + logo.width / 2;
      expect(text.height, 'on one line').toBeLessThan(40);
      // Apple's rule: at least 8% of the width stays free after the title.
      if (locale === 'ar-TN') {
        expect(logoCenter).toBeGreaterThan(text.x + text.width);
        expect(text.x - box.x).toBeGreaterThanOrEqual(box.width * 0.08);
      } else {
        expect(logoCenter).toBeLessThan(text.x);
        expect(box.x + box.width - (text.x + text.width)).toBeGreaterThanOrEqual(box.width * 0.08);
      }
      await context.close();
    }
  }
});
