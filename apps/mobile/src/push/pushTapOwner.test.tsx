import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { act, renderRouter } from 'expo-router/testing-library';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';

import RootLayout from '@/app/_layout';
import { type AuthUser, subscribeToAuth } from '@/auth/firebase-auth';

/**
 * Who a tapped notification opens for, through the real root layout,
 * AuthProvider, PushProvider and tap subscription. Only Firebase, the API and
 * the native modules are faked.
 */

jest.mock('@/firebase/firebase', () => ({
  getFirebaseStatus: () => ({ configured: true }),
  getCurrentIdToken: async () => 'id-token',
}));
jest.mock('@/auth/firebase-auth', () => ({ subscribeToAuth: jest.fn() }));

// The accounts the API knows, and whose session it is answering for.
const mockAccounts = new Map<string, unknown>();
let mockSessionUid: string | null = null;
jest.mock('@/api/client', () => ({
  apiRequest: jest.fn(async () => mockAccounts.get(mockSessionUid!)),
  setDriverNotApprovedHandler: jest.fn(),
}));

const onboarded = { customerProfile: {}, driverProfile: null };
const notOnboarded = { customerProfile: null, driverProfile: null };
const requestId = '7b0c8f2e-5d1a-4c3b-9e6f-2a1b3c4d5e6f';

let reportAuth: (user: AuthUser | null) => void;
let navigate: jest.SpyInstance;
let view: Awaited<ReturnType<typeof renderRouter>>;
let taps = 0;

/** A tapped notification; every one has its own identifier, as on a phone. */
function response() {
  return {
    notification: {
      request: {
        identifier: `tap-${++taps}`,
        content: { data: { kind: 'offer_received', requestId } },
      },
    },
  } as unknown as Notifications.NotificationResponse;
}

async function tap() {
  const [listener] = jest
    .mocked(Notifications.addNotificationResponseReceivedListener)
    .mock.calls.at(-1)!;
  await act(async () => listener(response()));
}

/** Firebase reports the session: a user, or nobody. */
async function session(uid: string | null) {
  mockSessionUid = uid;
  await act(async () => reportAuth(uid ? { uid, email: null } : null));
  // The account query answers on a later tick.
  await act(async () => jest.advanceTimersByTime(0));
}

// The layout's own query client, to read the account again after onboarding.
let queryClient: QueryClient;
function Onboarding() {
  const client = useQueryClient();
  useEffect(() => {
    queryClient = client;
  }, [client]);
  return null;
}

/** Mounts the app as it is at launch: Firebase has not reported a session yet. */
async function launch() {
  const Empty = () => null;
  view = await renderRouter({
    _layout: RootLayout,
    index: Empty,
    'request/active': Empty,
    onboarding: Onboarding,
    'loading-account': Empty,
    'sign-in': Empty,
  });
  // Watched as well as the path: the router can drop a navigation that was still asked for.
  navigate = jest.spyOn(router, 'navigate');
}

function expectNotOpened() {
  expect(navigate).not.toHaveBeenCalled();
  expect(view.getPathname()).toBe('/');
}

beforeEach(() => {
  // The layout names every screen; only the ones a test lands on are mounted here.
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(subscribeToAuth).mockImplementation((listener) => {
    reportAuth = listener;
    return jest.fn();
  });
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(null);
  mockSessionUid = null;
  mockAccounts.clear();
  mockAccounts.set('amira', onboarded);
  mockAccounts.set('bilel', onboarded);
});

afterEach(() => jest.useRealTimers());

it('drops a tap made while signed out, whoever signs in next', async () => {
  await launch();
  await session('amira');
  await session(null);

  await tap();
  await session('bilel');

  expectNotOpened();
});

it('drops a tap made while signed out even when the same person signs back in', async () => {
  await launch();
  await session(null);

  await tap();
  await session('amira');

  expectNotOpened();
});

it('drops a tap that opened the app when there is no saved session', async () => {
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(response());
  await launch();
  await session(null);

  await session('bilel');

  expectNotOpened();
});

it('opens a tap that opened the app once the saved session is restored', async () => {
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(response());
  await launch();

  await session('amira');

  expect(view.getPathname()).toBe('/request/active');
});

it('keeps a tap made during onboarding for that same person', async () => {
  mockAccounts.set('amira', notOnboarded);
  await launch();
  await session('amira');
  await tap();
  expect(view.getPathname()).toBe('/onboarding');

  // The profile is saved, and the account is read again.
  mockAccounts.set('amira', onboarded);
  await act(async () => queryClient.invalidateQueries());
  await act(async () => jest.advanceTimersByTime(0));

  expect(view.getPathname()).toBe('/request/active');
});

it('drops a tap waiting for one person when another signs in', async () => {
  mockAccounts.set('amira', notOnboarded);
  await launch();
  await session('amira');
  await tap();

  await session(null);
  await session('bilel');

  expectNotOpened();
});

it('drops a waiting tap when the user changes without a signed-out state in between', async () => {
  mockAccounts.set('amira', notOnboarded);
  await launch();
  await session('amira');
  await tap();

  await session('bilel');

  expectNotOpened();
});

it('drops a tap restored with one session when another person signs in', async () => {
  mockAccounts.set('amira', notOnboarded);
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(response());
  await launch();
  await session('amira');

  await session('bilel');

  expectNotOpened();
});
