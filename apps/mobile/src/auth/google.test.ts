import { Platform } from 'react-native';

import { env } from '@/config/env';
import { getFirebaseStatus } from '@/firebase/firebase';

import { isGoogleSignInAvailable } from './google';

jest.mock('@/config/env', () => ({ env: {} }));
jest.mock('@/firebase/firebase', () => ({ getFirebaseStatus: jest.fn() }));

const CLIENT_ID = 'test.apps.googleusercontent.com';

describe('isGoogleSignInAvailable', () => {
  beforeEach(() => {
    env.googleWebClientId = undefined;
    env.authEmulatorUrl = undefined;
    env.appleSignIn = false;
    jest.mocked(getFirebaseStatus).mockReturnValue({ configured: true });
  });

  afterEach(() => jest.restoreAllMocks());

  describe.each(['android', 'web'] as const)('on %s', (os) => {
    beforeEach(() => void jest.replaceProperty(Platform, 'OS', os));

    it('is off without a client ID or the emulator', () => {
      expect(isGoogleSignInAvailable()).toBe(false);
    });

    it('is on with a web client ID', () => {
      env.googleWebClientId = CLIENT_ID;
      expect(isGoogleSignInAvailable()).toBe(true);
    });

    it('is on with the Auth emulator', () => {
      env.authEmulatorUrl = 'http://localhost:9099';
      expect(isGoogleSignInAvailable()).toBe(true);
    });

    it('is off when Firebase itself is not configured', () => {
      env.googleWebClientId = CLIENT_ID;
      jest.mocked(getFirebaseStatus).mockReturnValue({ configured: false, reason: 'no files' });
      expect(isGoogleSignInAvailable()).toBe(false);
    });
  });

  describe('on ios (App Store guideline 4.8)', () => {
    beforeEach(() => void jest.replaceProperty(Platform, 'OS', 'ios'));

    it('is off without Sign in with Apple, even when configured', () => {
      env.googleWebClientId = CLIENT_ID;
      expect(isGoogleSignInAvailable()).toBe(false);
    });

    it('is on when both are configured', () => {
      env.googleWebClientId = CLIENT_ID;
      env.appleSignIn = true;
      expect(isGoogleSignInAvailable()).toBe(true);
    });

    it('is off when only Apple is configured', () => {
      env.appleSignIn = true;
      expect(isGoogleSignInAvailable()).toBe(false);
    });

    it('is on with the Auth emulator, which stands in for both', () => {
      env.authEmulatorUrl = 'http://localhost:9099';
      expect(isGoogleSignInAvailable()).toBe(true);
    });
  });
});
