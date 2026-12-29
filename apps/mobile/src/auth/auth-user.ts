import { isAppleSignInAvailable } from './apple';

/** The signed-in Firebase user, reduced to what the app needs. */
export interface AuthUser {
  uid: string;
  email: string | null;
  /** The name Apple or Google gave with the account, to start onboarding with. Often absent. */
  displayName?: string;
  /**
   * The provider that confirms who they are before a sensitive action, for an
   * account without a password. Unset: they type their password.
   */
  confirmWith?: ProviderName;
}

/** The providers someone can sign in with, besides email and password. */
export type ProviderName = 'apple' | 'google';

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
    confirmWith: confirmWith(user),
  };
}

/**
 * Apple before Google for someone with both, where Apple works: confirming with Apple is
 * what lets the app give up its Apple access when the account is deleted.
 */
function confirmWith({ providerData }: FirebaseUser): ProviderName | undefined {
  const has = (id: string) => providerData.some(({ providerId }) => providerId === id);
  if (has('password')) return undefined;
  if (has('apple.com') && (isAppleSignInAvailable() || !has('google.com'))) return 'apple';
  return has('google.com') ? 'google' : undefined;
}

/** How a provider's window ended. Closing it is a choice, not an error. */
export type ProviderResult = 'done' | 'cancelled';

/** How confirming with Apple ended. The code lets `revokeAppleAccess` end the app's access. */
export type AppleConfirmation =
  { result: 'cancelled' } | { result: 'done'; authorizationCode?: string };
