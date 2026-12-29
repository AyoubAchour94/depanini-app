import * as rnFirebaseAuth from '@react-native-firebase/auth';
import { GoogleSignin, type SignInResponse } from '@react-native-google-signin/google-signin';

import { env } from '@/config/env';

import {
  deleteCurrentUser,
  reauthenticateWithGoogle,
  signInWithGoogle,
  signOut,
  subscribeToAuth,
} from './firebase-auth';

jest.mock('@/config/env', () => ({ env: {} }));
jest.mock('@/firebase/firebase', () => ({ getFirebaseStatus: () => ({ configured: true }) }));
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: jest.fn(() => ({ currentUser: { uid: 'u1' } })),
  connectAuthEmulator: jest.fn(),
  GoogleAuthProvider: { credential: jest.fn((idToken: string) => ({ idToken })) },
  signInWithCredential: jest.fn(async () => ({})),
  reauthenticateWithCredential: jest.fn(async () => ({})),
  onAuthStateChanged: jest.fn(() => jest.fn()),
  signOut: jest.fn(async () => {}),
  deleteUser: jest.fn(async () => {}),
}));

const CLIENT_ID = 'test.apps.googleusercontent.com';
const success = (idToken: string | null) =>
  ({ type: 'success', data: { idToken } }) as SignInResponse;
const withCode = (code: string) => Object.assign(new Error(code), { code });
const orderOf = (fn: unknown) => (fn as jest.Mock).mock.invocationCallOrder[0]!;

beforeEach(() => {
  jest.clearAllMocks();
  env.googleWebClientId = CLIENT_ID;
  env.authEmulatorUrl = undefined;
  jest.mocked(GoogleSignin.hasPreviousSignIn).mockReturnValue(false);
  jest.mocked(GoogleSignin.signIn).mockResolvedValue(success('google-id-token'));
});

describe('signInWithGoogle (native)', () => {
  it('exchanges the Google ID token for a Firebase session', async () => {
    await expect(signInWithGoogle()).resolves.toBe('done');

    expect(GoogleSignin.configure).toHaveBeenCalledWith({ webClientId: CLIENT_ID });
    expect(orderOf(GoogleSignin.configure)).toBeLessThan(orderOf(GoogleSignin.signIn));
    expect(rnFirebaseAuth.GoogleAuthProvider.credential).toHaveBeenCalledWith('google-id-token');
    expect(rnFirebaseAuth.signInWithCredential).toHaveBeenCalledWith(expect.anything(), {
      idToken: 'google-id-token',
    });
  });

  it('ends an earlier Google session first, so the account chooser always shows', async () => {
    jest.mocked(GoogleSignin.hasPreviousSignIn).mockReturnValue(true);
    await signInWithGoogle();
    expect(orderOf(GoogleSignin.signOut)).toBeLessThan(orderOf(GoogleSignin.signIn));
  });

  it('reports a cancelled chooser without touching Firebase', async () => {
    jest.mocked(GoogleSignin.signIn).mockResolvedValue({ type: 'cancelled', data: null });
    await expect(signInWithGoogle()).resolves.toBe('cancelled');
    expect(rnFirebaseAuth.signInWithCredential).not.toHaveBeenCalled();
  });

  it.each(['7', '-1009'])('reports the native network code %s like Firebase does', async (code) => {
    jest.mocked(GoogleSignin.signIn).mockRejectedValue(withCode(code));
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'auth/network-request-failed' });
  });

  it('reports missing Play services', async () => {
    jest
      .mocked(GoogleSignin.hasPlayServices)
      .mockRejectedValueOnce(withCode('PLAY_SERVICES_NOT_AVAILABLE'));
    await expect(signInWithGoogle()).rejects.toMatchObject({
      code: 'auth/play-services-unavailable',
    });
    expect(GoogleSignin.signIn).not.toHaveBeenCalled();
  });

  it('passes on other errors, from Google and from Firebase', async () => {
    jest.mocked(GoogleSignin.signIn).mockRejectedValueOnce(withCode('10'));
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: '10' });

    const conflict = 'auth/account-exists-with-different-credential';
    jest.mocked(rnFirebaseAuth.signInWithCredential).mockRejectedValueOnce(withCode(conflict));
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: conflict });
  });

  it('fails when Google returns no ID token', async () => {
    jest.mocked(GoogleSignin.signIn).mockResolvedValue(success(null));
    await expect(signInWithGoogle()).rejects.toThrow('ID token');
    expect(rnFirebaseAuth.signInWithCredential).not.toHaveBeenCalled();
  });

  it('uses a test identity with the Auth emulator and no client ID', async () => {
    env.googleWebClientId = undefined;
    env.authEmulatorUrl = 'http://10.0.2.2:9099';
    await expect(signInWithGoogle()).resolves.toBe('done');

    expect(GoogleSignin.signIn).not.toHaveBeenCalled();
    const [token] = jest.mocked(rnFirebaseAuth.GoogleAuthProvider.credential).mock.calls[0]!;
    expect(JSON.parse(token!)).toMatchObject({ email: 'google-user@example.com' });
  });
});

describe('reauthenticateWithGoogle (native)', () => {
  it('confirms the signed-in user', async () => {
    await expect(reauthenticateWithGoogle()).resolves.toBe('done');
    expect(rnFirebaseAuth.reauthenticateWithCredential).toHaveBeenCalledWith(
      { uid: 'u1' },
      { idToken: 'google-id-token' },
    );
    expect(rnFirebaseAuth.signInWithCredential).not.toHaveBeenCalled();
  });

  it('reports a cancelled chooser', async () => {
    jest.mocked(GoogleSignin.signIn).mockResolvedValue({ type: 'cancelled', data: null });
    await expect(reauthenticateWithGoogle()).resolves.toBe('cancelled');
    expect(rnFirebaseAuth.reauthenticateWithCredential).not.toHaveBeenCalled();
  });
});

describe('ending the session (native)', () => {
  it.each([
    ['signing out', signOut, rnFirebaseAuth.signOut],
    ['deleting the user', deleteCurrentUser, rnFirebaseAuth.deleteUser],
  ])('%s also ends the Google session', async (_name, end, firebaseCall) => {
    jest.mocked(GoogleSignin.hasPreviousSignIn).mockReturnValue(true);
    await end();
    // After an app restart nothing configured the library yet, and Android needs it to sign out.
    expect(orderOf(GoogleSignin.configure)).toBeLessThan(orderOf(GoogleSignin.signOut));
    expect(GoogleSignin.signOut).toHaveBeenCalledTimes(1);
    expect(firebaseCall).toHaveBeenCalledTimes(1);
  });

  it('signs out of Firebase even when Google fails', async () => {
    jest.mocked(GoogleSignin.hasPreviousSignIn).mockReturnValue(true);
    jest.mocked(GoogleSignin.signOut).mockRejectedValueOnce(withCode('7'));
    await expect(signOut()).resolves.toBeUndefined();
    expect(rnFirebaseAuth.signOut).toHaveBeenCalledTimes(1);
  });

  it('leaves Google alone for a password user', async () => {
    await signOut();
    expect(GoogleSignin.signOut).not.toHaveBeenCalled();
    expect(rnFirebaseAuth.signOut).toHaveBeenCalledTimes(1);
  });
});

describe('subscribeToAuth', () => {
  it.each([
    ['only Google', ['google.com'], 'google'],
    ['a password', ['password'], undefined],
    ['a password and Google', ['password', 'google.com'], undefined],
  ])('tells how to confirm a user with %s', (_name, providers, confirmWith) => {
    const listener = jest.fn();
    subscribeToAuth(listener);
    const emit = jest.mocked(rnFirebaseAuth.onAuthStateChanged).mock.calls[0]![1] as (
      user: unknown,
    ) => void;
    emit({
      uid: 'u1',
      email: 'a@example.com',
      providerData: providers.map((providerId) => ({ providerId })),
    });
    expect(listener).toHaveBeenCalledWith({ uid: 'u1', email: 'a@example.com', confirmWith });
  });
});
