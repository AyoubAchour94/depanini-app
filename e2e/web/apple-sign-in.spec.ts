import { expect, type Page, test } from '@playwright/test';

// "Continue with Apple" in the customer web app, through the Auth emulator's own Apple window (no
// real Apple Account) and the real API. Web only offers it with the emulator; on iOS the same
// screens use Apple's sheet. Same stack as google-sign-in.spec.ts.
import {
  accountId,
  button,
  chooseAccount,
  CUSTOMER_URL,
  emulator,
  field,
  openProvider,
  openSignIn,
  PROFILE,
  useNewAccount,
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
    const deletions: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'DELETE') deletions.push(r.url());
    });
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
