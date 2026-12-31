import { type Browser, expect, type Page, test } from '@playwright/test';

// The App Store and Google Play pictures, one language and one phone size per
// run. Run it with `pnpm store:shots` (scripts/store-shots.mjs), which starts
// the web apps and the Auth emulator and loops over the sizes and languages of
// scripts/store-shots/targets.json. Skipped unless E2E_STORE_SHOTS_DIR is set.
//
// The API is answered in the browser with one made-up trip (store/data.ts); the
// map is the real Mapbox one unless E2E_SHOTS_MAP_STUB=1.
import { clickSettled } from './clickSettled';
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

/**
 * What no store picture may show: a lost connection, or the re-center button of a
 * map someone has moved. And every pin and the truck are on the free part of the
 * map: below the top row and above the sheet.
 */
async function expectCleanScreen(page: Page, pins: number) {
  await expect(shown(page, 'Reconnecting…')).toHaveCount(0);
  await expect(page.locator('[data-testid^="recenter-"]:visible')).toHaveCount(0);
  if (!pins) return;
  const markers = page.locator('.mapboxgl-marker:visible');
  await expect(markers).toHaveCount(pins);
  const sheet = await page.getByTestId('map-sheet-panel').locator('visible=true').boundingBox();
  const top = await page.getByTestId('map-top-row').locator('visible=true').boundingBox();
  for (const marker of await markers.all()) {
    const box = (await marker.boundingBox())!;
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    expect(middle.x, 'marker across').toBeGreaterThan(0);
    expect(middle.x, 'marker across').toBeLessThan(VIEWPORT.width);
    expect(middle.y, 'marker under the top row').toBeGreaterThan(top!.y + top!.height);
    expect(middle.y, 'marker above the sheet').toBeLessThan(sheet!.y);
  }
}

/**
 * Scrolls the trip so that the screen starts at the top of a card, with the whole
 * receipt on it: the first of these headings that allows both.
 */
async function showReceipt(page: Page) {
  const share = button(page, 'Share receipt');
  for (const heading of ['Trip times', 'Thanks for rating', 'Receipt']) {
    await shown(page, heading).evaluate((el) => {
      const card = el.parentElement!;
      let scroller = card.parentElement!;
      while (scroller.scrollHeight <= scroller.clientHeight) scroller = scroller.parentElement!;
      const by = card.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 12;
      // Where the trip ends too soon for that, a little empty space is added under it.
      const short = scroller.scrollTop + by - (scroller.scrollHeight - scroller.clientHeight);
      if (short > 0)
        (scroller.firstElementChild as HTMLElement).style.paddingBottom = `${short + 16}px`;
      scroller.scrollTop += by;
    });
    const box = (await share.boundingBox())!;
    if (box.y + box.height + 24 <= VIEWPORT.height) return;
  }
}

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
  await clickSettled(button(page, 'Create account'));

  const shot = async (name: string, pins = 0) => {
    // No hover or focus ring left from the last tap.
    await page.mouse.move(0, 0);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await map.idle(page);
    expect(map.failures, 'map requests refused').toEqual([]);
    await expectCleanScreen(page, pins);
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
    await clickSettled(button(page, 'Request a tow'));
    await expect(button(page, 'Confirm pickup')).toBeEnabled({ timeout: 60_000 });
    await shot('01-pickup');

    await clickSettled(button(page, 'Confirm pickup'));
    await field(page, 'Where should it go?').fill('marsa');
    await clickSettled(page.getByRole('button', { name: /Taïeb Mhiri/ }));
    await clickSettled(page.getByRole('radio', { name: 'Car', exact: true }));
    await clickSettled(page.getByRole('radio', { name: 'Breakdown' }));
    await field(page, 'Note for the driver (optional)').fill(NOTE);
    await clickSettled(button(page, 'Next'));
    await expect(priceButton(page, SUGGESTED)).toBeVisible({ timeout: 60_000 });
    for (let fare = SUGGESTED; fare < FARE; fare++)
      await clickSettled(button(page, 'Increase fare'));
    await expect(priceButton(page, FARE)).toBeVisible();
    await shot('02-fare', 2);

    await clickSettled(priceButton(page, FARE));
    await expect(shown(page, '3 offers')).toBeVisible();
    // The sheet all the way up, so the three offers are compared side by side.
    await dragSheet(page, 40);
    await shot('03-offers');

    await clickSettled(button(page, 'Accept').first());
    await expect(shown(page, 'Your driver is on the way')).toBeVisible();
    // Back down, to watch the truck on the map.
    await dragSheet(page, VIEWPORT.height - 100);
    await shot('04-tracking', 2);

    state.active = data.completed();
    state.history = [data.completed()];
    await refresh();
    await expect(shown(page, 'Trip complete')).toBeVisible();
    await clickSettled(button(page, '5 stars'));
    await clickSettled(page.getByRole('checkbox', { name: 'On time' }));
    await shot('05-rating');
    state.rated = true;

    state.active = null;
    await page.goto(URLS.user);
    await clickSettled(button(page, 'Account'));
    await clickSettled(button(page, 'My requests'));
    await clickSettled(button(page, /Completed/).first());
    await expect(shown(page, 'Receipt no.')).toBeVisible();
    await showReceipt(page);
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
    await clickSettled(online);
    await expect(shown(page, '3 requests nearby')).toBeVisible({ timeout: 30_000 });
    await hideTestLocation(page);
    await shot('01-nearby', 3);

    await clickSettled(button(page, /^View request: Avenue Habib Bourguiba/));
    await expect(priceButton(page, FARE)).toBeVisible();
    await shot('02-offer', 2);

    state.active = data.job();
    await context.setGeolocation(TOWING_AT);
    await page.goto(URLS.driver);
    await expect(button(page, 'View job')).toBeVisible({ timeout: 60_000 });
    if (!(await online.isChecked())) await clickSettled(online);
    await clickSettled(button(page, 'View job'));
    await expect(priceButton(page, FARE)).toBeVisible();
    await shot('03-job', 2);

    state.active = null;
    await page.goto(URLS.driver);
    await clickSettled(button(page, 'Earnings'));
    await expect(shown(page, 'This month')).toBeVisible();
    await shot('04-earnings');
  } finally {
    await context.close();
  }
});
