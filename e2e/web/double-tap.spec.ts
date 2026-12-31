import { type Browser, expect, type Locator, type Page, type Route, test } from '@playwright/test';

import { stubMap } from './mapStub';

// A button that turns up, or changes what it does, under the finger (#236): the second
// tap of a double tap lands on it, at the very point of the first one, while the server's
// reply arrives in between. That tap must do nothing; a later one must work. The API is
// answered in the browser, so it needs both web apps and the Auth emulator.
const CUSTOMER_URL = (process.env.E2E_CUSTOMER_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const DRIVER_URL = (process.env.E2E_DRIVER_URL ?? 'http://localhost:8082').replace(/\/$/, '');
const API_ORIGIN = new URL(process.env.E2E_API_URL ?? 'http://localhost:3000').origin;
const AUTH_EMULATOR = (process.env.E2E_AUTH_EMULATOR ?? 'http://127.0.0.1:9099').replace(/\/$/, '');

const PHONE = { width: 360, height: 640 };
const SHORT_PHONE = { width: 360, height: 600 };
const PASSWORD = 'Passw0rd!e2e';
const run = Date.now().toString(36);
const TUNIS = { latitude: 36.8065, longitude: 10.1815 };
/** How long after the new button shows the second tap lands. */
const SECOND_TAP_MS = 80;
/** Longer than the app ignores a button that has just appeared. */
const LATER_MS = 700;

const TRIP_ID = '7b0c8f2e-5d1a-4c3b-9e6f-2a1b3c4d5e6f';
const minutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();
const request = (status: string, extra: object = {}) => ({
  id: TRIP_ID,
  status,
  pickup: { ...TUNIS, address: 'Avenue Habib Bourguiba 42, 1001 Tunis, Tunisie' },
  dropoff: { latitude: 36.8782, longitude: 10.3247, address: 'La Marsa, Tunis' },
  vehicleType: 'car',
  problemType: 'breakdown',
  distanceM: 18_400,
  suggestedFare: 80,
  proposedFare: 85,
  createdAt: minutes(-2),
  expiresAt: minutes(14),
  ...extra,
});
const job = (tripStage: string) =>
  request('assigned', {
    tripStage,
    agreedFare: 85,
    assignedAt: minutes(-6),
    customer: { fullName: 'Amine Trabelsi', phone: '+21622333444' },
  });
const nearby = {
  ...request('open'),
  distanceToPickupM: 5_200,
  minFare: 64,
  maxFare: 240,
  myOffer: null,
};
const offer = (digit: number, fare: number, fullName = 'Karim Ben Salah') => ({
  id: `${digit}1111111-1111-4111-8111-111111111111`,
  requestId: TRIP_ID,
  fare,
  etaMin: 11,
  distanceToPickupM: 5_200,
  status: 'pending',
  expiresAt: minutes(3),
  createdAt: minutes(-1),
  driver: { fullName, truckType: 'flatbed' },
});
const completed = request('completed', {
  agreedFare: 85,
  completedAt: minutes(-1),
  payment: { status: 'driver_confirmed', amountTnd: 85, receiptNo: 'DPN-2026-000123' },
});

/** What the browser-side API holds; a test sets it, and the writes change it. */
interface State {
  active: unknown;
  job: ReturnType<typeof job> | null;
  offers: ReturnType<typeof offer>[];
  /** How long the next write takes to be answered. */
  delay: number;
  /** Every write the app sent, as `path body`. */
  sent: string[];
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

async function mockApi(page: Page, app: 'customer' | 'driver', state: State) {
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      headers: CORS,
      body: JSON.stringify(body),
    });
  const maybe = (route: Route, body: unknown) =>
    body === null ? route.fulfill({ status: 204, headers: CORS }) : json(route, body);

  await page.route(new RegExp(`^${API_ORIGIN.replace(/[.]/g, '\\.')}/`), async (route) => {
    const method = route.request().method();
    const { pathname } = new URL(route.request().url());
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (pathname === '/tow-requests/estimate') {
      // A question, not a write: answered after the same delay, and not listed in `sent`.
      await new Promise((resolve) => setTimeout(resolve, state.delay));
      return json(route, { distanceM: 18_400, suggestedFare: 85, minFare: 68, maxFare: 255 });
    }
    if (method === 'POST') {
      const body = route.request().postData() ?? '';
      state.sent.push(`${pathname} ${body}`.trim());
      await new Promise((resolve) => setTimeout(resolve, state.delay));
      if (pathname === `/tow-requests/${TRIP_ID}/offers`) {
        state.offers = [offer(1, JSON.parse(body).fare)];
        return json(route, state.offers[0]);
      }
      const [, id, action] = /^\/offers\/([^/]+)\/(\w+)$/.exec(pathname) ?? [];
      if (id) {
        const answered = state.offers.find((o) => o.id === id)!;
        state.offers = state.offers.filter((o) => o.id !== id);
        return json(route, {
          ...answered,
          status: action === 'withdraw' ? 'withdrawn' : 'declined',
        });
      }
      if (pathname === '/driver/job/stage') {
        state.job = job(JSON.parse(body).stage);
        return json(route, state.job);
      }
      if (pathname === '/tow-requests') {
        state.active = request('open');
        return json(route, state.active);
      }
      return json(route, completed);
    }
    if (pathname === '/me') {
      return json(route, {
        id: '0b5c1d2e-3f4a-4b6c-8d7e-9f0a1b2c3d4e',
        email: 'e2e-double-tap@example.com',
        customerProfile:
          app === 'customer' ? { fullName: 'Amine Trabelsi', phone: '+21622333444' } : null,
        driverProfile:
          app === 'driver'
            ? {
                fullName: 'Karim Ben Salah',
                phone: '+21655666777',
                truckType: 'flatbed',
                plateNumber: '123 TU 4567',
              }
            : null,
      });
    }
    if (pathname === '/tow-requests/active') return maybe(route, state.active);
    if (pathname === '/driver/job') return maybe(route, state.job);
    if (pathname === `/tow-requests/${TRIP_ID}/offers`) return json(route, state.offers);
    if (pathname === '/driver/presence') {
      return json(route, { online: true, updatedAt: new Date().toISOString() });
    }
    if (pathname === '/driver/requests/nearby') return json(route, [nearby]);
    if (pathname === '/driver/offers/active') return json(route, state.offers);
    if (pathname === `/tow-requests/${TRIP_ID}/rating`) {
      return json(route, {
        mine: null,
        otherSideRated: false,
        canRate: true,
        deadline: minutes(60),
      });
    }
    return json(route, { message: 'not found' }, 404);
  });
  // No live socket: the screens read what is above.
  await page.routeWebSocket(
    (url) => url.host === new URL(API_ORIGIN).host && url.pathname === '/ws',
    () => {},
  );
}

/** A signed-in app on a small phone, its API answered by `state`. */
async function signedIn(browser: Browser, app: 'customer' | 'driver', viewport = PHONE) {
  const email = `e2e-double-tap-${app}-${run}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const res = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
    },
  );
  expect(res.status, 'emulator sign-up').toBe(200);
  const context = await browser.newContext({
    locale: 'en-US',
    viewport,
    geolocation: TUNIS,
    permissions: ['geolocation'],
  });
  const page = await context.newPage();
  const state: State = { active: null, job: null, offers: [], delay: 0, sent: [] };
  await stubMap(page, 'light');
  await mockApi(page, app, state);
  const url = app === 'customer' ? CUSTOMER_URL : DRIVER_URL;
  await page.goto(url);
  await page.locator('[aria-label="Email"]:visible').fill(email, { timeout: 120_000 });
  await page.locator('[aria-label="Password"]:visible').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('[aria-label="Password"]:visible')).toHaveCount(0);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  return { context, page, state, button, open: () => page.goto(url) };
}

const pointOn = async (target: Locator, height = 0.5) => {
  // Sheets and screens grow into place: wait until the target has stopped moving.
  let box = (await target.boundingBox())!;
  for (let i = 0; i < 20; i += 1) {
    await target.page().waitForTimeout(100);
    const next = (await target.boundingBox())!;
    if (Math.abs(next.y - box.y) < 0.5 && Math.abs(next.x - box.x) < 0.5) break;
    box = next;
  }
  return { x: box.x + box.width / 2, y: box.y + box.height * height };
};

/**
 * Waits until a tap at `point` would reach the button called `name`, and a moment more.
 * It looks at every frame: Playwright's own waits look less and less often, and could
 * come back after the moment the app ignores the button for.
 */
async function comesUnder(page: Page, point: { x: number; y: number }, name: string) {
  await page.waitForFunction(
    ({ x, y, name }) => {
      const button = document.elementFromPoint(x, y)?.closest('[role="button"], button');
      const label = button?.getAttribute('aria-label') ?? button?.textContent;
      return label?.replace(/\s+/g, ' ') === name;
    },
    { ...point, name },
    { polling: 'raf' },
  );
  await page.waitForTimeout(SECOND_TAP_MS);
}

/**
 * Taps `first`, then taps the same point again once `second` has come under it.
 * Returns what the second tap sent, and then taps it once more, as a driver or a
 * customer who means to.
 */
async function doubleTap(
  page: Page,
  state: State,
  first: Locator,
  /** The name of the button that comes under the finger. */
  second: string,
  delay: number,
  /** Where down `first` the finger is: 0 at its top, 1 at its bottom. */
  height = 0.5,
) {
  const point = await pointOn(first, height);
  // The first tap is a meant one, on a button that has been there a while.
  await page.waitForTimeout(LATER_MS);
  state.delay = delay;
  state.sent = [];
  await page.mouse.click(point.x, point.y);
  await comesUnder(page, point, second);
  const [firstSent, ...more] = state.sent;
  expect(more).toEqual([]);
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(LATER_MS);
  const unwanted = state.sent.slice(firstSent === undefined ? 0 : 1);
  expect(unwanted, 'sent by the second tap').toEqual([]);
  // Nothing was queued, and a tap that is meant works.
  state.delay = 0;
  state.sent = [];
  await page.mouse.click(point.x, point.y);
  await expect.poll(() => state.sent.length, 'sent by a later tap').toBe(1);
}

/** The driver on the request's screen, having offered `fare` (or nothing yet). */
async function offerScreen(browser: Browser, offered?: number, viewport = PHONE) {
  const app = await signedIn(browser, 'driver', viewport);
  app.state.offers = offered === undefined ? [] : [offer(1, offered)];
  await app.open();
  await app.page.getByRole('switch').click();
  await app.page.getByRole('button', { name: /Avenue Habib/ }).click();
  return app;
}

test('Withdraw, then Accept under the finger', async ({ browser }) => {
  // A phone with a browser's address bar above the page: the bottom bar comes over the lower
  // half of "Withdraw offer". At 640px high it starts just under it.
  const { context, page, state, button } = await offerScreen(browser, 90, SHORT_PHONE);
  try {
    await expect(button('Withdraw offer')).toBeVisible();
    await doubleTap(page, state, button('Withdraw offer'), 'Accept 85 TND', 50, 0.75);
  } finally {
    await context.close();
  }
});

test('Withdraw, then Offer again under the finger', async ({ browser }) => {
  const { context, page, state, button } = await offerScreen(browser);
  try {
    // The amount picked stays picked, so the button is ready again after the withdrawal.
    await page.getByRole('radio', { name: 'Counter-offer 90 TND' }).click();
    await page.waitForTimeout(LATER_MS);
    await button('Offer 90').click();
    await expect(button('Withdraw offer')).toBeVisible();
    await doubleTap(page, state, button('Withdraw offer'), 'Offer 90', 300, 0.2);
  } finally {
    await context.close();
  }
});

test('Offer, then Withdraw under the finger', async ({ browser }) => {
  const { context, page, state, button } = await offerScreen(browser);
  try {
    await page.getByRole('radio', { name: 'Counter-offer 90 TND' }).click();
    await doubleTap(page, state, button('Offer 90'), 'Withdraw offer', 600, 0.85);
  } finally {
    await context.close();
  }
});

test('a job step, then the next one under the finger', async ({ browser }) => {
  const { context, page, state, button, open } = await signedIn(browser, 'driver');
  try {
    state.job = job('accepted');
    await open();
    await button('View job').click();
    await doubleTap(page, state, button('Start driving'), "I've arrived", 100);
  } finally {
    await context.close();
  }
});

test("Decline, then the next driver's Decline under the finger", async ({ browser }) => {
  const { context, page, state, button, open } = await signedIn(browser, 'customer');
  try {
    state.active = request('open');
    state.offers = [offer(1, 85, 'Ali Ben Amor'), offer(2, 90, 'Sami Gharbi'), offer(3, 95)];
    await open();
    await button('View your request').click();
    const decline = button('Decline').first();
    const point = await pointOn(decline);
    await page.waitForTimeout(LATER_MS);
    state.delay = 200;
    state.sent = [];
    await page.mouse.click(point.x, point.y);
    // The next driver moves up into the declined one's place.
    await page.waitForFunction(() => !document.body.innerText.includes('Ali Ben Amor'), null, {
      polling: 'raf',
    });
    await comesUnder(page, point, 'Decline');
    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(LATER_MS);
    expect(state.sent).toEqual([`/offers/${offer(1, 85).id}/decline`]);
    await page.mouse.click(point.x, point.y);
    await expect.poll(() => state.sent.length, 'sent by a later tap').toBe(2);
  } finally {
    await context.close();
  }
});

test('the payment question turns up under the finger', async ({ browser }) => {
  const { context, page, state, button, open } = await signedIn(browser, 'customer');
  /** The trip on its way, then completed while its screen is open. */
  const complete = async (tap?: { x: number; y: number }) => {
    state.active = { ...job('towing'), customer: undefined };
    await open();
    await button('View your request').click();
    await expect(page.getByText(/The vehicle is on the truck/)).toBeVisible();
    await expect(button('Yes, I paid')).toHaveCount(0);
    state.sent = [];
    state.active = completed;
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    if (!tap) return void (await expect(button('Yes, I paid')).toBeVisible());
    await comesUnder(page, tap, 'Yes, I paid');
    await page.mouse.click(tap.x, tap.y);
  };
  try {
    await complete();
    const point = await pointOn(button('Yes, I paid'));
    // The same again, with the customer tapping there as the trip completes.
    await complete(point);
    await page.waitForTimeout(LATER_MS);
    expect(state.sent).toEqual([]);
    await page.mouse.click(point.x, point.y);
    await expect.poll(() => state.sent.length, 'sent by a later tap').toBe(1);
  } finally {
    await context.close();
  }
});

test('Next, then Send request under the finger', async ({ browser }) => {
  const { context, page, state, button } = await signedIn(browser, 'customer');
  try {
    await page.route(/api\.mapbox\.com\/search\//, (route) =>
      route.fulfill({
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [10.3247, 36.8782] },
              properties: {
                mapbox_id: 'marsa',
                full_address: 'La Marsa, Tunis',
                name: 'La Marsa',
                coordinates: { latitude: 36.8782, longitude: 10.3247 },
              },
            },
          ],
        }),
      }),
    );
    await button('Request a tow').click();
    await expect(button('Confirm pickup')).toBeEnabled({ timeout: 30_000 });
    await button('Confirm pickup').click();
    await page.locator('[aria-label="Where should it go?"]:visible').fill('marsa');
    await page.getByRole('button', { name: /Marsa/ }).first().click();
    await page.getByRole('radio', { name: 'Car', exact: true }).click();
    await page.getByRole('radio', { name: 'Breakdown', exact: true }).click();
    await doubleTap(page, state, button('Next'), 'Send request · 85 TND', 100);
  } finally {
    await context.close();
  }
});
