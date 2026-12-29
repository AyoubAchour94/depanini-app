import { translate } from '@/i18n';

import type { ProviderName } from './auth-user';

/** Firebase error code to the key (under `auth:errors`) of its message. */
const messageKeys: Record<string, string> = {
  'auth/invalid-email': 'invalidEmail',
  // Firebase reports a wrong password and an unknown email the same way
  // (email enumeration protection), so the message covers both.
  'auth/invalid-credential': 'invalidCredential',
  'auth/wrong-password': 'invalidCredential',
  'auth/user-not-found': 'invalidCredential',
  'auth/email-already-in-use': 'emailInUse',
  'auth/weak-password': 'weakPassword',
  'auth/too-many-requests': 'tooManyRequests',
  'auth/network-request-failed': 'network',
  'auth/user-disabled': 'userDisabled',
  'auth/operation-not-allowed': 'operationNotAllowed',
  'auth/requires-recent-login': 'requiresRecentLogin',
  'auth/account-exists-with-different-credential': 'accountExists',
  'auth/popup-blocked': 'popupBlocked',
  // Ours, not Firebase's (google-session.ts).
  'auth/play-services-unavailable': 'playServices',
  // Ours too (apple-session.ts).
  'auth/apple-unavailable': 'appleUnavailable',
  'auth/user-mismatch': 'userMismatch',
};

/** The messages that name the provider, where Apple's differ from Google's above. */
const appleMessageKeys: Record<string, string> = {
  'auth/account-exists-with-different-credential': 'appleAccountExists',
  'auth/popup-blocked': 'applePopupBlocked',
  'auth/user-mismatch': 'appleUserMismatch',
};

/** The Firebase Auth error code (`auth/...`) of a thrown error, if it has one. */
export function authErrorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
}

/** A message to show the user for an error thrown by Firebase Auth. */
export function authErrorMessage(error: unknown): string {
  return translate(`auth:errors.${messageKeys[authErrorCode(error)] ?? 'generic'}`);
}

/** {@link authErrorMessage} for a provider's sign-in, where no email or password was typed. */
export function providerErrorMessage(provider: ProviderName, error: unknown): string {
  const code = authErrorCode(error);
  if (code === 'auth/invalid-credential') return translate('auth:errors.generic');
  const appleKey = provider === 'apple' ? appleMessageKeys[code] : undefined;
  return appleKey ? translate(`auth:errors.${appleKey}`) : authErrorMessage(error);
}
