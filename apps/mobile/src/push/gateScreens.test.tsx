import { act, render } from '@testing-library/react-native';
import { Children, Fragment, isValidElement, type ReactNode } from 'react';

import RootLayout from '@/app/_layout';
import { type AuthUser, subscribeToAuth } from '@/auth/firebase-auth';

import { GATE_SCREENS } from './PushProvider';

/**
 * `GATE_SCREENS` against the real root layout. A stand-in `Stack` keeps the screens the
 * layout declares and whether their guards are open, for every state the app can be in; no
 * screen name is written here.
 */

let mockStack: ReactNode;
jest.mock('expo-router', () => {
  const Stack = ({ children }: { children: ReactNode }) => {
    mockStack = children;
    return null;
  };
  return {
    ...jest.requireActual('expo-router'),
    useSegments: () => [],
    Stack: Object.assign(Stack, { Protected: () => null, Screen: () => null }),
  };
});
const { Stack } = jest.requireMock('expo-router');

jest.mock('@/firebase/firebase', () => ({
  getFirebaseStatus: () => ({ configured: true }),
  getCurrentIdToken: async () => 'id-token',
}));
jest.mock('@/auth/firebase-auth', () => ({ subscribeToAuth: jest.fn() }));

let mockAccount: Promise<unknown>;
jest.mock('@/api/client', () => ({
  apiRequest: jest.fn(() => mockAccount),
  setDriverNotApprovedHandler: jest.fn(),
}));

let mockVariantName: 'user' | 'driver' = 'user';
jest.mock('@/variant/variant', () => ({
  get variant() {
    return jest.requireActual('@/variant/variants').VARIANTS[mockVariantName];
  },
}));
// Everything a build can switch on is on, so every screen is open somewhere.
jest.mock('@/config/env', () => ({
  env: { apiUrl: 'http://api.test', environment: 'dev', enableTestLocation: true },
}));

/** The screens in `node`, each with whether every guard around it is open. */
function screensIn(node: ReactNode, open = true): { name: string; open: boolean }[] {
  return Children.toArray(node).flatMap((child) => {
    if (!isValidElement<{ name: string; guard: boolean; children?: ReactNode }>(child)) return [];
    const { name, guard, children } = child.props;
    if (child.type === Stack.Screen) return [{ name, open }];
    if (child.type === Stack.Protected) return screensIn(children, open && guard);
    if (child.type === Fragment) return screensIn(children, open);
    throw new Error('The root layout has an element this test cannot read the screens of.');
  });
}

const account = (profiles: object) =>
  Promise.resolve({
    id: '3e8f1d6a-2b4c-4d5e-8f70-91a2b3c4d5e6',
    email: null,
    customerProfile: null,
    driverProfile: null,
    ...profiles,
  });
const user: AuthUser = { uid: 'u1', email: null };

/** Every state the app can be in, by who is signed in and what the API says of them. */
const STATES: [string, AuthUser | null | undefined, () => Promise<unknown>][] = [
  ['session loading', undefined, () => new Promise(() => {})],
  ['signed out', null, () => new Promise(() => {})],
  ['account loading', user, () => new Promise(() => {})],
  ['no profile', user, () => account({})],
  ['profiles saved', user, () => account({ customerProfile: {}, driverProfile: {} })],
];

/** The screens the layout declares in one state of one app. */
async function screensWhen(
  variantName: typeof mockVariantName,
  [, session, answer]: (typeof STATES)[number],
) {
  mockVariantName = variantName;
  mockAccount = answer();
  let reportAuth!: (user: AuthUser | null) => void;
  jest.mocked(subscribeToAuth).mockImplementation((listener) => {
    reportAuth = listener;
    return jest.fn();
  });
  const view = await render(<RootLayout />);
  if (session !== undefined) await act(async () => reportAuth(session));
  await act(async () => jest.advanceTimersByTime(0));
  const screens = screensIn(mockStack);
  await view.unmount();
  return screens;
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('lists exactly the screens the root layout puts in front of the app', async () => {
  const states: { name: string; open: boolean }[][] = [];
  for (const variantName of ['user', 'driver'] as const) {
    for (const state of STATES) states.push(await screensWhen(variantName, state));
  }
  const openIn = (screens: { name: string; open: boolean }[]) =>
    new Set(screens.filter((screen) => screen.open).map((screen) => screen.name));
  const open = states.map(openIn);
  const names = [...new Set(states.flat().map((screen) => screen.name))];

  // The states are real ones: home is open in some and shut in others, and no screen is shut in all.
  expect(new Set(open.map((screens) => screens.has('index')))).toEqual(new Set([true, false]));
  expect(names.filter((name) => !open.some((screens) => screens.has(name)))).toEqual([]);

  // In front of the app: open while home is shut. One that no guard ever shuts (the dev screens)
  // is not a gate: nothing redirects away from it.
  const gates = names.filter(
    (name) =>
      open.some((screens) => screens.has(name) && !screens.has('index')) &&
      !open.every((screens) => screens.has(name)),
  );
  // PushProvider compares the first segment of the route.
  expect(new Set(gates.map((name) => name.split('/')[0]))).toEqual(GATE_SCREENS);
});
