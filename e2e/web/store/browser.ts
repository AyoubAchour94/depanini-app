// The browser side of the store pictures: the API and the address search answered
// in the page, the real Mapbox map with the token added on the way out, and the
// clock moved to the story's morning.
import type { BrowserContext, Page, Route, WebSocketRoute } from '@playwright/test';

import { DROPOFF, PICKUP, SHOT_TIME, scenario, USER_ID, NAMES, PHONE } from './data';

export const API_ORIGIN = new URL(process.env.E2E_SHOTS_API_URL ?? 'http://localhost:3000').origin;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

const reply = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    headers: CORS,
    body: JSON.stringify(body),
  });

/** Map answers kept for the whole run, so a tile is fetched once. */
const mapCache = new Map<string, { status: number; headers: object; body: Buffer }>();

/**
 * The app is built with a placeholder token: the real one is added here, to the
 * requests leaving the browser, so it is in no bundle, cache, trace or picture.
 * Nothing about a failed request is printed but its path.
 */
export async function liveMap(context: BrowserContext) {
  const token = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN ?? '';
  const state = { pending: 0, lastAt: Date.now(), failures: [] as string[] };
  await context.route(/^https:\/\/(api|events)\.mapbox\.com\//, async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'events.mapbox.com' || url.pathname.startsWith('/events/')) {
      return route.fulfill({ status: 204, headers: CORS });
    }
    // Without the token and the session id, which is new for every map.
    const key = new URL(url);
    key.searchParams.delete('access_token');
    key.searchParams.delete('sku');
    const isMapLoad = url.pathname.startsWith('/map-sessions/');
    state.pending += 1;
    try {
      let answer = isMapLoad ? undefined : mapCache.get(key.href);
      if (!answer) {
        url.searchParams.set('access_token', token);
        const response = await route.fetch({ url: url.href });
        answer = {
          status: response.status(),
          headers: response.headers(),
          body: await response.body(),
        };
        if (answer.status === 200) mapCache.set(key.href, answer);
        else if (answer.status !== 404) state.failures.push(`${answer.status} ${url.pathname}`);
      }
      await route.fulfill(answer as Parameters<Route['fulfill']>[0]);
    } catch {
      // The page moved on, or the network failed. No message: it could carry the address.
      await route.abort().catch(() => {});
    } finally {
      state.pending -= 1;
      state.lastAt = Date.now();
    }
  });
  return {
    failures: state.failures,
    /** Waits until the map has asked for nothing new for a moment. */
    async idle(page: Page, quietMs = 2500) {
      state.lastAt = Date.now();
      while (state.pending > 0 || Date.now() - state.lastAt < quietMs) {
        await page.waitForTimeout(250);
      }
    },
  };
}

/** Address search: Mapbox-shaped answers, the same every run. */
export async function stubSearch(page: Page) {
  const feature = (place: typeof PICKUP, name: string) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [place.longitude, place.latitude] },
    properties: { name, full_address: place.address, place_formatted: 'Tunisie' },
  });
  await page.route(/\/search\/geocode\/v6\//, (route) =>
    reply(route, {
      type: 'FeatureCollection',
      features: route.request().url().includes('/reverse')
        ? [feature(PICKUP, 'Avenue Habib Bourguiba 42')]
        : [feature(DROPOFF, 'Avenue Taïeb Mhiri 18')],
    }),
  );
}

/** Moves the page's clock so that "now" is the story's morning; time still passes. */
export async function shiftClock(context: BrowserContext) {
  const offset = Date.parse(SHOT_TIME) - Date.now();
  await context.addInitScript((shift) => {
    const Real = Date;
    const now = () => Real.now() + shift;
    class Shifted extends Real {
      constructor(...args: unknown[]) {
        super(...((args.length ? args : [now()]) as [number]));
      }
      static override now = now;
    }
    window.Date = Shifted as DateConstructor;
  }, offset);
  return () => Date.now() + offset;
}

export interface ApiState {
  app: 'user' | 'driver';
  /** The customer's request, or the driver's job. */
  active: unknown;
  history: unknown[];
  /** The customer has rated the driver. */
  rated?: boolean;
}

/** Answers the API and its live socket in the browser. Anything not listed is a 404. */
export async function mockApi(
  context: BrowserContext,
  state: ApiState,
  data: ReturnType<typeof scenario>,
) {
  await context.route(new RegExp(`^${API_ORIGIN.replace(/[.]/g, '\\.')}/`), async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const none = () => route.fulfill({ status: 204, headers: CORS });

    if (pathname === '/me') {
      return reply(route, {
        id: USER_ID,
        email: `store-${state.app}@example.com`,
        customerProfile: state.app === 'user' ? { fullName: NAMES.customer, phone: PHONE } : null,
        driverProfile:
          state.app === 'driver'
            ? {
                fullName: NAMES.driver,
                phone: PHONE,
                truckType: 'flatbed',
                plateNumber: '000 TU 0000',
              }
            : null,
      });
    }
    // Customer.
    if (pathname === '/tow-requests/estimate') {
      const { distanceM, suggestedFare } = data.open();
      const { minFare, maxFare } = data.nearbyRequests()[0]!;
      return reply(route, { distanceM, suggestedFare, minFare, maxFare });
    }
    if (pathname === '/tow-requests' && method === 'POST') {
      state.active = data.open();
      return reply(route, state.active);
    }
    if (pathname === '/tow-requests') {
      return reply(route, { items: state.history, nextCursor: null });
    }
    if (pathname === '/tow-requests/active')
      return state.active ? reply(route, state.active) : none();
    if (pathname.endsWith('/offers')) return reply(route, data.offers());
    if (pathname.startsWith('/offers/') && pathname.endsWith('/accept')) {
      state.active = data.enRoute();
      return reply(route, state.active);
    }
    if (pathname.endsWith('/rating')) {
      const mine = { stars: 5, tags: ['on_time'], comment: null, createdAt: data.at(0) };
      return reply(route, {
        mine: state.rated ? mine : null,
        otherSideRated: false,
        canRate: !state.rated,
        deadline: data.at(60 * 24 * 7),
      });
    }
    if (pathname.endsWith('/reports')) return reply(route, []);
    if (pathname.endsWith('/receipt')) return reply(route, data.receipt());
    if (/^\/tow-requests\/[^/]+$/.test(pathname)) return reply(route, data.completed());
    // Driver.
    if (pathname === '/driver/verification') {
      return reply(route, { status: 'approved', documents: [], missingKinds: [] });
    }
    if (pathname === '/driver/presence') {
      return reply(route, { online: (request.postDataJSON() as { online: boolean }).online });
    }
    if (pathname === '/driver/requests/nearby') return reply(route, data.nearbyRequests());
    if (pathname === '/driver/offers/active') return reply(route, []);
    if (pathname === '/driver/job') return state.active ? reply(route, state.active) : none();
    if (pathname === '/driver/earnings') return reply(route, data.earnings);
    return reply(route, { message: 'not found' }, 404);
  });

  // The app is "Live" and gets changes as pushes, as with the real API.
  const sockets: WebSocketRoute[] = [];
  const wsHost = new URL(API_ORIGIN).host;
  await context.routeWebSocket(
    (url) => url.host === wsHost && url.pathname === '/ws',
    (ws) => {
      sockets.push(ws);
      ws.onMessage((message) => {
        if (typeof message === 'string' && message.includes('"auth"')) {
          ws.send(JSON.stringify({ type: 'auth.ok' }));
        }
      });
    },
  );
  return {
    push() {
      for (const ws of sockets) {
        if (state.active)
          ws.send(JSON.stringify({ type: 'request.updated', request: state.active }));
      }
    },
  };
}
