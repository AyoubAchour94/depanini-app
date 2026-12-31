import { getApp, initializeApp } from 'firebase/app';
import {
  type Auth,
  type AuthProvider,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  getAdditionalUserInfo,
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  OAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateCurrentUser,
} from 'firebase/auth';

import { env } from '@/config/env';
import { getFirebaseStatus } from '@/firebase/firebase';
import { reportError } from '@/observability/sentry';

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
  if (!emulatorConnected) {
    connectEmulator(instance);
    emulatorConnected = true;
  }
  return instance;
}

function connectEmulator(instance: Auth) {
  if (!env.authEmulatorUrl) return;
  connectAuthEmulator(instance, env.authEmulatorUrl, { disableWarnings: true });
}

let confirmation: Auth | undefined;

/** A second session, in memory only, for {@link confirmWithPopup}. */
function confirmationAuth() {
  if (!confirmation) {
    confirmation = initializeAuth(initializeApp(getApp().options, 'confirmation'), {
      persistence: inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
    connectEmulator(confirmation);
  }
  return confirmation;
}

/**
 * Calls `listener` with the current user now and on every sign-in/sign-out.
 * Returns the unsubscribe function. Only call when Firebase is configured.
 */
export function subscribeToAuth(listener: (user: AuthUser | null) => void): () => void {
  if (!getFirebaseStatus().configured) throw new Error('Firebase is not configured');
  return onAuthStateChanged(auth(), (user) => listener(user ? toAuthUser(user) : null));
}

/** The uid of whoever is signed in at this moment; `useAuth` only knows as of the last render. */
export function currentUid(): string | undefined {
  return auth().currentUser?.uid;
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

/**
 * Sets up the session that confirms with Google or Apple. Run it when the screen opens: on a phone
 * and in Safari, Firebase first loads a hidden frame for it, and Safari may block a window that
 * opens later than the click.
 */
export function prepareConfirmation(): void {
  confirmationAuth();
}

/** {@link reauthenticate} by choosing their Google account again. */
export function reauthenticateWithGoogle(): Promise<ProviderResult> {
  return popupResult(confirmWithPopup(googleProvider()));
}

/** {@link reauthenticate} by confirming with Apple again. */
export async function reauthenticateWithApple(): Promise<AppleConfirmation> {
  return { result: await popupResult(confirmWithPopup(appleProvider())) };
}

/**
 * Firebase's `reauthenticateWithPopup` refuses another Google or Apple account too, but only after
 * creating a user for one it didn't know, and without saying so. Signing in to a second session
 * does say so: a user that this very sign-in created is deleted again, any other is left alone.
 * The session of the app only changes, to a fresh sign-in, when it is the same user.
 */
async function confirmWithPopup(provider: AuthProvider): Promise<void> {
  const { uid } = currentUserOrThrow();
  const session = confirmationAuth();
  const chosen = await signInWithPopup(session, provider);
  try {
    if (chosen.user.uid === uid && currentUserOrThrow().uid === uid) {
      await updateCurrentUser(auth(), chosen.user);
      return;
    }
    if (getAdditionalUserInfo(chosen)?.isNewUser) {
      // Best effort: the other account is refused either way.
      await deleteUser(chosen.user).catch(reportError);
    }
    throw Object.assign(new Error('Another account was chosen'), { code: 'auth/user-mismatch' });
  } finally {
    await firebaseSignOut(session);
  }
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
