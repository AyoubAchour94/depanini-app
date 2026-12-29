import { Platform } from 'react-native';

import { env } from '@/config/env';
import { getFirebaseStatus } from '@/firebase/firebase';

import { isAppleSignInAvailable } from './apple';

jest.mock('@/config/env', () => ({ env: {} }));
jest.mock('@/firebase/firebase', () => ({ getFirebaseStatus: jest.fn() }));

describe('isAppleSignInAvailable', () => {
  beforeEach(() => jest.mocked(getFirebaseStatus).mockReturnValue({ configured: true }));
  afterEach(() => jest.restoreAllMocks());

  it.each([
    // platform, switched on, Auth emulator, offered
    ['ios', false, false, false],
    ['ios', true, false, true],
    ['ios', false, true, true],
    ['web', false, false, false],
    ['web', true, false, false],
    ['web', false, true, true],
    ['android', true, true, false],
  ] as const)('on %s, switched on: %s, emulator: %s, is %s', (os, on, emulator, offered) => {
    jest.replaceProperty(Platform, 'OS', os);
    env.appleSignIn = on;
    env.authEmulatorUrl = emulator ? 'http://localhost:9099' : undefined;
    expect(isAppleSignInAvailable()).toBe(offered);
  });

  it('is off when Firebase itself is not configured', () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    env.appleSignIn = true;
    jest.mocked(getFirebaseStatus).mockReturnValue({ configured: false, reason: 'no files' });
    expect(isAppleSignInAvailable()).toBe(false);
  });
});
