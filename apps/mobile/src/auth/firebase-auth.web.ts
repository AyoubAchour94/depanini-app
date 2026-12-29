import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  OAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';

import { env } from '@/config/env';
import { getFirebaseStatus } from '@/firebase/firebase';

import {
  type AppleConfirmation,
  type AuthUser,
  type ProviderResult,
  toAuthUser,
} from './auth-user';
import { authErrorCode } from './errors';

// Web counterpart of firebase-auth.ts: the same functions over the Firebase JS SDK.

let emulatorConnected = false;

function auth() {
  const instance = getAuth();
  if (env.authEmulatorUrl && !emulatorConnected) {
    connectAuthEmulator(instance, env.authEmulatorUrl, { disableWarnings: true });
    emulatorConnected = true;
  }
  return instance;
}

/**
 * Calls `listener` with the current user now and on every sign-in/sign-out.
 * Returns the unsubscribe function. Only call when Firebase is configured.
 */
export function subscribeToAuth(listener: (user: AuthUser | null) => void): () => void {
  if (!getFirebaseStatus().configured) throw new Error('Firebase is not configured');
  return onAuthStateChanged(auth(), (user) => listener(user ? toAuthUser(user) : null));
}

export async function signIn(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth(), email, password);
}

export async function signUp(email: string, password: string): Promise<void> {
  await createUserWithEmailAndPassword(auth(), email, password);
}

/** Signs in with a Google account, creating the Firebase user the first time. */
export function signInWithGoogle(): Promise<ProviderResult> {
  return popupResult(signInWithPopup(auth(), googleProvider()));
}

/** Signs in with an Apple Account, creating the Firebase user the first time. Auth emulator only. */
export function signInWithApple(): Promise<ProviderResult> {
  return popupResult(signInWithPopup(auth(), appleProvider()));
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth(), email);
}

export async function signOut(): Promise<void> {
  await firebaseSignOut(auth());
}

/**
 * Confirms the signed-in user's password with Firebase. Run it right before a
 * sensitive action, which Firebase refuses after an old sign-in
 * (`auth/requires-recent-login`).
 */
export async function reauthenticate(password: string): Promise<void> {
  const user = currentUserOrThrow();
  await reauthenticateWithCredential(
    user,
    EmailAuthProvider.credential(user.email ?? '', password),
  );
}

/** {@link reauthenticate} for an account without a password: they choose their Google account again. */
export async function reauthenticateWithGoogle(): Promise<ProviderResult> {
  return popupResult(reauthenticateWithPopup(currentUserOrThrow(), googleProvider()));
}

/** {@link reauthenticate} for an account without a password: they confirm with Apple again. */
export async function reauthenticateWithApple(): Promise<AppleConfirmation> {
  return {
    result: await popupResult(reauthenticateWithPopup(currentUserOrThrow(), appleProvider())),
  };
}

/** Nothing to end on web: Apple is only offered with the Auth emulator, which never contacts Apple. */
export async function revokeAppleAccess(_authorizationCode?: string): Promise<void> {}

/** Deletes the signed-in Firebase user; the auth listener then reports a sign-out. */
export async function deleteCurrentUser(): Promise<void> {
  await deleteUser(currentUserOrThrow());
}

function googleProvider() {
  const provider = new GoogleAuthProvider();
  // Without it the browser's Google session is reused, and the next person can't pick another account.
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

function appleProvider() {
  const provider = new OAuthProvider('apple.com');
  provider.addScope('email');
  provider.addScope('name');
  return provider;
}

/** The window was closed, replaced by a newer one, or refused in the provider's own screen. */
const CANCELLED_CODES = [
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/user-cancelled',
];

async function popupResult(popup: Promise<unknown>): Promise<ProviderResult> {
  try {
    await popup;
    return 'done';
  } catch (error) {
    if (CANCELLED_CODES.includes(authErrorCode(error))) return 'cancelled';
    throw error;
  }
}

function currentUserOrThrow() {
  const user = auth().currentUser;
  if (!user)
    throw Object.assign(new Error('Nobody is signed in'), { code: 'auth/no-current-user' });
  return user;
}
