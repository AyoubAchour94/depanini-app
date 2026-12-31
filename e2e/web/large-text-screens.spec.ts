import { readFileSync } from 'node:fs';

import { expect, type Locator, type Page, type Route, test } from '@playwright/test';

import { estimateRoadDistanceM, fareBounds, suggestFare } from '../../packages/shared/src/fare';
import { TUNISIA_BOUNDS } from '../../packages/shared/src/geo';

import { clickSettled } from './clickSettled';
import { enlargeText, layoutProblems, scrollTo } from './layout';
import { stubMap } from './mapStub';

// The driver profile form and verification, request details, the active request,
// the driver's job, the trip summaries and past trips, "report a problem" and Account
// on a small phone, in English, French and Arabic, at normal and larger text: nothing
// overlaps, clips, breaks a word or hides a name, and every control is a 44px
// target (#199, #207). The API is answered in the
// browser, so every state can be shown; it needs both web apps and the Auth
// emulator. E2E_SHOTS_DIR also writes a screenshot of each screen.
const CUSTOMER_URL = (process.env.E2E_CUSTOMER_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const DRIVER_URL = (process.env.E2E_DRIVER_URL ?? 'http://localhost:8082').replace(/\/$/, '');
const API_ORIGIN = new URL(process.env.E2E_API_URL ?? 'http://localhost:3000').origin;
const AUTH_EMULATOR = (process.env.E2E_AUTH_EMULATOR ?? 'http://127.0.0.1:9099').replace(/\/$/, '');
const SHOTS_DIR = process.env.E2E_SHOTS_DIR;

const PHONE = { width: 360, height: 640 };
/** Wide enough for each uploaded page and its "Remove page" link to share a line. */
const WIDE_PHONE = { width: 430, height: 932 };
/** How much the second pass enlarges every text, like a large system font. */
const LARGE_TEXT = 1.6;
/** The screens where a price has the least room are checked at this size too. */
const LARGEST_TEXT = 2;
/** Long, as many Tunisian names are: it must stay readable. */
const DRIVER_NAME = 'Abderrahmane Ben Abdallah';
/** A name of 45 letters with no space to break at (#229). */
const UNBROKEN_NAME = 'Abderrahmanebenabdallahelmouradielhammamiabcd';
const PASSWORD = 'Passw0rd!e2e';
const run = Date.now().toString(36);
const TUNIS = { latitude: 36.8065, longitude: 10.1815 };
const TRIP_ID = '7b0c8f2e-5d1a-4c3b-9e6f-2a1b3c4d5e6f';
/** The dearest a tow can be priced: across the whole country, the largest vehicle. */
const HIGHEST_FARE = fareBounds(
  suggestFare(
    estimateRoadDistanceM(
      { latitude: TUNISIA_BOUNDS.minLatitude, longitude: TUNISIA_BOUNDS.minLongitude },
      { latitude: TUNISIA_BOUNDS.maxLatitude, longitude: TUNISIA_BOUNDS.maxLongitude },
    ),
    'suv_van',
  ),
).max;
const LANGUAGES = ['en', 'fr', 'ar'] as const;
type Language = (typeof LANGUAGES)[number];

type Messages = Record<string, any>;
const copy = (code: Language, file: string) =>
  JSON.parse(readFileSync(`apps/mobile/src/i18n/locales/${code}/${file}.json`, 'utf8')) as Messages;

const PICKUP = { ...TUNIS, address: 'Avenue Habib Bourguiba 42, 1001 Tunis, Tunisie' };
const DROPOFF = {
  latitude: 36.8782,
  longitude: 10.3247,
  address: 'Avenue de la Liberté 12, 2078 La Marsa, Tunisie',
};
/** Addresses far longer than a line, as each of the languages' users may have them. */
const LONG_ADDRESSES = {
  latin: {
    pickup:
      'Boulevard du 7 Novembre, Résidence les Jardins de Carthage Bloc B, 2016 Carthage, Tunisie',
    dropoff:
      'Garage Ben Abdallah et Fils, Zone Industrielle de la Charguia 2 Rue 8612, 2035 Tunis, Tunisie',
  },
  arabic: {
    pickup: 'شارع الطيب المهيري إقامة حدائق قرطاج العمارة ب المدخل الثالث, 2016 قرطاج, تونس',
    dropoff: 'ورشة الإخوة بن عبد الله للميكانيك بالمنطقة الصناعية الشرقية الثانية, 2035 تونس, تونس',
  },
};
type Addresses = (typeof LONG_ADDRESSES)['latin'];
/** The street and area of an address, as the short route shows it. */
const short = (address: string) =>
  address
    .split(', ')
    .slice(0, 2)
    .map((part) => part.replace(/^\d{4} /, ''))
    .join(', ');
const minutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();

const request = (status: string, extra: object = {}) => ({
  id: TRIP_ID,
  status,
  pickup: PICKUP,
  dropoff: DROPOFF,
  vehicleType: 'car',
  problemType: 'breakdown',
  note: 'Front left wheel is stuck',
  distanceM: 18_400,
  suggestedFare: 80,
  proposedFare: 85,
  createdAt: minutes(-2),
  expiresAt: minutes(14),
  ...extra,
});
const assigned = (tripStage: string, extra: object = {}) =>
  request('assigned', {
    tripStage,
    agreedFare: 85,
    assignedAt: minutes(-6),
    ...extra,
  });
// The driver is there: cancelling now needs a reason.
const ofCustomer = assigned('arrived', {
  driver: {
    fullName: DRIVER_NAME,
    phone: '+21655666777',
    truckType: 'flatbed',
    plateNumber: '123 TU 4567',
  },
});
const job = (tripStage: string) =>
  assigned(tripStage, { customer: { fullName: 'Amine Trabelsi', phone: '+21622333444' } });
const completed = request('completed', {
  agreedFare: 85,
  expiresAt: minutes(-30),
  completedAt: minutes(-10),
});
const offer = {
  id: '11111111-1111-4111-8111-111111111111',
  requestId: TRIP_ID,
  fare: 95,
  etaMin: 11,
  distanceToPickupM: 5_200,
  status: 'pending',
  expiresAt: minutes(3),
  createdAt: minutes(-1),
  driver: {
    fullName: DRIVER_NAME,
    truckType: 'wheel_lift',
    rating: { average: 4.8, count: 37 },
  },
};
// The same fare as the customer's, so the other tag shows too.
const matchingOffer = {
  ...offer,
  id: '33333333-3333-4333-8333-333333333333',
  fare: 85,
  driver: { ...offer.driver, fullName: 'Mohamed Ali Chaabouni', rating: { count: 1 } },
};
const nearby = {
  id: TRIP_ID,
  pickup: PICKUP,
  dropoff: DROPOFF,
  vehicleType: 'suv_van',
  problemType: 'out_of_fuel',
  note: 'Front left wheel is stuck',
  distanceM: 18_400,
  distanceToPickupM: 5_200,
  proposedFare: 85,
  suggestedFare: 80,
  minFare: 64,
  maxFare: 240,
  createdAt: minutes(-2),
  expiresAt: minutes(14),
  customer: { rating: { average: 4.6, count: 12 } },
  myOffer: null,
};
// Over and paid: the summaries, the past trip, its receipt and the rating form.
const paid = {
  ...completed,
  assignedAt: minutes(-60),
  enRouteAt: minutes(-55),
  arrivedAt: minutes(-40),
  towingAt: minutes(-30),
  payment: { status: 'driver_confirmed', amountTnd: 85, receiptNo: 'DPN-2026-000123' },
};
const receipt = {
  receiptNo: 'DPN-2026-000123',
  completedAt: paid.completedAt,
  pickup: PICKUP,
  dropoff: DROPOFF,
  distanceM: 18_400,
  vehicleType: 'suv_van',
  problemType: 'out_of_fuel',
  agreedFare: 85,
  method: 'cash',
  driver: { fullName: DRIVER_NAME, truckType: 'wheel_lift' },
  customer: { fullName: 'Amine Trabelsi' },
};
// An answered report, which still leaves room for another.
const reports = [
  {
    id: '44444444-4444-4444-8444-444444444444',
    requestId: TRIP_ID,
    category: 'vehicle_damage',
    note: 'Scratch on the left door',
    status: 'resolved',
    resolutionNote: 'Checked with the driver',
    createdAt: minutes(-8),
    resolvedAt: minutes(-7),
  },
];
const rating = { mine: null, otherSideRated: false, canRate: true, deadline: minutes(10_000) };

const CUSTOMER_PROFILE = { fullName: 'Amine Trabelsi', phone: '+21622333444' };
const DRIVER_PROFILE = {
  fullName: 'Karim Ben Salah',
  phone: '+21655666777',
  truckType: 'flatbed',
  plateNumber: '123 TU 4567',
};

// Several pages of one kind: their "Remove page" links are stacked. The registration
// has the longest name of the documents.
const pagesOf = (kind: string, digit: number) =>
  [1, 2, 3].map((n) => ({
    id: `22222222-2222-4222-8222-222222222${digit}${digit}${n}`,
    kind,
    page: n,
    contentType: 'image/jpeg',
    sizeBytes: 1_200_000,
    createdAt: minutes(-5),
  }));
const verification = {
  status: 'unsubmitted',
  documents: [...pagesOf('licence', 1), ...pagesOf('registration', 2)],
  missingKinds: ['insurance', 'national_id'],
};
const rejected = {
  ...verification,
  status: 'rejected',
  rejectionReason: 'The photo of the registration is blurred',
  missingKinds: [],
};

/** Every person the mocked API names. */
const NAMES = new RegExp(
  [DRIVER_NAME, CUSTOMER_PROFILE.fullName, DRIVER_PROFILE.fullName, 'Mohamed Ali Chaabouni'].join(
    '|',
  ),
  'g',
);

/** What the browser-side API answers; a screen sets it before opening. */
interface ApiState {
  profile: boolean;
  active: unknown;
  job: unknown;
  verification?: unknown;
  email?: string;
  /** Everyone is called `UNBROKEN_NAME`. */
  unbrokenNames?: boolean;
  /** The addresses of every request, instead of the usual ones. */
  addresses?: Addresses;
  /** How the driver's offer on the nearby request ended, if there is one. */
  offerStatus?: 'declined' | 'expired' | 'withdrawn';
  /** The customer's fare on the nearby request, instead of the usual one. */
  fare?: number;
  /** The short title, "Car · Breakdown", instead of the long one. */
  shortTitle?: boolean;
  /** The status the API refuses the driver's offers with. */
  refuse?: number;
  /** The fares of the offers the driver app sent. */
  sent?: number[];
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

async function mockApi(page: Page, app: 'customer' | 'driver', state: ApiState) {
  const json = (route: Route, body: unknown, status = 200) => {
    let text = JSON.stringify(body);
    if (state.unbrokenNames) text = text.replace(NAMES, UNBROKEN_NAME);
    if (state.addresses) {
      text = text
        .replaceAll(PICKUP.address, state.addresses.pickup)
        .replaceAll(DROPOFF.address, state.addresses.dropoff);
    }
    return route.fulfill({
      status,
      contentType: 'application/json',
      headers: CORS,
      body: text,
    });
  };
  const maybe = (route: Route, body: unknown) =>
    body === null ? route.fulfill({ status: 204, headers: CORS }) : json(route, body);

  await page.route(new RegExp(`^${API_ORIGIN.replace(/[.]/g, '\\.')}/`), (route) => {
    const { pathname } = new URL(route.request().url());
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: CORS });
    }
    if (pathname === '/me') {
      return json(route, {
        id: '0b5c1d2e-3f4a-4b6c-8d7e-9f0a1b2c3d4e',
        email: state.email ?? 'e2e-large-text@example.com',
        customerProfile: app === 'customer' && state.profile ? CUSTOMER_PROFILE : null,
        driverProfile: app === 'driver' && state.profile ? DRIVER_PROFILE : null,
      });
    }
    if (pathname === '/tow-requests/active') return maybe(route, state.active);
    if (pathname === '/driver/job') return maybe(route, state.job);
    if (pathname === '/driver/verification' && state.verification) {
      return json(route, state.verification);
    }
    if (pathname === '/tow-requests' || pathname === '/driver/jobs') {
      return json(route, { items: [paid], nextCursor: null });
    }
    if (pathname === '/tow-requests/estimate') {
      return json(route, { distanceM: 18_400, suggestedFare: 85, minFare: 68, maxFare: 255 });
    }
    if (pathname === `/tow-requests/${TRIP_ID}`) return json(route, paid);
    if (pathname === `/tow-requests/${TRIP_ID}/offers`) {
      if (route.request().method() === 'POST') {
        state.sent?.push(route.request().postDataJSON().fare);
        return state.refuse ? json(route, {}, state.refuse) : json(route, offer);
      }
      return json(route, [matchingOffer, offer]);
    }
    if (pathname === `/tow-requests/${TRIP_ID}/receipt`) return json(route, receipt);
    if (pathname === `/tow-requests/${TRIP_ID}/rating`) return json(route, rating);
    if (pathname === '/driver/presence') {
      return json(route, { online: true, updatedAt: new Date().toISOString() });
    }
    if (pathname === '/driver/requests/nearby') {
      return json(route, [
        {
          ...nearby,
          ...(state.shortTitle && { vehicleType: 'car', problemType: 'breakdown' }),
          ...(state.fare && { proposedFare: state.fare, maxFare: HIGHEST_FARE }),
        },
      ]);
    }
    if (pathname === '/driver/offers/active') {
      return json(route, state.offerStatus ? [{ ...offer, status: state.offerStatus }] : []);
    }
    if (pathname === '/driver/job/complete') {
      state.job = null;
      return json(route, paid);
    }
    if (pathname.endsWith('/reports')) return json(route, reports);
    return json(route, { message: 'not found' }, 404);
  });
  // No live socket: the screens read what is above.
  await page.routeWebSocket(
    (url) => url.host === new URL(API_ORIGIN).host && url.pathname === '/ws',
    () => {},
  );
}

async function emulator(endpoint: string, body: object) {
  const res = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:${endpoint}?key=fake-api-key`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
  );
  expect(res.status, `emulator ${endpoint}`).toBe(200);
  return (await res.json()) as { idToken: string };
}

/** The plate's parts in the order they are drawn, left to right. */
const plateOrder = (line: Locator) =>
  line.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const at: [number, string][] = [];
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      for (const part of node.data.matchAll(/123|TU|4567/g)) {
        const range = document.createRange();
        range.setStart(node, part.index);
        range.setEnd(node, part.index + part[0].length);
        const box = range.getBoundingClientRect();
        at.push([box.top * 10_000 + box.left, part[0]]);
      }
    }
    return at.sort((a, b) => a[0] - b[0]).map(([, part]) => part);
  });

/** Drags the map sheet to its highest snap point, where its content scrolls. */
async function openSheet(page: Page) {
  const grabber = page.locator('[data-testid="map-sheet-grabber"]:visible');
  const card = page.locator('[data-testid="map-sheet-panel"]:visible');
  // The home screen has a sheet too: wait until it has made way for this one.
  await expect(grabber).toHaveCount(1);
  await expect(grabber).toBeVisible();
  let last = -1;
  for (let i = 0; i < 4; i += 1) {
    const box = (await grabber.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, 0, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(600);
    const { height } = (await card.boundingBox())!;
    if (Math.abs(height - last) < 1) return;
    last = height;
  }
}

/** A screenshot per screenful, scrolling every scrolling area together. */
async function shoot(page: Page, name: string, { scroll = true } = {}) {
  if (!SHOTS_DIR) return;
  if (!scroll) return void (await page.screenshot({ path: `${SHOTS_DIR}/${name}.png` }));
  await scrollTo(page, 'top');
  for (let part = 1; part <= 8; part += 1) {
    await page.screenshot({ path: `${SHOTS_DIR}/${name}-${part}.png` });
    const moved = await page.evaluate(() => {
      let any = false;
      for (const el of document.querySelectorAll('*')) {
        if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
        const before = el.scrollTop;
        el.scrollTop += el.clientHeight * 0.8;
        any ||= el.scrollTop > before + 1;
      }
      return any;
    });
    if (!moved) break;
  }
  await scrollTo(page, 'top');
}

/**
 * A price or a plate is held together by layout alone: what is copied from the page,
 * and what a screen reader is given, has ordinary spaces.
 */
async function expectPlainSpaces(page: Page, where: string) {
  const read = await page.evaluate(() => [
    document.body.innerText,
    ...[...document.querySelectorAll('[aria-label]')].map((el) => el.getAttribute('aria-label')!),
  ]);
  expect
    .soft(
      read.filter((value) => /\d\u00a0TND|TU\u00a0|\u00a0[?!:;»]/.test(value)),
      `${where}, non-breaking spaces`,
    )
    .toEqual([]);
}

/** How many lines a text takes. */
const lineCount = (target: Locator) =>
  target.evaluate((el) =>
    Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)),
  );

/** Whether all of `target` is drawn inside `box`. */
async function expectWithin(target: Locator, box: Locator, what: string) {
  const inner = (await target.boundingBox())!;
  const outer = (await box.boundingBox())!;
  expect.soft(inner.y, `${what}, top`).toBeGreaterThanOrEqual(outer.y - 0.5);
  expect
    .soft(inner.y + inner.height, `${what}, bottom`)
    .toBeLessThanOrEqual(outer.y + outer.height + 0.5);
}

/**
 * The offer screen as it opens, nothing dragged or scrolled: the fare, both addresses,
 * the counter-offer amounts, the button that sends one and Accept are all there. Picking
 * an amount and sending it works from here, and neither Accept nor an amount moves (#229).
 */
async function checkOfferFirstView(page: Page, code: Language, state: ApiState, where: string) {
  const driver = copy(code, 'driver');
  const content = page.locator('[data-testid="map-sheet-content"]:visible');
  const footer = page.locator('[data-testid="map-sheet-footer"]:visible');
  const accept = footer.getByRole('button');
  await expect(page.getByRole('radio').first()).toBeVisible();
  // The sheet grows into place.
  await page.waitForTimeout(800);
  await shoot(page, `${where}-first`, { scroll: false });
  await expect(accept, `${code}: Accept alone at the bottom`).toHaveCount(1);
  await expectWithin(accept, page.locator('body'), `${code} Accept`);
  const proposed = state.fare ?? nearby.proposedFare;
  const counter = proposed + 5;
  const fare = content.getByText(new RegExp(`^\u200f?${proposed}\\sTND$`)).first();
  await expectWithin(fare, content, `${code} fare`);
  const chips = content.getByRole('radio');
  await expect(chips).toHaveCount(3);
  for (const chip of await chips.all()) await expectWithin(chip, content, `${code} amount`);
  // Both addresses, above the amounts and read before them.
  const addresses = state.addresses ?? { pickup: PICKUP.address, dropoff: DROPOFF.address };
  const stops = content.getByTestId('route-summary').getByRole('group');
  await expect(stops).toHaveCount(2);
  for (const [i, end] of (['pickup', 'dropoff'] as const).entries()) {
    await expect(stops.nth(i)).toHaveAccessibleName(
      `${driver[`${end}Label`]}, ${short(addresses[end])}`,
    );
    await expectWithin(stops.nth(i), content, `${code} ${end} address`);
    // On one line each, so that a long one leaves the amounts where they are.
    expect((await stops.nth(i).boundingBox())!.height, `${code} ${end} line`).toBeLessThan(30);
  }
  const first = (target: Locator) => target.boundingBox().then((box) => box!.y);
  expect(await first(stops.nth(1)), `${code} addresses before amounts`).toBeLessThan(
    await first(chips.first()),
  );
  const offering = (amount: number) =>
    content.getByRole('button', {
      name: driver.offerFor.replace('{{fare}}', String(amount)),
      exact: true,
    });
  await expect(offering(proposed)).toBeDisabled();
  await expectWithin(offering(proposed), content, `${where} Offer button`);

  const before = await accept.boundingBox();
  // Where each amount is: a picked one is in bold, up to a pixel wider with four digits.
  const places = async () =>
    Promise.all(
      (await chips.all()).map(async (chip) => {
        const { x, y } = (await chip.boundingBox())!;
        return [Math.round(x), Math.round(y)];
      }),
    );
  const amounts = await places();
  await chips.first().click();
  await expect(offering(counter)).toBeEnabled();
  await expectWithin(offering(counter), content, `${where} Offer button after picking`);
  expect.soft(await accept.boundingBox(), `${code} Accept after picking`).toEqual(before);
  const moved = (await places()).map(([x, y], i) =>
    Math.max(Math.abs(x! - amounts[i]![0]!), Math.abs(y! - amounts[i]![1]!)),
  );
  expect.soft(Math.max(...moved), `${where} amounts after picking`).toBeLessThanOrEqual(1);
  await shoot(page, `${where}-picked`, { scroll: false });
  state.sent = [];
  await offering(counter).click();
  await expect.poll(() => state.sent, `${code} counter-offer sent`).toEqual([counter]);
  if (!state.refuse) return;

  // Refused: why takes the label's place, and the button is still all there.
  const why = state.refuse === 400 ? driver.fareRejected : driver.sendFailed;
  await expect(content.getByText(why, { exact: true })).toBeVisible();
  await expect(offering(counter)).toBeEnabled();
  await shoot(page, `${where}-refused`, { scroll: false });
  await expectWithin(content.getByText(why, { exact: true }), content, `${where} why`);
  await expectWithin(offering(counter), content, `${where} Offer button after a refusal`);
  expect.soft(await accept.boundingBox(), `${where} Accept after a refusal`).toEqual(before);
}

/** The arrow of the map's back button is drawn inside its circle, itself a 44px target. */
async function expectArrowInCircle(page: Page, code: Language, where: string) {
  const back = page.getByRole('button', { name: copy(code, 'common').back, exact: true });
  const problems = await back.locator('visible=true').evaluate((button) => {
    const circle = button.getBoundingClientRect();
    const out = [...button.querySelectorAll('*')].filter((part) => {
      const box = part.getBoundingClientRect();
      return (
        box.left < circle.left - 0.5 ||
        box.right > circle.right + 0.5 ||
        box.top < circle.top - 0.5 ||
        box.bottom > circle.bottom + 0.5
      );
    });
    return { out: out.length, small: Math.min(circle.width, circle.height) < 43.5 };
  });
  expect.soft(problems, `${where}, back arrow`).toEqual({ out: 0, small: false });
}

/** Enlarges a screen `check` has just seen further, to the largest size, and checks it again. */
async function checkLargest(page: Page, where: string) {
  await enlargeText(page, LARGEST_TEXT / LARGE_TEXT);
  await openSheet(page);
  await page.waitForTimeout(500);
  await shoot(page, `${where}-largest`);
  await expect
    .soft(async () => expect(await layoutProblems(page)).toEqual([]), `${where}, largest text`)
    .toPass({ timeout: 3_000 });
}

/** Checks the screen in view at normal and at larger text. Reload before the next screen. */
async function check(
  page: Page,
  where: string,
  {
    sheet = false,
    atNormal,
    mayBreak,
  }: { sheet?: boolean; atNormal?: () => Promise<void>; mayBreak?: string } = {},
) {
  if (sheet) await openSheet(page);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  await shoot(page, `${where}-normal`);
  // Soft, so one run lists every screen that is wrong.
  await expect
    .soft(
      async () => expect(await layoutProblems(page, { mayBreak })).toEqual([]),
      `${where}, normal text`,
    )
    .toPass({ timeout: 3_000 });
  await expectPlainSpaces(page, where);
  await atNormal?.();
  await enlargeText(page, LARGE_TEXT);
  if (sheet) await openSheet(page);
  await page.waitForTimeout(500);
  await shoot(page, `${where}-large`);
  await expect
    .soft(
      async () => expect(await layoutProblems(page, { mayBreak })).toEqual([]),
      `${where}, large text`,
    )
    .toPass({ timeout: 3_000 });
}

for (const app of ['customer', 'driver'] as const) {
  for (const code of LANGUAGES) {
    test(`${app} screens at large text, ${code}`, async ({ browser }) => {
      test.setTimeout(10 * 60_000);
      const url = app === 'customer' ? CUSTOMER_URL : DRIVER_URL;
      const email = `e2e-large-text-${app}-${code}-${run}@example.com`;
      const { idToken } = await emulator('signUp', {
        email,
        password: PASSWORD,
        returnSecureToken: true,
      });
      const context = await browser.newContext({
        locale: 'en-US',
        viewport: PHONE,
        geolocation: TUNIS,
        permissions: ['geolocation'],
      });
      try {
        const page = await context.newPage();
        // "Cash received?" is asked before a job is completed.
        page.on('dialog', (dialog) => void dialog.accept());
        const state: ApiState = { profile: true, active: null, job: null };
        await stubMap(page, 'light');
        await mockApi(page, app, state);
        await page.goto(url);
        const field = (label: string) => page.locator(`[aria-label="${label}"]:visible`);
        const button = (name: string) => page.getByRole('button', { name, exact: true });
        const radio = (name: string) => page.getByRole('radio', { name, exact: true });
        const text = (value: string) =>
          page.getByText(value, { exact: true }).locator('visible=true').first();
        await field('Email').fill(email, { timeout: 120_000 });
        await field('Password').fill(PASSWORD);
        await button('Sign in').click();
        await expect(field('Password')).toHaveCount(0);
        await page.evaluate((language) => {
          window.localStorage.setItem('depanini.languagePreference', language);
        }, code);

        const account = copy(code, 'account');
        const profile = copy(code, 'profile');
        const driver = copy(code, 'driver');
        const trip = copy(code, 'trip');
        const home = copy(code, 'request');
        const where = (screen: string) => `${code}-${app}-${screen}`;
        // A fresh load (normal text again). Signed-in screens are reached from the home
        // screen like a user does: a link to one lands on home while the account loads.
        const open = async () => {
          await page.goto(url);
          await expect(page.locator('html')).toHaveAttribute('dir', code === 'ar' ? 'rtl' : 'ltr');
        };

        if (app === 'driver') {
          // The driver profile form: both onboarding steps, then editing.
          state.profile = false;
          await open();
          await expect(button(profile.next)).toBeVisible();
          await check(page, where('onboarding-1'));
          await open();
          await page.locator('input:visible').nth(0).fill(DRIVER_PROFILE.fullName);
          await page.locator('input:visible').nth(1).fill(DRIVER_PROFILE.phone);
          await button(profile.next).click();
          await button(profile.finish).click(); // Shows the validation messages.
          await check(page, where('onboarding-2'));
          await expect(button(account.signOut)).toBeVisible();

          state.profile = true;
          state.verification = verification;
          await open();
          await button(copy(code, 'verification').homeCardOpen).click();
          await expect(page.getByRole('button', { name: /3/ }).first()).toBeVisible();
          await check(page, where('verification'));
          // Single-line rows put those links closest together.
          await page.setViewportSize(WIDE_PHONE);
          await open();
          await button(copy(code, 'verification').homeCardOpen).click();
          await expect(page.getByRole('button', { name: /3/ }).first()).toBeVisible();
          await check(page, where('verification-wide'));
          await page.setViewportSize(PHONE);
          state.verification = rejected;
          await open();
          await button(copy(code, 'verification').homeCardOpen).click();
          await expect(page.getByRole('button', { name: /3/ }).first()).toBeVisible();
          await check(page, where('verification-rejected'));
          state.verification = undefined;

          // The home screen with a request nearby, and the request in full.
          await open();
          await page.getByRole('switch').click();
          await expect(page.getByRole('button', { name: /Avenue Habib/ })).toBeVisible();
          await check(page, where('home-online'), { sheet: true });
          // The request's card shows where to take the vehicle, not only where it is.
          const route = page.getByText(/La Marsa/).locator('visible=true');
          await expect
            .soft(route, 'route on the request card')
            .toHaveCSS('-webkit-line-clamp', 'none');
          await page.getByRole('button', { name: /Avenue Habib/ }).click();
          await checkOfferFirstView(page, code, state, where('offer'));

          // The offer screen as `set` makes it, opened from the list.
          type Case = Pick<
            ApiState,
            'addresses' | 'offerStatus' | 'fare' | 'shortTitle' | 'refuse'
          >;
          const openOffer = async (set: Case) => {
            Object.assign(state, set);
            await open();
            await page.getByRole('switch').click();
            const pickup = short(set.addresses?.pickup ?? PICKUP.address).slice(0, 20);
            await page.getByRole('button').filter({ hasText: pickup }).click();
            await expect(page.getByRole('radio').first()).toBeVisible();
          };
          const usual: Case = {
            addresses: undefined,
            offerStatus: undefined,
            fare: undefined,
            shortTitle: undefined,
            refuse: undefined,
          };
          const long = LONG_ADDRESSES[code === 'ar' ? 'arabic' : 'latin'];
          // A four-digit fare takes more room beside the title, and a notice or a refusal of
          // two lines takes the label's: everything is still in the first view.
          const dear = HIGHEST_FARE - 15; // leaves room for the three amounts above it
          const cases: [string, Case][] = [
            ['offer-declined', { offerStatus: 'declined' }],
            ['offer-1000', { fare: 1000 }],
            ['offer-1000-short', { fare: 1000, shortTitle: true }],
            ['offer-highest', { fare: dear }],
            ['offer-highest-declined', { fare: dear, offerStatus: 'declined' }],
            ['offer-1000-expired', { fare: 1000, offerStatus: 'expired' }],
            ['offer-highest-withdrawn', { fare: dear, shortTitle: true, offerStatus: 'withdrawn' }],
            ['offer-888-refused', { fare: 888, addresses: long, refuse: 400 }],
            ['offer-highest-refused', { fare: dear, addresses: long, refuse: 400 }],
            ['offer-1000-failed', { fare: 1000, refuse: 500 }],
            ['offer-long', { addresses: long }],
          ];
          for (const [name, set] of cases) {
            await openOffer({ ...usual, ...set });
            await checkOfferFirstView(page, code, state, where(name));
          }
          // At larger text the long addresses, cut up here, are in full further down.
          await openOffer({ ...usual, addresses: long });
          await check(page, where('offer-long'), { sheet: true });
          await checkLargest(page, where('offer-long'));
          for (const address of Object.values(long)) {
            await expect(
              page.locator('[data-testid="map-sheet-content"]:visible').getByText(address),
              `${code} full address`,
            ).toHaveCount(1);
          }
          await openOffer({ ...usual, fare: dear });
          await check(page, where('offer-highest'), { sheet: true });
          await checkLargest(page, where('offer-highest'));
          Object.assign(state, usual);
          // The same request again, at normal text and nothing picked.
          await open();
          await page.getByRole('switch').click();
          await page.getByRole('button', { name: /Avenue Habib/ }).click();
          await expect(page.getByRole('radio').first()).toBeVisible();
          const offering = copy(code, 'driver');
          await check(page, where('offer'), {
            sheet: true,
            // Each of the two buttons says its price in one line.
            atNormal: async () => {
              for (const key of ['offerFor', 'accept']) {
                const label = new RegExp(`^.?${offering[key].split(' {{')[0]}`);
                const title = page.getByRole('button', { name: label }).locator('div').last();
                expect.soft(await lineCount(title), `${code} ${key} button`).toBe(1);
              }
            },
          });
          // The request's title is not squeezed into a column beside the fare.
          const title = text(
            `${copy(code, 'request').vehicleOptions.suv_van} · ${copy(code, 'request').problemOptions.out_of_fuel}`,
          );
          expect.soft(await lineCount(title), `${code} offer title`).toBeLessThanOrEqual(2);
          await checkLargest(page, where('offer'));
          await expectArrowInCircle(page, code, where('offer'));

          // Account, with an email that needs several lines and the truck's plate.
          state.email = `karim.ben-salah.depannage@example-remorquage.tn`;
          await open();
          await button(account.title).click();
          await expect(button(account.signOut)).toBeVisible();
          await check(page, where('account'));
          const truck = page.getByText('4567').locator('visible=true').first();
          // The plate reads as on the truck, left to right, in every language.
          expect.soft(await plateOrder(truck), 'plate on Account').toEqual(['123', 'TU', '4567']);
          expect.soft(await page.locator('body').innerText()).not.toContain('\u200B');
          state.email = undefined;

          // Deleting the account: the password placeholder starts on the reading side.
          await open();
          await button(account.title).click();
          await button(account.deleteLink).click();
          const password = page.locator('input[type="password"]:visible');
          await expect(password).toBeVisible();
          await check(page, where('delete-account'));
          await expect
            .soft(password)
            .toHaveCSS('text-align', code === 'ar' ? 'right' : /^(start|left)$/);

          // A past job.
          await open();
          await page.getByRole('button', { name: account.title, exact: true }).waitFor();
          await button(driver.myJobs).click();
          await check(page, where('jobs'));
          await page.getByRole('button').filter({ hasText: 'La Marsa' }).first().click();
          await expect(button(trip.sendRating)).toBeVisible();
          await check(page, where('job-detail'));

          // Dropping off: the summary with the rating form.
          state.job = job('towing');
          await open();
          await button(driver.jobCardAction).click();
          await clickSettled(
            page.locator('[data-testid="map-sheet-footer"]:visible [role="button"]'),
          );
          await expect(button(trip.sendRating)).toBeVisible();
          await check(page, where('job-summary'));
          state.job = null;

          await open();
          await button(account.title).click();
          await button(account.editDetails).click();
          await expect(button(profile.save)).toBeVisible();
          await check(page, where('profile'));

          for (const stage of ['accepted', 'en_route', 'arrived', 'towing']) {
            state.job = job(stage);
            await open();
            await button(driver.jobCardAction).click();
            await expect(
              page.locator('[data-testid="map-sheet-footer"]:visible [role="button"]'),
            ).toBeVisible();
            await check(page, where(`job-${stage}`), { sheet: true });
          }
          // The reasons with their "pick one" message, after trying to cancel without one.
          state.job = job('accepted');
          await open();
          await button(driver.jobCardAction).click();
          await expect(button(driver.cancelJob)).toBeVisible();
          await openSheet(page);
          await button(driver.cancelJob).click();
          await expect(text(driver.cancelReasonRequired)).toBeVisible();
          await check(page, where('job-cancel'), { sheet: true });

          // Names with no space to break at: they break inside the screen.
          state.unbrokenNames = true;
          const unbroken = { mayBreak: UNBROKEN_NAME };
          const named = () => page.getByText(UNBROKEN_NAME).locator('visible=true').first();
          await open();
          await expect(named()).toBeVisible();
          await check(page, where('long-home-job'), { ...unbroken, sheet: true });
          await button(driver.jobCardAction).click();
          await expect(button(driver.cancelJob)).toBeVisible();
          await check(page, where('long-job'), { ...unbroken, sheet: true });
          state.job = null;
          await open();
          await button(account.title).click();
          await expect(button(account.signOut)).toBeVisible();
          await check(page, where('long-account'), unbroken);
          await open();
          await page.getByRole('button', { name: account.title, exact: true }).waitFor();
          await button(driver.myJobs).click();
          await page.getByRole('button').filter({ hasText: 'La Marsa' }).first().click();
          await expect(named()).toBeVisible();
          await check(page, where('long-job-detail'), unbroken);
        } else {
          // Request details, reached like a customer does.
          await page.route(/\/search\/geocode\/v6\/forward/, (route) =>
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
                      name: 'La Marsa',
                      full_address: DROPOFF.address,
                      place_formatted: 'La Marsa, Tunisie',
                    },
                  },
                ],
              }),
            }),
          );
          await open();
          await button(home.requestTow).click();
          await expect(button(home.confirmPickup)).toBeEnabled({ timeout: 30_000 });
          await button(home.confirmPickup).click();
          await field(home.dropoffLabel).fill('marsa');
          await page.getByRole('button', { name: /Marsa/ }).first().click();
          await button(home.next).click(); // Shows the validation messages.
          await radio(home.vehicleOptions.motorcycle).click();
          await radio(home.problemOptions.out_of_fuel).click();
          await check(page, where('details'));
          await open();
          await button(home.requestTow).click();
          await expect(button(home.confirmPickup)).toBeEnabled({ timeout: 30_000 });
          await button(home.confirmPickup).click();
          await field(home.dropoffLabel).fill('marsa');
          await page.getByRole('button', { name: /Marsa/ }).first().click();
          await radio(home.vehicleOptions.car).click();
          await radio(home.problemOptions.breakdown).click();
          await button(home.next).click();
          await expect(button(home.increaseFare)).toBeVisible();
          await check(page, where('fare'), { sheet: true });
          await checkLargest(page, where('fare'));

          // The active request: waiting with an offer, assigned, then over.
          const openActive = async () => {
            await open();
            await button(home.viewRequest).click();
          };
          // The home screen while a request is open: its status tag.
          state.active = request('open');
          await open();
          await expect(button(home.viewRequest)).toBeVisible();
          await check(page, where('home-open'));

          state.active = request('open');
          await openActive();
          await expect(button(home.accept).first()).toBeVisible();
          await check(page, where('active-open'), { sheet: true });

          state.active = ofCustomer;
          await openActive();
          await expect(button(home.cancelRequest)).toBeVisible();
          await openSheet(page);
          await button(home.cancelRequest).click(); // Shows the validation message.
          await expect(text(home.cancelReasonRequired)).toBeVisible();
          await check(page, where('active-assigned'), { sheet: true });

          // On the way: the stage bar, the driver and the call button.
          state.active = { ...ofCustomer, tripStage: 'en_route', etaMin: 12 };
          await openActive();
          await expect(button(home.cancelRequest)).toBeVisible();
          await check(page, where('active-en-route'), { sheet: true });

          // Dropped off: the request completes while its screen is open.
          state.active = ofCustomer;
          await openActive();
          await expect(button(home.cancelRequest)).toBeVisible();
          state.active = { ...paid, driver: undefined };
          await page.evaluate(() => {
            window.dispatchEvent(new Event('focus'));
            document.dispatchEvent(new Event('visibilitychange'));
          });
          await expect(button(trip.sendRating)).toBeVisible();
          await check(page, where('trip-complete'));

          // Over: the request is still open when the screen is reached, then has expired.
          state.active = request('open');
          await openActive();
          await expect(button(home.accept).first()).toBeVisible();
          state.active = request('expired', { expiresAt: minutes(-1) });
          await page.evaluate(() => {
            window.dispatchEvent(new Event('focus'));
            document.dispatchEvent(new Event('visibilitychange'));
          });
          await expect(button(home.requestAgain)).toBeVisible();
          await check(page, where('active-expired'));

          // Report a problem, on a past trip.
          state.active = null;
          const openTrip = async () => {
            await open();
            await button(account.title).click();
            await button(home.myRequests).click();
            await expect(page.getByRole('button').filter({ hasText: 'La Marsa' })).toBeVisible();
            await check(page, where('history'), { mayBreak: UNBROKEN_NAME });
            await open();
            await button(account.title).click();
            await button(home.myRequests).click();
            await page.getByRole('button').filter({ hasText: 'La Marsa' }).first().click();
          };
          await openTrip();
          await expect(button(trip.reportLink)).toBeVisible();
          await expect(button(trip.share)).toBeVisible();
          await check(page, where('trip-detail'));
          await openTrip();
          await button(trip.reportLink).click();
          await button(trip.reportSend).click(); // Shows the validation messages.
          await radio(trip.reportCategories.overcharged).click();
          await check(page, where('report'));

          // Names with no space to break at: they break inside the screen.
          state.unbrokenNames = true;
          const unbroken = { mayBreak: UNBROKEN_NAME };
          const named = () => page.getByText(UNBROKEN_NAME).locator('visible=true').first();
          state.active = request('open');
          await openActive();
          await expect(button(home.accept).first()).toBeVisible();
          await check(page, where('long-active-open'), { ...unbroken, sheet: true });
          state.active = ofCustomer;
          await openActive();
          await expect(named()).toBeVisible();
          await check(page, where('long-driver-card'), { ...unbroken, sheet: true });
          state.active = null;
          await openTrip();
          await expect(button(trip.share)).toBeVisible();
          await expect(named()).toBeVisible();
          await check(page, where('long-trip-detail'), unbroken);
          await openTrip();
          await button(trip.reportLink).click();
          await button(trip.reportSend).click();
          await check(page, where('long-report'), unbroken);
        }
      } finally {
        await context.close();
        await emulator('delete', { idToken });
      }
    });
  }
}
