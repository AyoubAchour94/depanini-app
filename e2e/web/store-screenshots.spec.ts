import { type Browser, expect, type Page, test } from '@playwright/test';

// The App Store and Google Play pictures, one language and one phone size per
// run. Run it with `pnpm store:shots` (scripts/store-shots.mjs), which starts
// the web apps and the Auth emulator and loops over the sizes and languages of
// scripts/store-shots/targets.json. Skipped unless E2E_STORE_SHOTS_DIR is set.
//
// The API is answered in the browser with one made-up trip (store/data.ts); the
// map is the real Mapbox one unless E2E_SHOTS_MAP_STUB=1.
import { liveMap, mockApi, shiftClock, stubSearch, type ApiState } from './store/browser';
import { FARE, NOTE, PICKUP, scenario, SUGGESTED, TOWING_AT, TRUCK } from './store/data';
import { stubMap } from './mapStub';
import { useShotLocale } from './shotLocale';
import { VIEWPORT } from './viewport';

const URLS = {
  user: (process.env.E2E_CUSTOMER_URL ?? 'http://localhost:8081').replace(/\/$/, ''),
  driver: (process.env.E2E_DRIVER_URL ?? 'http://localhost:8082').replace(/\/$/, ''),
};
const SHOTS_DIR = process.env.E2E_STORE_SHOTS_DIR;
const SCALE = Number(process.env.E2E_STORE_SHOTS_SCALE ?? 3);

test.skip(!SHOTS_DIR, 'set E2E_STORE_SHOTS_DIR to take the store pictures');

/** A button that names a price ("Accept 85 TND"); Arabic puts bidi marks before the number. */
const priceButton = (page: Page, fare: number) =>
  page.getByRole('button', { name: new RegExp(`\\D${fare} TND$`) });
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const field = (page: Page, label: string) => page.locator(`[aria-label="${label}"]:visible`);
const shown = (page: Page, text: string) =>
  page.getByText(text, { exact: true }).locator('visible=true');

/** A signed-up app at the story's starting point. */
async function openApp(browser: Browser, app: 'user' | 'driver') {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: SCALE,
    colorScheme: 'light',
    timezoneId: 'Africa/Tunis',
    geolocation: app === 'user' ? PICKUP : TRUCK,
    permissions: ['geolocation'],
  });
  const now = await shiftClock(context);
  const data = scenario(now);
  const map = await liveMap(context);
  const state: ApiState = { app, active: null, history: [] };
  const api = await mockApi(context, state, data);
  const page = await context.newPage();
  await stubMap(page, 'light');
  // A later route wins: the search is answered before either map.
  await stubSearch(page);
  await useShotLocale(page);
  page.on('dialog', (dialog) => void dialog.accept());

  await page.goto(URLS[app]);
  await button(page, 'New here? Create an account').click({ timeout: 180_000 });
  await expect(page.getByText('Create your account')).toBeVisible();
  await field(page, 'Email').fill(`store-${app}-${Date.now().toString(36)}@example.com`);
  await field(page, 'Password').fill('Passw0rd!e2e');
  await field(page, 'Confirm password').fill('Passw0rd!e2e');
  await button(page, 'Create account').click();

  const shot = async (name: string) => {
    // No hover or focus ring left from the last tap.
    await page.mouse.move(0, 0);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await map.idle(page);
    expect(map.failures, 'map requests refused').toEqual([]);
    await page.screenshot({ path: `${SHOTS_DIR}/${app}/${name}.png`, animations: 'disabled' });
  };
  /** Makes the app read the changed API state. */
  const refresh = async () => {
    api.push();
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
  };
  return { context, page, state, data, shot, refresh };
}

/** Drags the map's sheet so that its handle lands at `toY`. */
async function dragSheet(page: Page, toY: number) {
  const grabber = (await page
    .getByTestId('map-sheet-grabber')
    .locator('visible=true')
    .boundingBox())!;
  const x = grabber.x + grabber.width / 2;
  await page.mouse.move(x, grabber.y + grabber.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, toY, { steps: 20 });
  await page.mouse.up();
}

test('customer pictures', async ({ browser }) => {
  test.setTimeout(10 * 60_000);
  const { context, page, state, data, shot, refresh } = await openApp(browser, 'user');
  try {
    await button(page, 'Request a tow').click({ timeout: 60_000 });
    await expect(button(page, 'Confirm pickup')).toBeEnabled({ timeout: 60_000 });
    await shot('01-pickup');

    await button(page, 'Confirm pickup').click();
    await field(page, 'Where should it go?').fill('marsa');
    await page.getByRole('button', { name: /Taïeb Mhiri/ }).click();
    await page.getByRole('radio', { name: 'Car', exact: true }).click();
    await page.getByRole('radio', { name: 'Breakdown' }).click();
    await field(page, 'Note for the driver (optional)').fill(NOTE);
    await button(page, 'Next').click();
    await expect(priceButton(page, SUGGESTED)).toBeVisible({ timeout: 60_000 });
    for (let fare = SUGGESTED; fare < FARE; fare++) await button(page, 'Increase fare').click();
    await expect(priceButton(page, FARE)).toBeVisible();
    await shot('02-fare');

    await priceButton(page, FARE).click();
    await expect(shown(page, '3 offers')).toBeVisible();
    // The sheet all the way up, so the three offers are compared side by side.
    await dragSheet(page, 40);
    await shot('03-offers');

    await button(page, 'Accept').first().click();
    await expect(shown(page, 'Your driver is on the way')).toBeVisible();
    // Back down, to watch the truck on the map.
    await dragSheet(page, VIEWPORT.height - 100);
    await shot('04-tracking');

    state.active = data.completed();
    state.history = [data.completed()];
    await refresh();
    await expect(shown(page, 'Trip complete')).toBeVisible();
    await button(page, '5 stars').click();
    await page.getByRole('checkbox', { name: 'On time' }).click();
    await shot('05-rating');
    state.rated = true;

    state.active = null;
    await page.goto(URLS.user);
    await button(page, 'Account').click();
    await button(page, 'My requests').click();
    await button(page, /Completed/)
      .first()
      .click();
    await expect(shown(page, 'Receipt no.')).toBeVisible();
    await button(page, 'Share receipt').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot('06-receipt');
  } finally {
    await context.close();
  }
});

/** Development builds offer a pretend location; store builds don't, so its card is hidden. */
async function hideTestLocation(page: Page) {
  await shown(page, 'Using: device GPS').evaluate((el) => {
    el.parentElement!.style.display = 'none';
  });
}

test('driver pictures', async ({ browser }) => {
  test.setTimeout(10 * 60_000);
  const { context, page, state, data, shot } = await openApp(browser, 'driver');
  try {
    const online = page.getByRole('switch', { name: 'Online' });
    await online.click({ timeout: 60_000 });
    await expect(shown(page, '3 requests nearby')).toBeVisible({ timeout: 30_000 });
    await hideTestLocation(page);
    await shot('01-nearby');

    await button(page, /^View request: Avenue Habib Bourguiba/).click();
    await expect(priceButton(page, FARE)).toBeVisible();
    await shot('02-offer');

    state.active = data.job();
    await context.setGeolocation(TOWING_AT);
    await page.goto(URLS.driver);
    await expect(button(page, 'View job')).toBeVisible({ timeout: 60_000 });
    if (!(await online.isChecked())) await online.click();
    await button(page, 'View job').click();
    await expect(priceButton(page, FARE)).toBeVisible();
    await shot('03-job');

    state.active = null;
    await page.goto(URLS.driver);
    await button(page, 'Earnings').click({ timeout: 60_000 });
    await expect(shown(page, 'This month')).toBeVisible();
    await shot('04-earnings');
  } finally {
    await context.close();
  }
});
