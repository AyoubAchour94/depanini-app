import { isAppleSignInAvailable } from './apple';

/** The signed-in Firebase user, reduced to what the app needs. */
export interface AuthUser {
  uid: string;
  email: string | null;
  /** The name Apple or Google gave with the account, to start onboarding with. Often absent. */
  displayName?: string;
  /** What confirms who they are before the account is deleted, in this order. Unset: the password. */
  confirmWith?: Confirmation[];
  /**
   * The account is linked to Apple, but Apple is not available here (Android, or switched off):
   * the app can't end its own access, so the person has to remove it in their Apple settings.
   */
  appleAccessStays?: boolean;
}

/** The providers someone can sign in with, besides email and password. */
export type ProviderName = 'apple' | 'google';

/** One way to confirm who someone is. */
export type Confirmation = 'password' | ProviderName;

/** The parts of a Firebase user that the native and the web SDK share. */
interface FirebaseUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  providerData: readonly { providerId: string }[];
}

export function toAuthUser(user: FirebaseUser): AuthUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName ?? undefined,
    ...confirmations(user),
  };
}

/**
 * A password is asked for wherever there is one. Apple is asked for too wherever it works,
 * because only a fresh Apple code lets the app give up its Apple access when the account is
 * deleted. Google only confirms an account that has neither.
 */
function confirmations({
  providerData,
}: FirebaseUser): Pick<AuthUser, 'confirmWith' | 'appleAccessStays'> {
  const has = (id: string) => providerData.some(({ providerId }) => providerId === id);
  const apple = has('apple.com');
  const confirmWith: Confirmation[] = [];
  if (has('password')) confirmWith.push('password');
  if (apple && isAppleSignInAvailable()) confirmWith.push('apple');
  if (confirmWith.length === 0 && has('google.com')) confirmWith.push('google');
  // Only Apple, where Apple doesn't work: nothing can confirm, and that must not prevent deletion.
  if (confirmWith.length === 0 && !apple) confirmWith.push('password');
  return { confirmWith, appleAccessStays: (apple && !isAppleSignInAvailable()) || undefined };
}

/** How a provider's window ended. Closing it is a choice, not an error. */
export type ProviderResult = 'done' | 'cancelled';

/** How confirming with Apple ended. The code lets `revokeAppleAccess` end the app's access. */
export type AppleConfirmation =
  { result: 'cancelled' } | { result: 'done'; authorizationCode?: string };
