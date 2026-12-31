import * as firebaseAuth from 'firebase/auth';

import { reportError } from '@/observability/sentry';

import {
  reauthenticateWithApple,
  reauthenticateWithGoogle,
  signInWithApple,
  signInWithGoogle,
} from './firebase-auth.web';

jest.mock('@/config/env', () => ({ env: {} }));
jest.mock('@/firebase/firebase', () => ({ getFirebaseStatus: () => ({ configured: true }) }));
jest.mock('@/observability/sentry', () => ({ reportError: jest.fn() }));
jest.mock('firebase/app', () => ({ getApp: () => ({ options: {} }), initializeApp: jest.fn() }));
const mockAppAuth = { currentUser: { uid: 'u1' } };
const mockConfirmationAuth = { name: 'confirmation' };
jest.mock('firebase/auth', () => ({
  getAuth: jest.fn(() => mockAppAuth),
  initializeAuth: jest.fn(() => mockConfirmationAuth),
  GoogleAuthProvider: jest.fn(function (this: { setCustomParameters: jest.Mock }) {
    this.setCustomParameters = jest.fn();
  }),
  OAuthProvider: jest.fn(function (this: { addScope: jest.Mock }) {
    this.addScope = jest.fn();
  }),
  signInWithPopup: jest.fn(async () => ({ user: { uid: 'u1' } })),
  getAdditionalUserInfo: jest.fn(() => ({ isNewUser: false })),
  updateCurrentUser: jest.fn(async () => {}),
  deleteUser: jest.fn(async () => {}),
  signOut: jest.fn(async () => {}),
}));

const withCode = (code: string) => Object.assign(new Error(code), { code });

beforeEach(() => jest.clearAllMocks());

describe.each([
  ['signInWithGoogle', signInWithGoogle, firebaseAuth.signInWithPopup],
  ['reauthenticateWithGoogle', reauthenticateWithGoogle, firebaseAuth.signInWithPopup],
  ['signInWithApple', signInWithApple, firebaseAuth.signInWithPopup],
  [
    'reauthenticateWithApple',
    async () => (await reauthenticateWithApple()).result,
    firebaseAuth.signInWithPopup,
  ],
])('%s (web)', (name, run, popup) => {
  it('opens the pop-up of the provider', async () => {
    await expect(run()).resolves.toBe('done');
    if (name.endsWith('Google')) {
      const [provider] = jest.mocked(firebaseAuth.GoogleAuthProvider).mock.instances;
      expect(popup).toHaveBeenCalledWith(expect.anything(), provider);
      expect(provider!.setCustomParameters).toHaveBeenCalledWith({ prompt: 'select_account' });
    } else {
      const [provider] = jest.mocked(firebaseAuth.OAuthProvider).mock.instances;
      expect(firebaseAuth.OAuthProvider).toHaveBeenCalledWith('apple.com');
      expect(popup).toHaveBeenCalledWith(expect.anything(), provider);
      expect(provider!.addScope).toHaveBeenCalledWith('name');
      expect(provider!.addScope).toHaveBeenCalledWith('email');
    }
  });

  it.each(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'])(
    'treats %s as cancelled',
    async (code) => {
      jest.mocked(popup).mockRejectedValueOnce(withCode(code));
      await expect(run()).resolves.toBe('cancelled');
    },
  );

  it.each([
    'auth/popup-blocked',
    'auth/network-request-failed',
    'auth/account-exists-with-different-credential',
  ])('passes on %s', async (code) => {
    jest.mocked(popup).mockRejectedValueOnce(withCode(code));
    await expect(run()).rejects.toMatchObject({ code });
  });
});

it('prepares the session that confirms once, before the click', async () => {
  await jest.isolateModulesAsync(async () => {
    const fresh = jest.requireActual<typeof import('./firebase-auth.web')>('./firebase-auth.web');
    const { initializeAuth, signInWithPopup } =
      jest.requireMock<typeof firebaseAuth>('firebase/auth');
    fresh.prepareConfirmation();
    expect(initializeAuth).toHaveBeenCalledTimes(1);
    expect(signInWithPopup).not.toHaveBeenCalled();

    await fresh.reauthenticateWithGoogle();
    expect(signInWithPopup).toHaveBeenCalledWith(mockConfirmationAuth, expect.anything());
    expect(initializeAuth).toHaveBeenCalledTimes(1);
  });
});

describe.each([
  ['Google', reauthenticateWithGoogle],
  ['Apple', reauthenticateWithApple],
])('confirming with %s (web)', (_name, confirm) => {
  const other = { user: { uid: 'u2' } } as firebaseAuth.UserCredential;

  it('gives the session of the app the fresh sign-in of the same user', async () => {
    await confirm();
    expect(firebaseAuth.signInWithPopup).toHaveBeenCalledWith(
      mockConfirmationAuth,
      expect.anything(),
    );
    expect(firebaseAuth.updateCurrentUser).toHaveBeenCalledWith(mockAppAuth, { uid: 'u1' });
    expect(firebaseAuth.deleteUser).not.toHaveBeenCalled();
    expect(firebaseAuth.signOut).toHaveBeenCalledWith(mockConfirmationAuth);
  });

  it('refuses the account of someone else and leaves their user alone', async () => {
    jest.mocked(firebaseAuth.signInWithPopup).mockResolvedValueOnce(other);
    await expect(confirm()).rejects.toMatchObject({ code: 'auth/user-mismatch' });
    expect(firebaseAuth.deleteUser).not.toHaveBeenCalled();
    expect(firebaseAuth.updateCurrentUser).not.toHaveBeenCalled();
    expect(firebaseAuth.signOut).toHaveBeenCalledTimes(1);
    expect(firebaseAuth.signOut).toHaveBeenCalledWith(mockConfirmationAuth);
  });

  it('leaves the user alone when Firebase does not say whether it is new', async () => {
    jest.mocked(firebaseAuth.signInWithPopup).mockResolvedValueOnce(other);
    jest.mocked(firebaseAuth.getAdditionalUserInfo).mockReturnValueOnce(null);
    await expect(confirm()).rejects.toMatchObject({ code: 'auth/user-mismatch' });
    expect(firebaseAuth.deleteUser).not.toHaveBeenCalled();
  });

  it('removes a user that only this confirmation created', async () => {
    const failure = withCode('auth/network-request-failed');
    // Functions, so that a failing expectation leaves no rejected promise behind: that ends the suite.
    for (const remove of [async () => {}, () => Promise.reject(failure)]) {
      jest.mocked(firebaseAuth.signInWithPopup).mockResolvedValueOnce(other);
      jest
        .mocked(firebaseAuth.getAdditionalUserInfo)
        .mockReturnValueOnce({ isNewUser: true, profile: null, providerId: null });
      jest.mocked(firebaseAuth.deleteUser).mockImplementationOnce(remove);
      await expect(confirm()).rejects.toMatchObject({ code: 'auth/user-mismatch' });
      expect(firebaseAuth.deleteUser).toHaveBeenLastCalledWith(other.user);
    }
    expect(firebaseAuth.updateCurrentUser).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledWith(failure);
  });
});
