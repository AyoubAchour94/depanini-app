import { Platform } from 'react-native';

import { env } from '@/config/env';
import { getFirebaseStatus } from '@/firebase/firebase';

/**
 * Whether to offer "Continue with Google": the web client ID is set, or the
 * Auth emulator stands in for Google. Not on iOS until Sign in with Apple ships
 * (#10): App Store guideline 4.8 wants both or neither.
 */
export function isGoogleSignInAvailable(): boolean {
  if (Platform.OS === 'ios') return false;
  return Boolean(env.googleWebClientId || env.authEmulatorUrl) && getFirebaseStatus().configured;
}
