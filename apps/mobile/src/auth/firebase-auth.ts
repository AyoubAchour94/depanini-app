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
  revokeToken,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from '@react-native-firebase/auth';

import { env } from '@/config/env';
import { getFirebaseStatus } from '@/firebase/firebase';
import { reportError } from '@/observability/sentry';

import { type AppleSignIn, forgetAppleName, requestAppleSignIn } from './apple-session';
import {
  type AppleConfirmation,
  type AuthUser,
  type ProviderResult,
  toAuthUser,
} from './auth-user';
import { endGoogleSession, requestGoogleSignIn } from './google-session';

export type { AuthUser };

let emulatorConnected = false;

function auth() {
  const instance = getAuth();
  if (env.authEmulatorUrl && !emulatorConnected) {
    connectAuthEmulator(instance, env.authEmulatorUrl);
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
export async function signInWithGoogle(): Promise<ProviderResult> {
  const google = await requestGoogleSignIn();
  if (!google) return 'cancelled';
  await signInWithCredential(auth(), GoogleAuthProvider.credential(google.idToken));
  return 'done';
}

/**
 * Signs in with an Apple Account, creating the Firebase user the first time. Apple
 * gives the name only then; Firebase keeps it as the user's display name.
 */
export async function signInWithApple(): Promise<ProviderResult> {
  const apple = await requestAppleSignIn();
  if (!apple) return 'cancelled';
  await signInWithCredential(auth(), appleCredential(apple));
  forgetAppleName();
  return 'done';
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth(), email);
}

export async function signOut(): Promise<void> {
  await endGoogleSession();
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

/** Nothing to prepare on a phone: Google and Apple have their own sheets. Web opens a window. */
export function prepareConfirmation(): void {}

/** {@link reauthenticate} by choosing their Google account again. */
export async function reauthenticateWithGoogle(): Promise<ProviderResult> {
  const user = currentUserOrThrow();
  const google = await requestGoogleSignIn();
  if (!google) return 'cancelled';
  refuseOtherAccount(user, 'google.com', google.user);
  await reauthenticateWithCredential(user, GoogleAuthProvider.credential(google.idToken));
  return 'done';
}

/** {@link reauthenticate} by confirming with Apple again. */
export async function reauthenticateWithApple(): Promise<AppleConfirmation> {
  const user = currentUserOrThrow();
  const apple = await requestAppleSignIn();
  if (!apple) return { result: 'cancelled' };
  refuseOtherAccount(user, 'apple.com', apple.user);
  await reauthenticateWithCredential(user, appleCredential(apple));
  return { result: 'done', authorizationCode: apple.authorizationCode };
}

/**
 * Ends the app's access to the person's Apple Account, which Apple asks for when an
 * account is deleted (guideline 5.1.1(v)). Run it while they are still signed in.
 *
 * Best effort: a failure is reported, not thrown. The person asked for their account to be
 * gone, and Apple being unreachable (or the Firebase key missing) must not prevent that;
 * they can still remove the app under "Sign in with Apple" in the iOS settings.
 */
export async function revokeAppleAccess(authorizationCode: string | undefined): Promise<void> {
  // The Auth emulator's stand-in for Apple gives no code: there is no access to end.
  if (!authorizationCode && env.authEmulatorUrl) return;
  try {
    if (!authorizationCode) throw new Error('Apple returned no authorization code to revoke with');
    await revokeToken(auth(), authorizationCode);
  } catch (error) {
    if (__DEV__) console.warn('Could not revoke the Apple access', error);
    reportError(error);
  }
}

/** Deletes the signed-in Firebase user; the auth listener then reports a sign-out. */
export async function deleteCurrentUser(): Promise<void> {
  await deleteUser(currentUserOrThrow());
  await endGoogleSession();
}

/**
 * Stops at another Google or Apple account before Firebase hears of it. Firebase refuses it as
 * well, but may first create a user for that account, which nobody asked for.
 */
function refuseOtherAccount(
  { providerData }: ReturnType<typeof currentUserOrThrow>,
  providerId: string,
  account: string,
) {
  const linked = providerData.find((provider) => provider.providerId === providerId);
  if (linked && linked.uid !== account) {
    throw Object.assign(new Error('Another account was chosen'), { code: 'auth/user-mismatch' });
  }
}

function appleCredential({ idToken, rawNonce, fullName }: AppleSignIn) {
  return new OAuthProvider('apple.com').credential({ idToken, rawNonce, fullName });
}

function currentUserOrThrow() {
  const user = auth().currentUser;
  if (!user)
    throw Object.assign(new Error('Nobody is signed in'), { code: 'auth/no-current-user' });
  return user;
}
