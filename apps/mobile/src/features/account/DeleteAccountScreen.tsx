import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { ApiError } from '@/api/client';
import { apiErrorText } from '@/api/errorText';
import { deleteAccount } from '@/api/me';
import { useAuth } from '@/auth/AuthProvider';
import type { AppleConfirmation, Confirmation } from '@/auth/auth-user';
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

const DELETE_ACCOUNT = ['delete-account'];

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
 * that has nothing to confirm with is asked a second time instead. If someone else is
 * signed in by the time that is answered, nothing of theirs is deleted. Once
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
  const remove = useMutation({
    mutationKey: DELETE_ACCOUNT,
    mutationFn: async () => {
      if (confirmWith.length === 0 && !(await askAgain())) return 'cancelled';
      let appleCode: string | undefined;
      for (const confirmation of confirmWith) {
        const result = await confirm(confirmation, password);
        if (result.result === 'cancelled') return 'cancelled';
        appleCode ??= result.authorizationCode;
      }
      if (currentUid() !== user?.uid) return 'cancelled';
      // The API can't delete Firebase users, so the app does it after.
      await deleteAccount();
      if (currentUid() !== user?.uid) {
        // The account is gone, but its sign-in is left, and only its own session could delete it.
        reportError(new Error('The session changed while an account was being deleted'));
        return 'cancelled';
      }
      // Only now that it can't be undone, and while there is still a session to do it with.
      if (confirmWith.includes('apple')) await revokeAppleAccess(appleCode);
      try {
        await deleteCurrentUser();
      } catch (error) {
        // Without a way to confirm, trying again can't help. The account is gone, so end the
        // session and let the team know about the sign-in that is left.
        if (confirmWith.length > 0 || authErrorCode(error) !== 'auth/requires-recent-login') {
          throw error;
        }
        reportError(error);
        await signOut();
      }
      return 'deleted';
    },
    // Drop the deleted account's cached API data.
    onSuccess: (outcome) => {
      if (outcome === 'deleted') queryClient.clear();
    },
  });

  /** Checks the cache, not `isPending`: a second press can come before the next render. */
  const start = () => {
    if (queryClient.isMutating({ mutationKey: DELETE_ACCOUNT }) === 0) remove.mutate();
  };

  return (
    <AuthLayout
      title={t('account:delete.title')}
      subtitle={t('account:delete.subtitle')}
      error={remove.isError ? deleteErrorMessage(remove.error) : undefined}
      action={
        <>
          <Button
            size="big"
            kind="danger"
            title={t('account:delete.confirm')}
            onPress={start}
            loading={remove.isPending}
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
