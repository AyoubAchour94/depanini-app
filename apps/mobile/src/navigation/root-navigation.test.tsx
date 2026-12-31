import { onlineManager } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Alert, Text } from 'react-native';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import type { AuthUser } from '@/auth/firebase-auth';
import * as firebaseAuth from '@/auth/firebase-auth';
import DeleteAccount from '@/app/delete-account';
import LoadingAccount from '@/app/loading-account';
import Onboarding from '@/app/onboarding';
import SignIn from '@/app/sign-in';
import RootLayout from '@/app/_layout';
import { reportError } from '@/observability/sentry';

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => {}),
}));

jest.mock('@/observability/sentry', () => ({
  ...jest.requireActual('@/observability/sentry'),
  reportError: jest.fn(),
}));

jest.mock('@/firebase/firebase', () => ({
  getFirebaseStatus: () => ({ configured: true }),
  getCurrentIdToken: async () => 'id-token',
}));

// The auth listener is driven by the test through `mockEmitUser`.
let mockEmitUser: (user: AuthUser | null) => void = () => {};
let mockUid: string | undefined;
jest.mock('@/auth/firebase-auth', () => ({
  subscribeToAuth: jest.fn((listener: (user: AuthUser | null) => void) => {
    mockEmitUser = (user) => {
      mockUid = user?.uid;
      listener(user);
    };
    return () => {};
  }),
  currentUid: jest.fn(() => mockUid),
  signIn: jest.fn(async () => {}),
  signUp: jest.fn(async () => {}),
  sendPasswordReset: jest.fn(async () => {}),
  signOut: jest.fn(async () => {}),
  reauthenticate: jest.fn(async () => {}),
  reauthenticateWithGoogle: jest.fn(async () => 'done'),
  reauthenticateWithApple: jest.fn(async () => ({ result: 'done', authorizationCode: 'code' })),
  prepareConfirmation: jest.fn(),
  revokeAppleAccess: jest.fn(async () => {}),
  // Like Firebase, deleting the user signs them out.
  deleteCurrentUser: jest.fn(async () => mockEmitUser(null)),
}));

// Each test picks the app it runs as; the customer app unless it says otherwise.
let mockVariantName: 'user' | 'driver' = 'user';
jest.mock('@/variant/variant', () => ({
  get variant() {
    return jest.requireActual('@/variant/variants').VARIANTS[mockVariantName];
  },
}));

jest.mock('@/config/env', () => ({
  env: {
    mapboxAccessToken: undefined,
    apiUrl: 'http://api.test',
    environment: 'dev',
    enableTestLocation: false,
  },
}));
const mockedEnv = jest.requireMock('@/config/env').env as { enableTestLocation: boolean };

/** Reports a session change from Firebase, as the real listener would. */
async function emitSession(user: AuthUser | null) {
  await act(async () => mockEmitUser(user));
}

const me = { id: '7b0f1a52-3c43-4c1e-9d0e-2f6b1d8f5a10', email: 'ali@example.com' };
const profile = { fullName: 'Ali Ben Salah', phone: '+21698123456' };
const driverProfile = {
  fullName: 'Sami Trabelsi',
  phone: '+21622333444',
  truckType: 'wheel_lift',
  plateNumber: '123 TU 4567',
};

/**
 * Fakes the API: `GET /me` answers with the given profiles, `PUT` echoes the
 * profile back, `DELETE` answers 204.
 */
function mockApi(profiles: { customerProfile?: object; driverProfile?: object }) {
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    if (init?.method === 'PUT') return Response.json(JSON.parse(String(init.body)));
    if (init?.method === 'DELETE') return new Response(null, { status: 204 });
    return Response.json({
      ...me,
      customerProfile: profiles.customerProfile ?? null,
      driverProfile: profiles.driverProfile ?? null,
    });
  });
}

function requestsWith(method: 'PUT' | 'DELETE') {
  return jest.mocked(fetch).mock.calls.filter(([, init]) => init?.method === method);
}

const putRequests = () => requestsWith('PUT');

/** The real root layout and sign-in/onboarding screens; the app screens are stand-ins. */
function renderApp() {
  return renderRouter({
    _layout: RootLayout,
    index: () => <Text>Home</Text>,
    account: () => <Text>Account</Text>,
    profile: () => <Text>Profile</Text>,
    'job-offer/[id]': () => <Text>Job offer</Text>,
    'test-location': () => <Text>Test location screen</Text>,
    'jobs/index': () => <Text>My jobs screen</Text>,
    'jobs/[id]': () => <Text>Job detail screen</Text>,
    earnings: () => <Text>Earnings screen</Text>,
    onboarding: Onboarding,
    'loading-account': LoadingAccount,
    'delete-account': DeleteAccount,
    'sign-in': SignIn,
    'sign-up': () => <Text>Sign up</Text>,
    'forgot-password': () => <Text>Forgot password</Text>,
  });
}

describe('root navigation', () => {
  beforeEach(() => {
    mockVariantName = 'user';
    mockApi({ customerProfile: profile });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.mocked(SplashScreen.hideAsync).mockClear();
  });

  it('keeps the splash screen up until Firebase reports the session', async () => {
    await renderApp();
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();

    await emitSession(null);
    await waitFor(() => expect(SplashScreen.hideAsync).toHaveBeenCalled());
  });

  it('keeps the driver-only job offer route out of the customer app', async () => {
    await renderApp();
    await emitSession({ uid: 'u1', email: me.email });
    await screen.findByText('Home');

    await act(async () => router.push({ pathname: '/job-offer/[id]', params: { id: 'abc' } }));

    expect(screen.queryByText('Job offer')).toBeNull();
  });

  it.each([
    ['/jobs', 'My jobs screen'],
    ['/jobs/abc', 'Job detail screen'],
    ['/earnings', 'Earnings screen'],
  ])('keeps the driver-only %s route out of the customer app', async (path, text) => {
    await renderApp();
    await emitSession({ uid: 'u1', email: me.email });
    await screen.findByText('Home');

    await act(async () => router.push(path as '/jobs'));

    expect(screen.queryByText(text)).toBeNull();
  });

  it('sends a signed-out user to sign-in', async () => {
    const router = await renderApp();
    await emitSession(null);

    expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
    expect(router.getPathname()).toBe('/sign-in');
  });

  it('shows the app to a signed-in customer with a profile', async () => {
    const router = await renderApp();
    await emitSession({ uid: 'u1', email: me.email });

    expect(await screen.findByText('Home')).toBeOnTheScreen();
    expect(router.getPathname()).toBe('/');
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(new URL('/me', 'http://api.test'), expect.anything()),
    );
  });

  it('leaves sign-in once the user signs in, and returns on sign-out', async () => {
    const router = await renderApp();
    await emitSession(null);

    await fireEvent.changeText(await screen.findByLabelText('Email'), ' ali@example.com ');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'secret1');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() =>
      expect(firebaseAuth.signIn).toHaveBeenCalledWith('ali@example.com', 'secret1'),
    );

    await emitSession({ uid: 'u1', email: me.email });
    expect(await screen.findByText('Home')).toBeOnTheScreen();

    await emitSession(null);
    expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
    expect(router.getPathname()).toBe('/sign-in');
  });

  it('shows a readable message when sign-in fails', async () => {
    jest
      .mocked(firebaseAuth.signIn)
      .mockRejectedValueOnce(Object.assign(new Error(), { code: 'auth/invalid-credential' }));
    await renderApp();
    await emitSession(null);

    await fireEvent.changeText(await screen.findByLabelText('Email'), 'ali@example.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText(/^Email or password is incorrect\./)).toBeOnTheScreen();
  });

  it('sends a customer without a profile to onboarding, then to the app once saved', async () => {
    mockApi({});
    const router = await renderApp();
    await emitSession({ uid: 'u1', email: me.email });

    expect(await screen.findByText('Tell us about you')).toBeOnTheScreen();
    expect(router.getPathname()).toBe('/onboarding');

    await fireEvent.changeText(screen.getByLabelText('Full name'), ' Ali Ben Salah ');
    await fireEvent.changeText(screen.getByLabelText('Phone'), '98 123 456');
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('Home')).toBeOnTheScreen();
    expect(router.getPathname()).toBe('/');
    const [[url, init]] = putRequests();
    expect(url).toEqual(new URL('/me/customer-profile', 'http://api.test'));
    expect(JSON.parse(String(init?.body))).toEqual(profile);
  });

  it('starts with the name Apple gave at the first sign-in, and saves it', async () => {
    mockApi({});
    await renderApp();
    await emitSession({ uid: 'u1', email: null, displayName: 'Ali Ben Salah' });

    expect((await screen.findByLabelText('Full name')).props.value).toBe('Ali Ben Salah');
    await fireEvent.changeText(screen.getByLabelText('Phone'), '98 123 456');
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('Home')).toBeOnTheScreen();
    expect(JSON.parse(String(putRequests()[0]![1]?.body))).toEqual(profile);
  });

  it('checks the details before saving them', async () => {
    mockApi({});
    await renderApp();
    await emitSession({ uid: 'u1', email: me.email });

    await fireEvent.changeText(await screen.findByLabelText('Phone'), '+33 6 12 34 56 78');
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('Enter your name')).toBeOnTheScreen();
    expect(
      screen.getByText('Enter a Tunisian number: +216 followed by 8 digits'),
    ).toBeOnTheScreen();
    expect(putRequests()).toHaveLength(0);
  });

  describe('in the driver app', () => {
    beforeEach(() => {
      mockVariantName = 'driver';
    });

    it('shows the app to a driver with a profile', async () => {
      mockApi({ driverProfile });
      const router = await renderApp();
      await emitSession({ uid: 'u1', email: me.email });

      expect(await screen.findByText('Home')).toBeOnTheScreen();
      expect(router.getPathname()).toBe('/');
    });

    it.each([
      ['/jobs', 'My jobs screen'],
      ['/jobs/abc', 'Job detail screen'],
      ['/earnings', 'Earnings screen'],
    ])('opens the driver-only %s route', async (path, text) => {
      mockApi({ driverProfile });
      await renderApp();
      await emitSession({ uid: 'u1', email: me.email });
      await screen.findByText('Home');

      await act(async () => router.push(path as '/jobs'));

      expect(await screen.findByText(text)).toBeOnTheScreen();
    });

    it('opens a job offer', async () => {
      mockApi({ driverProfile });
      await renderApp();
      await emitSession({ uid: 'u1', email: me.email });
      await screen.findByText('Home');

      await act(async () => router.push({ pathname: '/job-offer/[id]', params: { id: 'abc' } }));

      expect(await screen.findByText('Job offer')).toBeOnTheScreen();
    });

    describe('test location route', () => {
      afterEach(() => {
        mockedEnv.enableTestLocation = false;
      });

      it('is unreachable when the test location flag is off', async () => {
        mockApi({ driverProfile });
        await renderApp();
        await emitSession({ uid: 'u1', email: me.email });
        await screen.findByText('Home');

        await act(async () => router.push('/test-location'));

        expect(screen.queryByText('Test location screen')).toBeNull();
      });

      it('is reachable when the flag is on', async () => {
        mockedEnv.enableTestLocation = true;
        mockApi({ driverProfile });
        await renderApp();
        await emitSession({ uid: 'u1', email: me.email });
        await screen.findByText('Home');

        await act(async () => router.push('/test-location'));

        expect(await screen.findByText('Test location screen')).toBeOnTheScreen();
      });

      it('is unreachable in the customer app even with the flag on', async () => {
        mockedEnv.enableTestLocation = true;
        mockVariantName = 'user';
        mockApi({ customerProfile: profile });
        await renderApp();
        await emitSession({ uid: 'u1', email: me.email });
        await screen.findByText('Home');

        await act(async () => router.push('/test-location'));

        expect(screen.queryByText('Test location screen')).toBeNull();
      });
    });

    it('onboards an account that only has a customer profile', async () => {
      mockApi({ customerProfile: profile });
      const router = await renderApp();
      await emitSession({ uid: 'u1', email: me.email });

      expect(await screen.findByText('Set up your driver profile')).toBeOnTheScreen();
      expect(router.getPathname()).toBe('/onboarding');
    });

    it('takes personal details, then truck details, then shows the app', async () => {
      mockApi({});
      const router = await renderApp();
      await emitSession({ uid: 'u1', email: me.email });

      expect(await screen.findByText('Step 1 of 2: your details')).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
      expect(await screen.findByText('Enter your name')).toBeOnTheScreen();

      await fireEvent.changeText(screen.getByLabelText('Full name'), 'Sami Trabelsi');
      await fireEvent.changeText(screen.getByLabelText('Phone'), '22 333 444');
      await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
      expect(await screen.findByText('Step 2 of 2: your truck')).toBeOnTheScreen();

      await fireEvent.press(screen.getByRole('button', { name: 'Finish' }));
      expect(await screen.findByText('Choose your truck type')).toBeOnTheScreen();
      expect(screen.getByText('Enter your plate number')).toBeOnTheScreen();
      expect(putRequests()).toHaveLength(0);

      await fireEvent.press(screen.getByRole('radio', { name: 'Wheel-lift' }));
      await fireEvent.changeText(screen.getByLabelText('Plate number'), ' 123 tu 4567 ');
      await fireEvent.press(screen.getByRole('button', { name: 'Finish' }));

      expect(await screen.findByText('Home')).toBeOnTheScreen();
      expect(router.getPathname()).toBe('/');
      const [[url, init]] = putRequests();
      expect(url).toEqual(new URL('/me/driver-profile', 'http://api.test'));
      expect(JSON.parse(String(init?.body))).toEqual(driverProfile);
    });
  });

  describe('account deletion', () => {
    beforeEach(() => {
      jest.mocked(firebaseAuth.reauthenticate).mockClear();
      jest.mocked(firebaseAuth.deleteCurrentUser).mockClear();
    });

    /** Signs in with a complete profile and opens the confirmation screen. */
    async function openDeleteAccount(user: Partial<AuthUser> = {}) {
      const rendered = await renderApp();
      await emitSession({ uid: 'u1', email: me.email, ...user });
      expect(await screen.findByText('Home')).toBeOnTheScreen();
      await act(async () => router.push('/delete-account'));
      expect(await screen.findByText('Delete your account?')).toBeOnTheScreen();
      return rendered;
    }

    it.each<[AuthUser['confirmWith'], number]>([
      [['google'], 1],
      [['password', 'apple'], 1],
      [['password'], 0],
    ])('with %j, prepares the provider window before the click: %i', async (confirmWith, times) => {
      jest.mocked(firebaseAuth.prepareConfirmation).mockClear();
      await openDeleteAccount({ confirmWith });
      expect(firebaseAuth.prepareConfirmation).toHaveBeenCalledTimes(times);
    });

    it('confirms the password, deletes the account, then the Firebase user', async () => {
      const rendered = await openDeleteAccount();

      await fireEvent.changeText(screen.getByLabelText('Password'), 'secret1');
      await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));

      expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
      expect(rendered.getPathname()).toBe('/sign-in');
      expect(firebaseAuth.reauthenticate).toHaveBeenCalledWith('secret1');
      const [[url]] = requestsWith('DELETE');
      expect(url).toEqual(new URL('/me', 'http://api.test'));
      // The API deletes first: once the Firebase user is gone, the app can't call it.
      const deleteCallOrder = jest.mocked(fetch).mock.invocationCallOrder.at(-1)!;
      expect(
        jest.mocked(firebaseAuth.deleteCurrentUser).mock.invocationCallOrder[0],
      ).toBeGreaterThan(deleteCallOrder);
    });

    it('deletes nothing when the password is wrong', async () => {
      jest
        .mocked(firebaseAuth.reauthenticate)
        .mockRejectedValueOnce(Object.assign(new Error(), { code: 'auth/invalid-credential' }));
      await openDeleteAccount();

      await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong');
      await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));

      expect(await screen.findByText('Password is incorrect.')).toBeOnTheScreen();
      expect(requestsWith('DELETE')).toHaveLength(0);
      expect(firebaseAuth.deleteCurrentUser).not.toHaveBeenCalled();
    });

    describe('for a Google account without a password', () => {
      const confirm = () =>
        fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));

      it('confirms with Google instead of a password', async () => {
        await openDeleteAccount({ confirmWith: ['google'] });
        expect(screen.queryByLabelText('Password')).toBeNull();
        await confirm();

        expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
        expect(firebaseAuth.reauthenticateWithGoogle).toHaveBeenCalledTimes(1);
        expect(firebaseAuth.reauthenticate).not.toHaveBeenCalled();
        expect(requestsWith('DELETE')).toHaveLength(1);
        expect(firebaseAuth.deleteCurrentUser).toHaveBeenCalledTimes(1);
      });

      it('deletes nothing, silently, when the Google window is closed', async () => {
        jest.mocked(firebaseAuth.reauthenticateWithGoogle).mockResolvedValueOnce('cancelled');
        await openDeleteAccount({ confirmWith: ['google'] });
        await confirm();

        await waitFor(() =>
          expect(screen.getByRole('button', { name: 'Delete my account' })).toBeEnabled(),
        );
        expect(screen.queryByRole('alert')).toBeNull();
        expect(requestsWith('DELETE')).toHaveLength(0);
        expect(firebaseAuth.deleteCurrentUser).not.toHaveBeenCalled();
      });

      it('deletes nothing when they choose another Google account', async () => {
        jest
          .mocked(firebaseAuth.reauthenticateWithGoogle)
          .mockRejectedValueOnce(Object.assign(new Error(), { code: 'auth/user-mismatch' }));
        await openDeleteAccount({ confirmWith: ['google'] });
        await confirm();

        expect(await screen.findByRole('alert')).toHaveTextContent(
          'That is a different Google account. Choose the one you signed in with.',
        );
        expect(requestsWith('DELETE')).toHaveLength(0);
      });
    });

    describe('for an Apple account without a password', () => {
      const confirm = () =>
        fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));

      beforeEach(() => void jest.mocked(firebaseAuth.revokeAppleAccess).mockClear());

      it('confirms with Apple, deletes, and ends the Apple access before the user is gone', async () => {
        await openDeleteAccount({ confirmWith: ['apple'] });
        expect(screen.queryByLabelText('Password')).toBeNull();
        expect(screen.getByText("You'll confirm with your Apple Account.")).toBeOnTheScreen();
        await confirm();

        expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
        expect(firebaseAuth.reauthenticate).not.toHaveBeenCalled();
        expect(requestsWith('DELETE')).toHaveLength(1);
        expect(firebaseAuth.revokeAppleAccess).toHaveBeenCalledWith('code');
        expect(firebaseAuth.deleteCurrentUser).toHaveBeenCalledTimes(1);
        const [revoked] = jest.mocked(firebaseAuth.revokeAppleAccess).mock.invocationCallOrder;
        const [deleted] = jest.mocked(firebaseAuth.deleteCurrentUser).mock.invocationCallOrder;
        expect(revoked).toBeLessThan(deleted!);
      });

      it('deletes nothing, silently, when the Apple sheet is cancelled', async () => {
        jest
          .mocked(firebaseAuth.reauthenticateWithApple)
          .mockResolvedValueOnce({ result: 'cancelled' });
        await openDeleteAccount({ confirmWith: ['apple'] });
        await confirm();

        await waitFor(() =>
          expect(screen.getByRole('button', { name: 'Delete my account' })).toBeEnabled(),
        );
        expect(screen.queryByRole('alert')).toBeNull();
        expect(requestsWith('DELETE')).toHaveLength(0);
        expect(firebaseAuth.revokeAppleAccess).not.toHaveBeenCalled();
        expect(firebaseAuth.deleteCurrentUser).not.toHaveBeenCalled();
      });

      it('deletes nothing for a different Apple Account', async () => {
        jest
          .mocked(firebaseAuth.reauthenticateWithApple)
          .mockRejectedValueOnce(Object.assign(new Error(), { code: 'auth/user-mismatch' }));
        await openDeleteAccount({ confirmWith: ['apple'] });
        await confirm();

        expect(await screen.findByRole('alert')).toHaveTextContent(
          'That is a different Apple Account. Use the one you signed in with.',
        );
        expect(requestsWith('DELETE')).toHaveLength(0);
        expect(firebaseAuth.revokeAppleAccess).not.toHaveBeenCalled();
      });

      it('keeps the Apple access when the API fails', async () => {
        await openDeleteAccount({ confirmWith: ['apple'] });
        jest.mocked(fetch).mockImplementationOnce(async () => new Response(null, { status: 500 }));
        await confirm();

        expect(await screen.findByRole('alert')).toBeOnTheScreen();
        expect(firebaseAuth.revokeAppleAccess).not.toHaveBeenCalled();
        expect(firebaseAuth.deleteCurrentUser).not.toHaveBeenCalled();
      });
    });

    describe('for an account with a password and Apple', () => {
      const user = { confirmWith: ['password', 'apple'] } as const;
      const button = () => screen.getByRole('button', { name: 'Delete my account' });

      beforeEach(() => {
        jest.mocked(firebaseAuth.revokeAppleAccess).mockClear();
        jest.mocked(firebaseAuth.reauthenticateWithApple).mockClear();
      });

      async function openAndConfirm() {
        await openDeleteAccount({ confirmWith: [...user.confirmWith] });
        expect(screen.getByText("Then you'll confirm with your Apple Account.")).toBeOnTheScreen();
        expect(button()).toBeDisabled();
        await fireEvent.changeText(screen.getByLabelText('Password'), 'secret1');
        await fireEvent.press(button());
      }

      const expectNothingDeleted = () => {
        expect(requestsWith('DELETE')).toHaveLength(0);
        expect(firebaseAuth.revokeAppleAccess).not.toHaveBeenCalled();
        expect(firebaseAuth.deleteCurrentUser).not.toHaveBeenCalled();
      };

      it('confirms with both, then deletes and ends the Apple access', async () => {
        await openAndConfirm();
        expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
        expect(firebaseAuth.reauthenticate).toHaveBeenCalledWith('secret1');
        const [apple] = jest.mocked(firebaseAuth.reauthenticateWithApple).mock.invocationCallOrder;
        const deleted = jest.mocked(fetch).mock.invocationCallOrder.at(-1)!;
        expect(apple).toBeLessThan(deleted);
        expect(requestsWith('DELETE')).toHaveLength(1);
        expect(firebaseAuth.revokeAppleAccess).toHaveBeenCalledWith('code');
        expect(firebaseAuth.deleteCurrentUser).toHaveBeenCalledTimes(1);
      });

      it('never gets to Apple with a wrong password', async () => {
        jest
          .mocked(firebaseAuth.reauthenticate)
          .mockRejectedValueOnce(Object.assign(new Error(), { code: 'auth/invalid-credential' }));
        await openAndConfirm();
        expect(await screen.findByText('Password is incorrect.')).toBeOnTheScreen();
        expect(firebaseAuth.reauthenticateWithApple).not.toHaveBeenCalled();
        expectNothingDeleted();
      });

      it('deletes nothing when Apple is cancelled after the password, and can be retried', async () => {
        jest
          .mocked(firebaseAuth.reauthenticateWithApple)
          .mockResolvedValueOnce({ result: 'cancelled' });
        await openAndConfirm();
        await waitFor(() => expect(button()).toBeEnabled());
        expect(screen.queryByRole('alert')).toBeNull();
        expectNothingDeleted();

        await fireEvent.press(button());
        expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
        expect(firebaseAuth.reauthenticate).toHaveBeenCalledTimes(2);
        expect(requestsWith('DELETE')).toHaveLength(1);
      });

      it.each([
        [
          'auth/user-mismatch',
          'That is a different Apple Account. Use the one you signed in with.',
        ],
        // Not "Password is incorrect": the password was right.
        ['auth/invalid-credential', 'Something went wrong. Try again.'],
      ])('deletes nothing when Apple fails with %s', async (code, message) => {
        jest
          .mocked(firebaseAuth.reauthenticateWithApple)
          .mockRejectedValueOnce(Object.assign(new Error(), { code }));
        await openAndConfirm();
        expect(await screen.findByRole('alert')).toHaveTextContent(message);
        expectNothingDeleted();
      });

      it('goes on without a code from Apple', async () => {
        jest.mocked(firebaseAuth.reauthenticateWithApple).mockResolvedValueOnce({ result: 'done' });
        await openAndConfirm();
        expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
        // It reports the missing code (firebase-auth.test.ts).
        expect(firebaseAuth.revokeAppleAccess).toHaveBeenCalledWith(undefined);
        expect(firebaseAuth.deleteCurrentUser).toHaveBeenCalledTimes(1);
      });
    });

    describe('where Apple is not available', () => {
      beforeEach(() => {
        jest.mocked(firebaseAuth.revokeAppleAccess).mockClear();
        jest.mocked(firebaseAuth.reauthenticateWithApple).mockClear();
        jest.mocked(firebaseAuth.signOut).mockClear();
        jest.mocked(reportError).mockClear();
      });

      it('deletes with the password and tells how to remove the app at Apple', async () => {
        await openDeleteAccount({ confirmWith: ['password'], appleAccessStays: true });
        expect(
          screen.getByText(/open Settings, tap your name, then Sign in with Apple/),
        ).toBeOnTheScreen();
        await fireEvent.changeText(screen.getByLabelText('Password'), 'secret1');
        await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));

        expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
        expect(requestsWith('DELETE')).toHaveLength(1);
        expect(firebaseAuth.reauthenticateWithApple).not.toHaveBeenCalled();
        expect(firebaseAuth.revokeAppleAccess).not.toHaveBeenCalled();
      });

      it('says nothing about Apple to an account without it', async () => {
        await openDeleteAccount();
        expect(screen.queryByText(/Apple/)).toBeNull();
      });

      describe('and the account only has Apple', () => {
        /** Presses delete and returns the buttons of the question that follows. */
        async function pressDelete() {
          const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
          await openDeleteAccount({ confirmWith: [], appleAccessStays: true });
          await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
          await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
          const [title, , buttons, options] = alert.mock.calls[0]!;
          expect(title).toBe('Are you sure?');
          expect(requestsWith('DELETE')).toHaveLength(0);
          return {
            keep: buttons!.find(({ text }) => text === 'Keep my account')!.onPress!,
            confirm: buttons!.find(({ text }) => text === 'Delete my account')!.onPress!,
            dismiss: options!.onDismiss!,
          };
        }
        afterEach(() => void jest.spyOn(Alert, 'alert').mockRestore());

        it.each(['keep', 'dismiss'] as const)('deletes nothing on %s', async (answer) => {
          const question = await pressDelete();
          await act(async () => question[answer]());

          await waitFor(() =>
            expect(screen.getByRole('button', { name: 'Delete my account' })).toBeEnabled(),
          );
          expect(screen.queryByRole('alert')).toBeNull();
          expect(requestsWith('DELETE')).toHaveLength(0);
          expect(firebaseAuth.deleteCurrentUser).not.toHaveBeenCalled();
        });

        it('deletes after the second confirmation', async () => {
          const question = await pressDelete();
          await act(async () => question.confirm());

          expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
          expect(requestsWith('DELETE')).toHaveLength(1);
          expect(firebaseAuth.deleteCurrentUser).toHaveBeenCalledTimes(1);
        });

        it('asks and deletes once when pressed twice in the same instant', async () => {
          const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
          await openDeleteAccount({ confirmWith: [], appleAccessStays: true });
          const { onClick } = screen.getByRole('button', { name: 'Delete my account' }).props;
          // Both before the next render, which would disable the button.
          await act(async () => {
            onClick({ stopPropagation: () => {} });
            onClick({ stopPropagation: () => {} });
          });
          await waitFor(() => expect(alert).toHaveBeenCalled());

          const confirms = alert.mock.calls.map(
            ([, , buttons]) => buttons!.find(({ text }) => text === 'Delete my account')!.onPress!,
          );
          await act(async () => confirms.forEach((confirm) => confirm()));
          expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
          expect(alert).toHaveBeenCalledTimes(1);
          expect(requestsWith('DELETE')).toHaveLength(1);
        });

        it.each<[string, AuthUser | null]>([
          ['someone else signed in', { uid: 'u2', email: 'other@example.com', confirmWith: [] }],
          ['they signed out', null],
        ])('deletes nothing when %s while the question was open', async (_name, now) => {
          const question = await pressDelete();
          await emitSession(now);
          await act(async () => question.confirm());

          expect(requestsWith('DELETE')).toHaveLength(0);
          expect(firebaseAuth.deleteCurrentUser).not.toHaveBeenCalled();
          expect(firebaseAuth.signOut).not.toHaveBeenCalled();
        });

        it("keeps someone else's sign-in when they signed in during the deletion", async () => {
          const question = await pressDelete();
          let answer!: (response: Response) => void;
          jest
            .mocked(fetch)
            .mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
          await act(async () => question.confirm());
          await waitFor(() => expect(requestsWith('DELETE')).toHaveLength(1));
          await emitSession({ uid: 'u2', email: 'other@example.com', confirmWith: [] });
          await act(async () => answer(new Response(null, { status: 204 })));

          await waitFor(() => expect(reportError).toHaveBeenCalledTimes(1));
          expect(firebaseAuth.deleteCurrentUser).not.toHaveBeenCalled();
          expect(firebaseAuth.signOut).not.toHaveBeenCalled();
        });

        it('deletes even when Firebase keeps its user', async () => {
          const old = Object.assign(new Error(), { code: 'auth/requires-recent-login' });
          jest.mocked(firebaseAuth.deleteCurrentUser).mockRejectedValueOnce(old);
          jest.mocked(firebaseAuth.signOut).mockImplementationOnce(async () => mockEmitUser(null));
          const question = await pressDelete();
          expect(screen.queryByLabelText('Password')).toBeNull();
          await act(async () => question.confirm());

          expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
          expect(requestsWith('DELETE')).toHaveLength(1);
          expect(reportError).toHaveBeenCalledWith(old);
          expect(firebaseAuth.signOut).toHaveBeenCalledTimes(1);
        });
      });
    });

    describe('when it is pressed twice, or the account changes on the way', () => {
      const button = () => screen.getByRole('button', { name: 'Delete my account' });
      const other: AuthUser = { uid: 'u2', email: 'other@example.com', confirmWith: ['google'] };
      const changed = 'The session changed while an account was being deleted';
      /** A step that waits for the test: `finish` ends it. */
      function hold<T>(step: { mockImplementationOnce(run: () => Promise<T>): unknown }) {
        const held = { finish: (_value: T) => {} };
        step.mockImplementationOnce(() => new Promise<T>((resolve) => (held.finish = resolve)));
        return held;
      }
      const holdDelete = () => hold<Response>(jest.mocked(fetch));
      const deleted = () => new Response(null, { status: 204 });
      /** Leaves the screen and opens a new one. */
      async function reopen() {
        await fireEvent.press(screen.getByRole('button', { name: 'Keep my account' }));
        expect(await screen.findByText('Home')).toBeOnTheScreen();
        await act(async () => router.push('/delete-account'));
        expect(await screen.findByText('Delete your account?')).toBeOnTheScreen();
      }

      beforeEach(() => {
        jest.mocked(firebaseAuth.reauthenticateWithGoogle).mockClear();
        jest.mocked(firebaseAuth.reauthenticateWithApple).mockClear();
        jest.mocked(firebaseAuth.revokeAppleAccess).mockClear();
        jest.mocked(firebaseAuth.signOut).mockClear();
        jest.mocked(reportError).mockClear();
      });
      afterEach(() => onlineManager.setOnline(true));

      it.each([
        ['password', () => firebaseAuth.reauthenticate],
        ['google', () => firebaseAuth.reauthenticateWithGoogle],
        ['apple', () => firebaseAuth.reauthenticateWithApple],
      ] as const)('two presses at once confirm with %s and delete once', async (kind, confirm) => {
        await openDeleteAccount({ confirmWith: [kind] });
        if (kind === 'password') {
          await fireEvent.changeText(screen.getByLabelText('Password'), 'secret1');
        }
        const { onClick } = button().props;
        await act(async () => {
          onClick({ stopPropagation: () => {} });
          onClick({ stopPropagation: () => {} });
        });
        expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
        expect(confirm()).toHaveBeenCalledTimes(1);
        expect(requestsWith('DELETE')).toHaveLength(1);
      });

      it('deletes nothing when someone else signs in while Google confirms', async () => {
        const google = hold(jest.mocked(firebaseAuth.reauthenticateWithGoogle));
        await openDeleteAccount({ confirmWith: ['google'] });
        await fireEvent.press(button());
        await emitSession(other);
        await act(async () => google.finish('done'));

        expect(requestsWith('DELETE')).toHaveLength(0);
        expect(firebaseAuth.deleteCurrentUser).not.toHaveBeenCalled();
      });

      it("keeps someone else's sign-in when they signed in while Apple access was ended", async () => {
        const apple = hold(jest.mocked(firebaseAuth.revokeAppleAccess));
        await openDeleteAccount({ confirmWith: ['apple'] });
        await fireEvent.press(button());
        await waitFor(() => expect(firebaseAuth.revokeAppleAccess).toHaveBeenCalledTimes(1));
        await emitSession(null);
        await emitSession(other);
        await act(async () => apple.finish());

        expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: changed }));
        expect(firebaseAuth.deleteCurrentUser).not.toHaveBeenCalled();
      });

      it('does not sign someone else out when Firebase refuses the deletion', async () => {
        jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
          buttons!.find(({ text }) => text === 'Delete my account')!.onPress!();
        });
        jest.mocked(firebaseAuth.deleteCurrentUser).mockImplementationOnce(async () => {
          mockEmitUser(other);
          throw Object.assign(new Error(), { code: 'auth/requires-recent-login' });
        });
        await openDeleteAccount({ confirmWith: [] });
        await fireEvent.press(button());

        await waitFor(() => expect(reportError).toHaveBeenCalledTimes(1));
        expect(firebaseAuth.signOut).not.toHaveBeenCalled();
      });

      it('asks at once and fails with a message when it is pressed offline', async () => {
        const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        await openDeleteAccount({ confirmWith: [] });
        await act(async () => onlineManager.setOnline(false));
        await fireEvent.press(button());
        expect(alert).toHaveBeenCalledTimes(1);

        jest.mocked(fetch).mockRejectedValueOnce(new TypeError('Network request failed'));
        const [, , answers] = alert.mock.calls[0]!;
        await act(async () =>
          answers!.find(({ text }) => text === 'Delete my account')!.onPress!(),
        );
        expect(await screen.findByRole('alert')).toBeOnTheScreen();

        await act(async () => onlineManager.setOnline(true));
        expect(alert).toHaveBeenCalledTimes(1);
        expect(requestsWith('DELETE')).toHaveLength(1);
      });

      it('fails with a message when the connection is lost after confirming', async () => {
        jest.mocked(firebaseAuth.reauthenticateWithGoogle).mockImplementationOnce(async () => {
          onlineManager.setOnline(false);
          return 'done';
        });
        await openDeleteAccount({ confirmWith: ['google'] });
        jest.mocked(fetch).mockRejectedValueOnce(new TypeError('Network request failed'));
        await fireEvent.press(button());
        expect(await screen.findByRole('alert')).toBeOnTheScreen();
      });

      it('does not go on to Apple when they left while the password was checked', async () => {
        const password = hold(jest.mocked(firebaseAuth.reauthenticate));
        await openDeleteAccount({ confirmWith: ['password', 'apple'] });
        await fireEvent.changeText(screen.getByLabelText('Password'), 'secret1');
        await fireEvent.press(button());
        await fireEvent.press(screen.getByRole('button', { name: 'Keep my account' }));
        expect(await screen.findByText('Home')).toBeOnTheScreen();
        await act(async () => password.finish());

        expect(firebaseAuth.reauthenticateWithApple).not.toHaveBeenCalled();
        expect(requestsWith('DELETE')).toHaveLength(0);
      });

      describe('when Firebase has another account before the screen hears of it', () => {
        it('asks nothing', async () => {
          const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
          await openDeleteAccount({ confirmWith: [] });
          mockUid = 'u2';
          await fireEvent.press(button());
          expect(alert).not.toHaveBeenCalled();
        });

        it('deletes nothing after the confirmation', async () => {
          jest.mocked(firebaseAuth.reauthenticateWithGoogle).mockImplementationOnce(async () => {
            mockUid = 'u2';
            return 'done';
          });
          await openDeleteAccount({ confirmWith: ['google'] });
          await fireEvent.press(button());
          await waitFor(() => expect(button()).toBeEnabled());
          expect(requestsWith('DELETE')).toHaveLength(0);
        });

        it('deletes nothing when that happens just before the request', async () => {
          jest.mocked(firebaseAuth.reauthenticateWithGoogle).mockImplementationOnce(async () => {
            // Still the same account at the last check of the screen, another one right after.
            jest.mocked(firebaseAuth.currentUid).mockImplementationOnce(() => {
              mockUid = 'u2';
              return 'u1';
            });
            return 'done';
          });
          await openDeleteAccount({ confirmWith: ['google'] });
          await fireEvent.press(button());
          await waitFor(() => expect(button()).toBeEnabled());
          expect(requestsWith('DELETE')).toHaveLength(0);
        });
      });

      it('can be used again on a new screen when a confirmation never ended', async () => {
        const google = hold(jest.mocked(firebaseAuth.reauthenticateWithGoogle));
        await openDeleteAccount({ confirmWith: ['google'] });
        await fireEvent.press(button());
        await reopen();
        // The first one ends after all: they left that screen, so it no longer counts.
        await act(async () => google.finish('done'));
        expect(requestsWith('DELETE')).toHaveLength(0);

        await fireEvent.press(button());
        expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
        expect(firebaseAuth.reauthenticateWithGoogle).toHaveBeenCalledTimes(2);
        expect(requestsWith('DELETE')).toHaveLength(1);
      });

      it('shows on a new screen that a deletion is still running, and starts no second one', async () => {
        await openDeleteAccount({ confirmWith: ['google'] });
        const request = holdDelete();
        await fireEvent.press(button());
        await waitFor(() => expect(requestsWith('DELETE')).toHaveLength(1));
        await reopen();
        expect(button()).toBeBusy();
        expect(button()).toBeDisabled();
        await fireEvent.press(button());
        expect(firebaseAuth.reauthenticateWithGoogle).toHaveBeenCalledTimes(1);

        await act(async () => request.finish(deleted()));
        expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
        expect(requestsWith('DELETE')).toHaveLength(1);
      });

      it("does not hold up someone else's deletion", async () => {
        await openDeleteAccount({ confirmWith: ['google'] });
        holdDelete();
        await fireEvent.press(button());
        await waitFor(() => expect(requestsWith('DELETE')).toHaveLength(1));
        await emitSession(null);
        await emitSession(other);
        expect(await screen.findByText('Home')).toBeOnTheScreen();
        await act(async () => router.push('/delete-account'));

        await fireEvent.press(await screen.findByRole('button', { name: 'Delete my account' }));
        expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
        expect(requestsWith('DELETE')).toHaveLength(2);
      });
    });

    it('keeps the Firebase user when the API fails', async () => {
      await openDeleteAccount();
      jest.mocked(fetch).mockImplementationOnce(async () => new Response(null, { status: 500 }));

      await fireEvent.changeText(screen.getByLabelText('Password'), 'secret1');
      await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));

      expect(
        await screen.findByText(
          'Could not delete your account. Check your connection and try again.',
        ),
      ).toBeOnTheScreen();
      expect(firebaseAuth.deleteCurrentUser).not.toHaveBeenCalled();
    });

    it('can retry when the Firebase user survives the account deletion', async () => {
      jest
        .mocked(firebaseAuth.deleteCurrentUser)
        .mockRejectedValueOnce(Object.assign(new Error(), { code: 'auth/requires-recent-login' }));
      await openDeleteAccount();
      await fireEvent.changeText(screen.getByLabelText('Password'), 'secret1');
      await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));

      expect(
        await screen.findByText('For your security, sign out and sign in again, then retry.'),
      ).toBeOnTheScreen();

      // DELETE /me succeeds again for the already-deleted account (204), so a retry finishes.
      await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
      expect(await screen.findByText('Sign in to continue.')).toBeOnTheScreen();
      expect(requestsWith('DELETE')).toHaveLength(2);
    });
  });
});
