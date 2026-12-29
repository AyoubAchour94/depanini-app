import * as firebaseAuth from 'firebase/auth';

import { reauthenticateWithGoogle, signInWithGoogle } from './firebase-auth.web';

jest.mock('@/config/env', () => ({ env: {} }));
jest.mock('@/firebase/firebase', () => ({ getFirebaseStatus: () => ({ configured: true }) }));
jest.mock('firebase/auth', () => ({
  getAuth: jest.fn(() => ({ currentUser: { uid: 'u1' } })),
  GoogleAuthProvider: jest.fn(function (this: { setCustomParameters: jest.Mock }) {
    this.setCustomParameters = jest.fn();
  }),
  signInWithPopup: jest.fn(async () => ({})),
  reauthenticateWithPopup: jest.fn(async () => ({})),
}));

const withCode = (code: string) => Object.assign(new Error(code), { code });

beforeEach(() => jest.clearAllMocks());

describe.each([
  ['signInWithGoogle', signInWithGoogle, firebaseAuth.signInWithPopup],
  ['reauthenticateWithGoogle', reauthenticateWithGoogle, firebaseAuth.reauthenticateWithPopup],
])('%s (web)', (_name, run, popup) => {
  it('opens the Google pop-up with the account chooser', async () => {
    await expect(run()).resolves.toBe('done');
    const [provider] = jest.mocked(firebaseAuth.GoogleAuthProvider).mock.instances;
    expect(popup).toHaveBeenCalledWith(expect.anything(), provider);
    expect(provider!.setCustomParameters).toHaveBeenCalledWith({ prompt: 'select_account' });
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
