import { readFileSync } from 'node:fs';

import { expect, type Page, test, type WebSocketRoute } from '@playwright/test';

import { stubMap } from './mapStub';

// The button that brings the markers back after the map was moved (#239), on the
// customer's live trip on a small phone, in French and Arabic. The API and its socket
// are answered in the browser; it needs the customer web app and the Auth emulator.
const CUSTOMER_URL = (process.env.E2E_CUSTOMER_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const API_ORIGIN = new URL(process.env.E2E_API_URL ?? 'http://localhost:3000').origin;
const AUTH_EMULATOR = (process.env.E2E_AUTH_EMULATOR ?? 'http://127.0.0.1:9099').replace(/\/$/, '');
const SHOTS_DIR = process.env.E2E_SHOTS_DIR;

const PHONE = { width: 360, height: 640 };
const PASSWORD = 'Passw0rd!e2e';
const run = Date.now().toString(36);
const TRIP_ID = '7b0c8f2e-5d1a-4c3b-9e6f-2a1b3c4d5e6f';
const PICKUP = { latitude: 36.8065, longitude: 10.1815, address: 'Avenue Habib Bourguiba, Tunis' };

const label = (code: string) =>
  (
    JSON.parse(readFileSync(`apps/mobile/src/i18n/locales/${code}/map.json`, 'utf8')) as {
      recenter: string;
    }
  ).recenter;

/** Answers the customer app's API, and hands over its socket once it has signed in on it. */
async function mockApi(page: Page) {
  const trip = {
    id: TRIP_ID,
    status: 'assigned',
    tripStage: 'en_route',
    pickup: PICKUP,
    dropoff: { latitude: 36.8782, longitude: 10.3247, address: 'La Marsa, Tunis' },
    vehicleType: 'car',
    problemType: 'breakdown',
    distanceM: 18_400,
    suggestedFare: 80,
    proposedFare: 85,
    agreedFare: 85,
    createdAt: new Date().toISOString(),
    assignedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    driver: {
      fullName: 'Karim Ben Salah',
      phone: '+21655666777',
      truckType: 'flatbed',
      plateNumber: '123 TU 4567',
    },
    driverLocation: { latitude: 36.82, longitude: 10.2, updatedAt: new Date().toISOString() },
    etaMin: 9,
  };
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
  };
  await page.route(
    (url) => url.origin === API_ORIGIN,
    (route) => {
      const { pathname } = new URL(route.request().url());
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const body =
        pathname === '/me'
          ? {
              id: '0b5c1d2e-3f4a-4b6c-8d7e-9f0a1b2c3d4e',
              email: 'e2e-recenter@example.com',
              customerProfile: { fullName: 'Amine Trabelsi', phone: '+21622333444' },
              driverProfile: null,
            }
          : pathname === '/tow-requests/active'
            ? trip
            : pathname === '/tow-requests'
              ? { items: [], nextCursor: null }
              : null;
      return route.fulfill({
        status: body ? 200 : 404,
        contentType: 'application/json',
        headers,
        body: JSON.stringify(body ?? { message: 'not found' }),
      });
    },
  );
  let socket: WebSocketRoute | undefined;
  await page.routeWebSocket(
    (url) => url.host === new URL(API_ORIGIN).host && url.pathname === '/ws',
    (ws) => {
      ws.onMessage(() => {
        socket = ws;
        ws.send(JSON.stringify({ type: 'auth.ok' }));
      });
    },
  );
  return {
    connected: () => expect.poll(() => !!socket).toBe(true),
    moveTruck: (latitude: number, longitude: number) =>
      socket!.send(
        JSON.stringify({
          type: 'driver.location',
          requestId: TRIP_ID,
          location: { latitude, longitude },
          etaMin: 9,
        }),
      ),
  };
}

const box = async (page: Page, selector: string) =>
  (await page.locator(`${selector} >> visible=true`).first().boundingBox())!;

/** The markers' boxes, once the camera has stopped. */
async function markers(page: Page) {
  const read = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.mapboxgl-marker')].map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return { x: Math.round(x), y: Math.round(y), width, height };
      }),
    );
  let last = '';
  await expect
    .poll(async () => {
      const before = last;
      await page.waitForTimeout(300);
      last = JSON.stringify(await read());
      return last === before;
    })
    .toBe(true);
  return read();
}

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Both markers between the top bar and the sheet. */
async function expectMarkersInView(page: Page) {
  const sheet = await box(page, '[data-testid="map-sheet-panel"]');
  const bar = await box(page, '[data-testid="map-top-row"]');
  await expect
    .poll(async () => {
      const all = await markers(page);
      return (
        all.length === 2 &&
        all.every(
          (m) =>
            m.x >= 0 &&
            m.x + m.width <= PHONE.width &&
            m.y >= bar.y + bar.height &&
            m.y + m.height <= sheet.y,
        )
      );
    })
    .toBe(true);
}

for (const code of ['fr', 'ar'] as const) {
  test(`re-center the live trip after a drag, ${code}`, async ({ browser }) => {
    const email = `e2e-recenter-${code}-${run}@example.com`;
    const account = (endpoint: string, body: object) =>
      fetch(
        `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:${endpoint}?key=fake-api-key`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
    const signUp = await account('signUp', { email, password: PASSWORD, returnSecureToken: true });
    expect(signUp.status).toBe(200);
    const { idToken } = (await signUp.json()) as { idToken: string };
    const context = await browser.newContext({ locale: 'en-US', viewport: PHONE });
    try {
      const page = await context.newPage();
      await stubMap(page, 'light');
      const api = await mockApi(page);
      await page.addInitScript((language) => {
        window.localStorage.setItem('depanini.languagePreference', language);
      }, code);
      await page.goto(CUSTOMER_URL);
      await page.locator('input:visible').nth(0).fill(email, { timeout: 120_000 });
      await page.locator('input:visible').nth(1).fill(PASSWORD);
      await page.keyboard.press('Enter');
      // From the home screen, as a user does: a link to the trip lands on home while the
      // account loads.
      await page.locator('[data-testid="map-sheet-footer"] [role="button"]').click();
      await api.connected();

      const button = page.getByRole('button', { name: label(code), exact: true });
      await expect(page.locator('.mapboxgl-marker')).toHaveCount(2);
      await expectMarkersInView(page);
      await expect(button).toHaveCount(0);

      // A drag on the free part of the map, between the top bar and the sheet.
      await page.mouse.move(180, 110);
      await page.mouse.down();
      await page.mouse.move(180, 190, { steps: 8 });
      await page.mouse.up();
      await expect(button).toBeVisible();

      const place = (await button.boundingBox())!;
      expect(place.width).toBeGreaterThanOrEqual(44);
      expect(place.height).toBeGreaterThanOrEqual(44);
      // At the end side: the right, mirrored in Arabic.
      expect(place.x + place.width / 2 > PHONE.width / 2).toBe(code !== 'ar');
      for (const other of [
        '[data-testid="map-sheet-panel"]',
        '[data-testid="map-top-row"] [role="button"]',
        '.mapboxgl-ctrl-logo',
      ]) {
        expect(overlaps(place, await box(page, other)), other).toBe(false);
      }
      // The info button is there only with real tiles.
      for (const info of await page.locator('.mapboxgl-ctrl-attrib >> visible=true').all()) {
        expect(overlaps(place, (await info.boundingBox())!), 'info button').toBe(false);
      }

      // The truck drives away: the map stays where the user left it.
      const left = await markers(page);
      api.moveTruck(36.86, 10.1);
      const after = await markers(page);
      expect(after.filter((m) => left.some((l) => l.x === m.x && l.y === m.y))).toHaveLength(1);
      if (SHOTS_DIR) await page.screenshot({ path: `${SHOTS_DIR}/recenter-${code}-moved.png` });

      // A double click, as a hand makes it: the button is gone for the second click, which must
      // neither zoom the map nor leave it short of the markers.
      await button.click();
      await page.waitForTimeout(120);
      await page.mouse.down({ clickCount: 2 });
      await page.mouse.up({ clickCount: 2 });
      // Long enough for a zoom to start, which would bring the button back.
      await page.waitForTimeout(1_000);

      await expect(button).toHaveCount(0);
      await expectMarkersInView(page);
      if (SHOTS_DIR) await page.screenshot({ path: `${SHOTS_DIR}/recenter-${code}-after.png` });

      // Following again: the truck drives on and the map goes with it.
      api.moveTruck(36.76, 10.3);
      await expectMarkersInView(page);
      await expect(button).toHaveCount(0);

      // One notch of a mouse wheel is a zoom by the user too.
      await page.mouse.move(180, 130);
      await page.mouse.wheel(0, -100);
      await expect(button).toBeVisible();
    } finally {
      await context.close();
      expect((await account('delete', { idToken })).status).toBe(200);
    }
  });
}
