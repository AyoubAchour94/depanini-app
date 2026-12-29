import { Platform } from 'react-native';

import { env } from '@/config/env';
import { getFirebaseStatus } from '@/firebase/firebase';

import { isAppleSignInAvailable } from './apple';

/**
 * Whether to offer "Continue with Google": the web client ID is set, or the
 * Auth emulator stands in for Google. On iOS only together with Sign in with
 * Apple: App Store guideline 4.8 wants both or neither.
 */
export function isGoogleSignInAvailable(): boolean {
  if (Platform.OS === 'ios' && !isAppleSignInAvailable()) return false;
  return Boolean(env.googleWebClientId || env.authEmulatorUrl) && getFirebaseStatus().configured;
}
