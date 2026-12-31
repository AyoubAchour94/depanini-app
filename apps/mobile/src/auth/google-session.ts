import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';

import { env } from '@/config/env';

import { authErrorCode } from './errors';

// The phone's own Google session, native only: on web Firebase opens the Google window itself.

/** What Firebase needs to sign in or confirm someone with Google. */
export interface GoogleSignIn {
  /** Google's ID of the account, the same one Firebase stores with a linked user. */
  user: string;
  idToken: string;
}

/**
 * What the Auth emulator accepts instead of a Google ID token. It lets a native
 * build without a client ID sign in; a real Firebase project refuses it.
 */
const EMULATOR_SIGN_IN: GoogleSignIn = {
  user: 'emulator-google-user',
  idToken: JSON.stringify({
    sub: 'emulator-google-user',
    email: 'google-user@example.com',
    email_verified: true,
    name: 'Google Test User',
  }),
};

/** Native network failures: Android's `NETWORK_ERROR` and iOS's "not connected to the internet". */
const NETWORK_CODES = ['7', '-1009'];

/** Shows Google's account chooser. Undefined when cancelled. */
export async function requestGoogleSignIn(): Promise<GoogleSignIn | undefined> {
  if (!env.googleWebClientId && env.authEmulatorUrl) return EMULATOR_SIGN_IN;

  // A remembered account would be reused without asking which one.
  await endGoogleSession();
  try {
    configure();
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (response.type === 'cancelled') return undefined;
    if (!response.data.idToken) throw new Error('Google returned no ID token');
    return { user: response.data.user.id, idToken: response.data.idToken };
  } catch (error) {
    throw withFirebaseCode(error);
  }
}

/**
 * Forgets the Google account on this phone, so the next person can choose
 * another one. Best effort: it must never keep someone signed in to the app.
 */
export async function endGoogleSession(): Promise<void> {
  try {
    if (!GoogleSignin.hasPreviousSignIn()) return;
    configure();
    await GoogleSignin.signOut();
  } catch (error) {
    if (__DEV__) console.warn('Could not end the Google session', error);
  }
}

/** Needed before signing in, and before signing out after an app restart. */
function configure() {
  GoogleSignin.configure({ webClientId: env.googleWebClientId });
}

/** Gives the failures the app explains a Firebase-style code, so one message list covers both. */
function withFirebaseCode(error: unknown): unknown {
  const code = authErrorCode(error);
  if (NETWORK_CODES.includes(code)) {
    return Object.assign(new Error('Google: no network'), { code: 'auth/network-request-failed' });
  }
  if (code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
    return Object.assign(new Error('Google: no Play services'), {
      code: 'auth/play-services-unavailable',
    });
  }
  return error;
}
