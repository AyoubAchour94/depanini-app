import {
  type AppleAuthenticationFullName,
  AppleAuthenticationScope,
  signInAsync,
} from 'expo-apple-authentication';
import { CryptoDigestAlgorithm, digestStringAsync, getRandomValues } from 'expo-crypto';

import { env } from '@/config/env';

import { authErrorCode } from './errors';

// Apple's own sign-in sheet, iOS only: on web Firebase opens the Apple window itself.

/** What Firebase needs to sign in or confirm someone with Apple. */
export interface AppleSignIn {
  /** Apple's ID of the account, the same one Firebase stores with a linked user. */
  user: string;
  idToken: string;
  /** The nonce Apple hashed into the token; Firebase hashes this one and compares them. */
  rawNonce?: string;
  /** Only on the first sign-in, and only when the person shares it. */
  fullName?: AppleAuthenticationFullName;
  /** Single use, valid for a few minutes: lets Firebase revoke the app's access. */
  authorizationCode?: string;
}

/**
 * What the Auth emulator accepts instead of an Apple ID token. It lets a build
 * without the Apple setup sign in; a real Firebase project refuses it.
 */
const EMULATOR_SIGN_IN: AppleSignIn = {
  user: 'emulator-apple-user',
  idToken: JSON.stringify({
    sub: 'emulator-apple-user',
    email: 'apple-user@privaterelay.appleid.com',
    email_verified: true,
    name: 'Apple Test User',
  }),
};

/** Apple can't sign anyone in: often no Apple Account on this phone, or a build without the capability. */
const UNAVAILABLE_CODES = [
  'ERR_REQUEST_UNKNOWN',
  'ERR_REQUEST_FAILED',
  'ERR_REQUEST_NOT_HANDLED',
  'ERR_REQUEST_NOT_INTERACTIVE',
];

/** Apple gives the name once. Kept here until Firebase has it, in case that sign-in fails. */
let unsavedName: { user: string; fullName: AppleAuthenticationFullName } | undefined;

/** Shows Apple's sign-in sheet. Undefined when cancelled. */
export async function requestAppleSignIn(): Promise<AppleSignIn | undefined> {
  if (!env.appleSignIn && env.authEmulatorUrl) return EMULATOR_SIGN_IN;

  const rawNonce = randomNonce();
  try {
    const { user, identityToken, authorizationCode, fullName } = await signInAsync({
      requestedScopes: [AppleAuthenticationScope.FULL_NAME, AppleAuthenticationScope.EMAIL],
      nonce: await digestStringAsync(CryptoDigestAlgorithm.SHA256, rawNonce),
    });
    if (fullName && Object.values(fullName).some(Boolean)) unsavedName = { user, fullName };
    if (!identityToken) throw new Error('Apple returned no ID token');
    return {
      user,
      idToken: identityToken,
      rawNonce,
      fullName: unsavedName?.user === user ? unsavedName.fullName : undefined,
      authorizationCode: authorizationCode ?? undefined,
    };
  } catch (error) {
    const code = authErrorCode(error);
    if (code === 'ERR_REQUEST_CANCELED') return undefined;
    if (UNAVAILABLE_CODES.includes(code)) {
      // A Firebase-style code, so one message list covers both.
      throw Object.assign(new Error(`Apple: ${code}`), { code: 'auth/apple-unavailable' });
    }
    throw error;
  }
}

/** Firebase has the name now. */
export function forgetAppleName(): void {
  unsavedName = undefined;
}

function randomNonce(): string {
  return Array.from(getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}
