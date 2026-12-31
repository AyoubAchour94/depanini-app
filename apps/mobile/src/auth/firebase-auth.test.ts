import * as rnFirebaseAuth from '@react-native-firebase/auth';
import { GoogleSignin, type SignInResponse } from '@react-native-google-signin/google-signin';
import * as AppleAuthentication from 'expo-apple-authentication';
import { createHash } from 'node:crypto';

import { env } from '@/config/env';
import { reportError } from '@/observability/sentry';

import { toAuthUser } from './auth-user';
import {
  deleteCurrentUser,
  reauthenticateWithApple,
  reauthenticateWithGoogle,
  revokeAppleAccess,
  signInWithApple,
  signInWithGoogle,
  signOut,
  subscribeToAuth,
} from './firebase-auth';

jest.mock('@/config/env', () => ({ env: {} }));
jest.mock('@/firebase/firebase', () => ({ getFirebaseStatus: () => ({ configured: true }) }));
jest.mock('@/observability/sentry', () => ({ reportError: jest.fn() }));
jest.mock('expo-crypto', () => {
  const crypto = jest.requireActual<typeof import('node:crypto')>('node:crypto');
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    getRandomValues: jest.fn((bytes: Uint8Array) => crypto.randomFillSync(bytes)),
    digestStringAsync: jest.fn(async (_algorithm: string, data: string) =>
      crypto.createHash('sha256').update(data).digest('hex'),
    ),
  };
});
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: jest.fn(() => ({ currentUser: mockUser })),
  connectAuthEmulator: jest.fn(),
  GoogleAuthProvider: { credential: jest.fn((idToken: string) => ({ idToken })) },
  OAuthProvider: jest.fn((providerId: string) => ({
    credential: (options: object) => ({ providerId, ...options }),
  })),
  revokeToken: jest.fn(async () => {}),
  signInWithCredential: jest.fn(async () => ({})),
  reauthenticateWithCredential: jest.fn(async () => ({})),
  onAuthStateChanged: jest.fn(() => jest.fn()),
  signOut: jest.fn(async () => {}),
  deleteUser: jest.fn(async () => {}),
}));

const CLIENT_ID = 'test.apps.googleusercontent.com';
const success = (idToken: string | null, id = 'google-user') =>
  ({ type: 'success', data: { idToken, user: { id } } }) as SignInResponse;
/** The signed-in user, linked to the accounts that Google and Apple answer with. */
const mockUser = {
  uid: 'u1',
  providerData: [
    { providerId: 'google.com', uid: 'google-user' },
    { providerId: 'apple.com', uid: 'apple-user' },
  ],
};
const NO_NAME = {
  namePrefix: null,
  givenName: null,
  middleName: null,
  familyName: null,
  nameSuffix: null,
  nickname: null,
};
const NAME = { ...NO_NAME, givenName: 'Amine', familyName: 'Trabelsi' };
/** What Apple answers; the name is only there the first time. */
const appleCredential = (fields: Partial<AppleAuthentication.AppleAuthenticationCredential> = {}) =>
  ({
    user: 'apple-user',
    identityToken: 'apple-id-token',
    authorizationCode: 'apple-code',
    fullName: NO_NAME,
    email: null,
    ...fields,
  }) as AppleAuthentication.AppleAuthenticationCredential;
/** The credential given to Firebase by the last call of `fn`. */
const firebaseCredential = (fn: unknown) => (fn as jest.Mock).mock.lastCall![1];
const withCode = (code: string) => Object.assign(new Error(code), { code });
const orderOf = (fn: unknown) => (fn as jest.Mock).mock.invocationCallOrder[0]!;

beforeEach(() => {
  jest.clearAllMocks();
  env.googleWebClientId = CLIENT_ID;
  env.authEmulatorUrl = undefined;
  env.appleSignIn = true;
  jest.mocked(AppleAuthentication.signInAsync).mockResolvedValue(appleCredential());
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
    expect(rnFirebaseAuth.reauthenticateWithCredential).toHaveBeenCalledWith(mockUser, {
      idToken: 'google-id-token',
    });
    expect(rnFirebaseAuth.signInWithCredential).not.toHaveBeenCalled();
  });

  it('reports a cancelled chooser', async () => {
    jest.mocked(GoogleSignin.signIn).mockResolvedValue({ type: 'cancelled', data: null });
    await expect(reauthenticateWithGoogle()).resolves.toBe('cancelled');
    expect(rnFirebaseAuth.reauthenticateWithCredential).not.toHaveBeenCalled();
  });
});

it('refuses another Google account before Firebase can create a user for it', async () => {
  jest.mocked(GoogleSignin.signIn).mockResolvedValue(success('other-token', 'someone-else'));
  await expect(reauthenticateWithGoogle()).rejects.toMatchObject({ code: 'auth/user-mismatch' });
  expect(rnFirebaseAuth.reauthenticateWithCredential).not.toHaveBeenCalled();
});

describe('signInWithApple (native)', () => {
  it('exchanges the Apple ID token for a Firebase session', async () => {
    await expect(signInWithApple()).resolves.toBe('done');
    expect(AppleAuthentication.signInAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      }),
    );
    expect(firebaseCredential(rnFirebaseAuth.signInWithCredential)).toMatchObject({
      providerId: 'apple.com',
      idToken: 'apple-id-token',
    });
  });

  it('gives Apple the hash of a new random nonce, and Firebase the nonce itself', async () => {
    const nonces: string[] = [];
    for (let i = 0; i < 2; i++) {
      await signInWithApple();
      const { rawNonce } = firebaseCredential(rnFirebaseAuth.signInWithCredential);
      expect(rawNonce).toMatch(/^[0-9a-f]{64}$/);
      expect(jest.mocked(AppleAuthentication.signInAsync).mock.lastCall![0]!.nonce).toBe(
        createHash('sha256').update(rawNonce).digest('hex'),
      );
      nonces.push(rawNonce);
    }
    expect(nonces[0]).not.toBe(nonces[1]);
  });

  it('saves the name Apple gives at the first sign-in', async () => {
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockResolvedValueOnce(appleCredential({ fullName: NAME }));
    await signInWithApple();
    expect(firebaseCredential(rnFirebaseAuth.signInWithCredential).fullName).toEqual(NAME);
  });

  it.each([
    ['empty', NO_NAME],
    ['null', null],
  ])('signs in without a name when it is %s', async (_name, fullName) => {
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockResolvedValueOnce(appleCredential({ fullName }));
    await expect(signInWithApple()).resolves.toBe('done');
    expect(firebaseCredential(rnFirebaseAuth.signInWithCredential).fullName).toBeUndefined();
  });

  it('keeps the name for the next try when Firebase fails, for that person only', async () => {
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockResolvedValueOnce(appleCredential({ fullName: NAME }));
    jest
      .mocked(rnFirebaseAuth.signInWithCredential)
      .mockRejectedValueOnce(withCode('auth/network-request-failed'))
      .mockRejectedValueOnce(withCode('auth/network-request-failed'));
    await expect(signInWithApple()).rejects.toMatchObject({ code: 'auth/network-request-failed' });

    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockResolvedValueOnce(appleCredential({ user: 'someone-else' }));
    await expect(signInWithApple()).rejects.toMatchObject({ code: 'auth/network-request-failed' });
    expect(firebaseCredential(rnFirebaseAuth.signInWithCredential).fullName).toBeUndefined();

    await signInWithApple();
    expect(firebaseCredential(rnFirebaseAuth.signInWithCredential).fullName).toEqual(NAME);
    // Firebase has it now.
    await signInWithApple();
    expect(firebaseCredential(rnFirebaseAuth.signInWithCredential).fullName).toBeUndefined();
  });

  it('reports a cancelled sheet without touching Firebase', async () => {
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockRejectedValueOnce(withCode('ERR_REQUEST_CANCELED'));
    await expect(signInWithApple()).resolves.toBe('cancelled');
    expect(rnFirebaseAuth.signInWithCredential).not.toHaveBeenCalled();
  });

  it.each([
    'ERR_REQUEST_UNKNOWN',
    'ERR_REQUEST_FAILED',
    'ERR_REQUEST_NOT_HANDLED',
    'ERR_REQUEST_NOT_INTERACTIVE',
  ])('reports %s as unavailable', async (code) => {
    jest.mocked(AppleAuthentication.signInAsync).mockRejectedValueOnce(withCode(code));
    await expect(signInWithApple()).rejects.toMatchObject({ code: 'auth/apple-unavailable' });
  });

  it('passes on other errors, from Apple and from Firebase', async () => {
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockRejectedValueOnce(withCode('ERR_INVALID_RESPONSE'));
    await expect(signInWithApple()).rejects.toMatchObject({ code: 'ERR_INVALID_RESPONSE' });

    const conflict = 'auth/account-exists-with-different-credential';
    jest.mocked(rnFirebaseAuth.signInWithCredential).mockRejectedValueOnce(withCode(conflict));
    await expect(signInWithApple()).rejects.toMatchObject({ code: conflict });
  });

  it('fails when Apple returns no ID token', async () => {
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockResolvedValueOnce(appleCredential({ identityToken: null }));
    await expect(signInWithApple()).rejects.toThrow('ID token');
    expect(rnFirebaseAuth.signInWithCredential).not.toHaveBeenCalled();
  });

  it('uses a test identity with the Auth emulator when Apple is not switched on', async () => {
    env.appleSignIn = false;
    env.authEmulatorUrl = 'http://localhost:9099';
    await expect(signInWithApple()).resolves.toBe('done');
    expect(AppleAuthentication.signInAsync).not.toHaveBeenCalled();
    const { idToken } = firebaseCredential(rnFirebaseAuth.signInWithCredential);
    expect(JSON.parse(idToken)).toMatchObject({ email: 'apple-user@privaterelay.appleid.com' });
  });

  it('confirms with that test identity too, and has no access to revoke', async () => {
    env.appleSignIn = false;
    env.authEmulatorUrl = 'http://localhost:9099';
    const linked = { providerId: 'apple.com', uid: 'emulator-apple-user' };
    jest.mocked(rnFirebaseAuth.getAuth).mockReturnValueOnce({
      currentUser: { uid: 'u1', providerData: [linked] },
    } as unknown as ReturnType<typeof rnFirebaseAuth.getAuth>);
    await expect(reauthenticateWithApple()).resolves.toEqual({ result: 'done' });
    await revokeAppleAccess(undefined);
    expect(rnFirebaseAuth.revokeToken).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
  });
});

describe('confirming with Apple and revoking (native)', () => {
  it('confirms the signed-in user and hands over the authorization code', async () => {
    await expect(reauthenticateWithApple()).resolves.toEqual({
      result: 'done',
      authorizationCode: 'apple-code',
    });
    expect(rnFirebaseAuth.reauthenticateWithCredential).toHaveBeenCalledWith(
      mockUser,
      expect.objectContaining({ providerId: 'apple.com', rawNonce: expect.any(String) }),
    );
    expect(rnFirebaseAuth.signInWithCredential).not.toHaveBeenCalled();
  });

  it('reports a cancelled sheet', async () => {
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockRejectedValueOnce(withCode('ERR_REQUEST_CANCELED'));
    await expect(reauthenticateWithApple()).resolves.toEqual({ result: 'cancelled' });
    expect(rnFirebaseAuth.reauthenticateWithCredential).not.toHaveBeenCalled();
  });

  it('refuses another Apple Account before Firebase can create a user for it', async () => {
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockResolvedValueOnce(appleCredential({ user: 'someone-else' }));
    await expect(reauthenticateWithApple()).rejects.toMatchObject({ code: 'auth/user-mismatch' });
    expect(rnFirebaseAuth.reauthenticateWithCredential).not.toHaveBeenCalled();
  });

  it('refuses another Apple Account when Firebase does', async () => {
    jest
      .mocked(rnFirebaseAuth.reauthenticateWithCredential)
      .mockRejectedValueOnce(withCode('auth/user-mismatch'));
    await expect(reauthenticateWithApple()).rejects.toMatchObject({ code: 'auth/user-mismatch' });
  });

  it('revokes with the authorization code', async () => {
    await revokeAppleAccess('apple-code');
    expect(rnFirebaseAuth.revokeToken).toHaveBeenCalledWith(expect.anything(), 'apple-code');
    expect(reportError).not.toHaveBeenCalled();
  });

  it('reports a failed revocation instead of throwing', async () => {
    jest.spyOn(console, 'warn').mockImplementationOnce(() => {});
    const error = withCode('auth/internal-error');
    jest.mocked(rnFirebaseAuth.revokeToken).mockRejectedValueOnce(error);
    await expect(revokeAppleAccess('apple-code')).resolves.toBeUndefined();
    expect(reportError).toHaveBeenCalledWith(error);
  });

  it('reports that Apple gave no code to revoke with', async () => {
    jest.spyOn(console, 'warn').mockImplementationOnce(() => {});
    await expect(revokeAppleAccess(undefined)).resolves.toBeUndefined();
    expect(rnFirebaseAuth.revokeToken).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Apple returned no authorization code to revoke with' }),
    );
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
    // linked providers, Apple available here, what confirms, Apple access stays
    [['password'], true, ['password'], undefined],
    [['google.com'], true, ['google'], undefined],
    [['apple.com'], true, ['apple'], undefined],
    [['password', 'google.com'], true, ['password'], undefined],
    [['password', 'apple.com'], true, ['password', 'apple'], undefined],
    [['google.com', 'apple.com'], true, ['apple'], undefined],
    [['google.com', 'apple.com', 'password'], true, ['password', 'apple'], undefined],
    [['password'], false, ['password'], undefined],
    [['google.com'], false, ['google'], undefined],
    [['apple.com'], false, [], true],
    [['password', 'apple.com'], false, ['password'], true],
    [['google.com', 'apple.com'], false, ['google'], true],
    [['google.com', 'apple.com', 'password'], false, ['password'], true],
    [[], false, ['password'], undefined],
  ])(
    'tells how to confirm a user with %j, Apple available: %s',
    (providers, available, confirmWith, appleAccessStays) => {
      env.appleSignIn = available;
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
      expect(listener).toHaveBeenCalledWith({
        uid: 'u1',
        email: 'a@example.com',
        confirmWith,
        appleAccessStays,
      });
    },
  );

  it('passes on the name the provider gave', () => {
    const user = { uid: 'u1', email: null, providerData: [] };
    expect(toAuthUser({ ...user, displayName: 'Amine Trabelsi' }).displayName).toBe(
      'Amine Trabelsi',
    );
    expect(toAuthUser({ ...user, displayName: null }).displayName).toBeUndefined();
  });
});
