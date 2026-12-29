/** The signed-in Firebase user, reduced to what the app needs. */
export interface AuthUser {
  uid: string;
  email: string | null;
  /**
   * The provider that confirms who they are before a sensitive action, for an
   * account without a password. Unset: they type their password.
   */
  confirmWith?: 'google';
}

/** The parts of a Firebase user that the native and the web SDK share. */
interface FirebaseUser {
  uid: string;
  email: string | null;
  providerData: readonly { providerId: string }[];
}

export function toAuthUser(user: FirebaseUser): AuthUser {
  const has = (id: string) => user.providerData.some(({ providerId }) => providerId === id);
  return {
    uid: user.uid,
    email: user.email,
    confirmWith: !has('password') && has('google.com') ? 'google' : undefined,
  };
}

/** How a provider's window ended. Closing it is a choice, not an error. */
export type ProviderResult = 'done' | 'cancelled';
