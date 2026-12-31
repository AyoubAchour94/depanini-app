import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { ApiError } from '@/api/client';
import { apiErrorText } from '@/api/errorText';
import { deleteAccount } from '@/api/me';
import { useAuth } from '@/auth/AuthProvider';
import type { AppleConfirmation, AuthUser, Confirmation } from '@/auth/auth-user';
import { authErrorCode, authErrorMessage, providerErrorMessage } from '@/auth/errors';
import {
  currentUid,
  deleteCurrentUser,
  prepareConfirmation,
  reauthenticate,
  reauthenticateWithApple,
  reauthenticateWithGoogle,
  revokeAppleAccess,
  signOut,
} from '@/auth/firebase-auth';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { translate, useTranslation } from '@/i18n';
import { reportError } from '@/observability/sentry';
import { Button } from '@/ui/Button';
import { confirmDestructive } from '@/ui/confirmDestructive';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';

/** The deletion itself, after the confirmations. Per account: one that hangs must not hold up another. */
const deletionKey = (uid: string | undefined) => ['delete-account', uid];

/** The error of one confirmation, kept with its name so the message can fit it. */
class ConfirmationError extends Error {
  constructor(
    readonly confirmation: Confirmation,
    readonly reason: unknown,
  ) {
    super(`Could not confirm with ${confirmation}`);
  }
}

/**
 * Confirms and deletes the account in both apps (App Store 5.1.1(v), Google
 * Play). Asking for the password, Apple or Google first (`AuthUser.confirmWith`)
 * means Firebase will accept the user deletion that follows: it refuses one after an
 * old sign-in (`auth/requires-recent-login`), which would otherwise leave a sign-in
 * without an account. Nothing is deleted until every confirmation has succeeded. An account
 * that has nothing to confirm with is asked a second time instead. Only the account that
 * was signed in at the press is deleted, and leaving the screen before the deletion starts
 * calls it off. Once
 * the Firebase user is gone, the auth listener reports a sign-out and the router
 * returns to sign-in.
 */
export function DeleteAccountScreen() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const auth = useAuth();
  const user = auth.status === 'signed-in' ? auth.user : undefined;
  const confirmWith = user?.confirmWith ?? ['password'];
  const needsPassword = confirmWith.includes('password');
  const needsProvider = confirmWith.some((confirmation) => confirmation !== 'password');
  const [password, setPassword] = useState('');
  useEffect(() => {
    if (needsProvider) prepareConfirmation();
  }, [needsProvider]);
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);

  const deletion = useMutation({
    mutationKey: deletionKey(user?.uid),
    mutationFn: eraseAccount,
    networkMode: 'always', // As for `remove` below.
  });
  // Also true for one started on an earlier screen.
  const deleting = useIsMutating({ mutationKey: deletionKey(user?.uid) }) > 0;

  const started = useRef(false);
  const remove = useMutation({
    // Offline, fail with a message: waiting would ask and delete long after the press.
    networkMode: 'always',
    // The account comes with the press: while this runs, the screen can get another one.
    mutationFn: async (account: AuthUser) => {
      const ways = account.confirmWith ?? ['password'];
      const stillWanted = () => !left.current && currentUid() === account.uid;
      if (!stillWanted()) return 'cancelled';
      if (ways.length === 0 && !(await askAgain())) return 'cancelled';
      let appleCode: string | undefined;
      for (const confirmation of ways) {
        if (!stillWanted()) return 'cancelled';
        const result = await confirm(confirmation, password);
        if (result.result === 'cancelled') return 'cancelled';
        appleCode ??= result.authorizationCode;
      }
      // Also right after "Are you sure?", which has no confirmations to go through.
      if (!stillWanted()) return 'cancelled';
      return deletion.mutateAsync({ account, appleCode });
    },
    // Drop the deleted account's cached API data.
    onSuccess: (outcome) => {
      if (outcome === 'deleted') queryClient.clear();
    },
    onSettled: () => {
      started.current = false;
    },
  });

  /** Checks a ref, not the rendered state: a second press can come before the next render. */
  const start = () => {
    if (!user || started.current) return;
    started.current = true;
    remove.mutate(user);
  };

  return (
    <AuthLayout
      title={t('account:delete.title')}
      subtitle={t('account:delete.subtitle')}
      error={remove.isError ? deleteErrorMessage(remove.error) : undefined}
      attempt={remove.submittedAt}
      action={
        <>
          <Button
            size="big"
            kind="danger"
            title={t('account:delete.confirm')}
            // The title gives way to a spinner while a deletion runs.
            accessibilityLabel={t('account:delete.confirm')}
            onPress={start}
            loading={remove.isPending || deleting}
            disabled={needsPassword && !password}
          />
          <Button kind="link" title={t('account:delete.keep')} onPress={() => router.back()} />
        </>
      }
    >
      {needsPassword ? (
        <TextField
          label={t('auth:password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          placeholder={t('account:delete.passwordPlaceholder')}
        />
      ) : null}
      {confirmWith.includes('apple') ? (
        <Text>
          {needsPassword
            ? t('account:delete.confirmWithAppleToo')
            : t('account:delete.confirmWithApple')}
        </Text>
      ) : null}
      {confirmWith.includes('google') ? <Text>{t('account:delete.confirmWithGoogle')}</Text> : null}
      {user?.appleAccessStays ? <Text>{t('account:delete.appleAccessStays')}</Text> : null}
    </AuthLayout>
  );
}

/**
 * Deletes the confirmed account. The session can change during each step, so it is checked right
 * before each one that acts on whoever is signed in.
 */
async function eraseAccount({
  account,
  appleCode,
}: {
  account: AuthUser;
  appleCode: string | undefined;
}): Promise<'deleted' | 'cancelled'> {
  const confirmWith = account.confirmWith ?? ['password'];
  if (currentUid() !== account.uid) return 'cancelled';
  // The API can't delete Firebase users, so the app does it after.
  await deleteAccount();
  if (currentUid() !== account.uid) return leftBehind();
  if (confirmWith.includes('apple')) {
    // Only now that it can't be undone, and while there is still a session to do it with.
    await revokeAppleAccess(appleCode);
    if (currentUid() !== account.uid) return leftBehind();
  }
  try {
    await deleteCurrentUser();
  } catch (error) {
    // Without a way to confirm, trying again can't help. The account is gone, so end the
    // session and let the team know about the sign-in that is left.
    if (confirmWith.length > 0 || authErrorCode(error) !== 'auth/requires-recent-login') {
      throw error;
    }
    reportError(error);
    if (currentUid() !== account.uid) return 'cancelled';
    await signOut();
  }
  return 'deleted';
}

/**
 * The account is gone, but its Firebase sign-in is left: only its own session could delete that. If
 * the session changed before Apple was reached, the app's Apple access isn't revoked either, and the
 * person can only end it in their Apple settings.
 */
function leftBehind(): 'cancelled' {
  reportError(new Error('The session changed while an account was being deleted'));
  return 'cancelled';
}

function askAgain(): Promise<boolean> {
  return confirmDestructive(
    translate('account:delete.askAgainTitle'),
    translate('account:delete.askAgainMessage'),
    translate('account:delete.keep'),
    translate('account:delete.confirm'),
  );
}

async function confirm(confirmation: Confirmation, password: string): Promise<AppleConfirmation> {
  try {
    if (confirmation === 'apple') return await reauthenticateWithApple();
    if (confirmation === 'google') return { result: await reauthenticateWithGoogle() };
    await reauthenticate(password);
    return { result: 'done' };
  } catch (error) {
    throw new ConfirmationError(confirmation, error);
  }
}

function deleteErrorMessage(error: Error): string {
  if (error instanceof ApiError) {
    return apiErrorText(error, translate('account:delete.failed'));
  }
  if (!(error instanceof ConfirmationError)) return authErrorMessage(error);
  const { confirmation, reason } = error;
  if (confirmation !== 'password') return providerErrorMessage(confirmation, reason);
  // Only the password is asked for here, so don't mention the email.
  const code = authErrorCode(reason);
  return code === 'auth/invalid-credential' || code === 'auth/wrong-password'
    ? translate('account:delete.wrongPassword')
    : authErrorMessage(reason);
}
