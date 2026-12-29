import { Platform } from 'react-native';

import { env } from '@/config/env';
import { getFirebaseStatus } from '@/firebase/firebase';

/**
 * Whether to offer "Continue with Apple": on iOS once it is switched on
 * (`EXPO_PUBLIC_APPLE_SIGN_IN`) or the Auth emulator stands in for Apple, on web
 * only with the emulator, and never on Android.
 */
export function isAppleSignInAvailable(): boolean {
  if (Platform.OS === 'android') return false;
  const switchedOn = Platform.OS === 'ios' && env.appleSignIn;
  return Boolean(switchedOn || env.authEmulatorUrl) && getFirebaseStatus().configured;
}
